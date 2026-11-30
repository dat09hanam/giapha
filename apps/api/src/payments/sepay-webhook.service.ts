import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlanPaymentKind, PlanPaymentStatus, Prisma, SepayTransactionStatus } from '@prisma/client';

import { AdminNotifyService, type AdminEvent } from '../admin-notify/admin-notify.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { PaymentAccountService } from './payment-account.service.js';
import { payableSelect, payerOf, payerSelect, PlanPaymentService } from './plan-payment.service.js';
import {
  findPaymentCode,
  isSepayAuthorized,
  sepayWebhookSchema,
  type SepayWebhook,
} from './sepay.js';

/** Why money for a payment that is no longer waiting is left to the admin. */
const NOT_PENDING: Record<Exclude<PlanPaymentStatus, 'PENDING'>, string> = {
  PAID: 'Mã này đã được thanh toán trước đó; khoản này là chuyển thêm.',
  REVIEW: 'Mã này đang chờ quản trị viên xử lý; khoản này là chuyển thêm.',
  REJECTED: 'Mã này đã bị quản trị viên đóng; khoản này cần xử lý tay.',
};

/**
 * Receives SePay's "money in" notice for the receiving bank account and pays the plan payment
 * named by the code in the transfer content: a family's renewal or plan change, or a visitor's
 * sign-up (marked paid for the admin, who then opens the family).
 *
 * Every transfer carrying one of our codes is recorded under SePay's unique id in the same
 * database transaction that applies it, so a resent notice is never applied twice. Money that
 * cannot be applied automatically is recorded for the admin rather than refused, because SePay
 * would otherwise keep resending a transfer that will never match.
 */
@Injectable()
export class SepayWebhookService {
  private readonly logger = new Logger(SepayWebhookService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(PaymentAccountService) private readonly accounts: PaymentAccountService,
    @Inject(PlanPaymentService) private readonly payments: PlanPaymentService,
    @Inject(AdminNotifyService) private readonly notifier: AdminNotifyService,
  ) {}

  async handle(authorization: string | undefined, body: unknown): Promise<void> {
    const apiKey = this.config.get<string>('SEPAY_WEBHOOK_API_KEY');
    if (!apiKey || !isSepayAuthorized(authorization, apiKey)) {
      throw new UnauthorizedException('Webhook không hợp lệ.');
    }
    const parsed = sepayWebhookSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Dữ liệu webhook không hợp lệ.');
    const transfer = parsed.data;
    if (transfer.transferType !== 'in' || transfer.transferAmount <= 0) return;

    const code = findPaymentCode(
      this.accounts.codePrefix,
      transfer.code,
      transfer.content,
      transfer.description,
    );
    // Not one of ours: the bank account may receive other money too.
    if (!code) return;
    // Applied before transfers were recorded; a late resend of it must not alarm the admin.
    if (await this.prisma.planPayment.count({ where: { sepayTransactionId: transfer.id } })) return;

    let event: AdminEvent;
    try {
      event = await this.prisma.$transaction((db) => this.record(db, transfer, code));
    } catch (error: unknown) {
      // SePay's id is unique: this notice was recorded by an earlier delivery.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return;
      this.logger.error(`Applying SePay transaction ${transfer.id} failed.`);
      throw error;
    }
    this.notifier.notify(event);
  }

  private async record(
    db: Prisma.TransactionClient,
    transfer: SepayWebhook,
    code: string,
  ): Promise<AdminEvent> {
    const amount = transfer.transferAmount;
    // Written first, so a second delivery of the same notice fails here and changes nothing.
    const { id: transferId } = await db.sepayTransaction.create({
      data: {
        sepayId: transfer.id,
        gateway: transfer.gateway,
        accountNumber: transfer.accountNumber,
        transactionDate: transfer.transactionDate,
        amount,
        content: (transfer.content ?? transfer.description)?.slice(0, 500) ?? null,
        referenceCode: transfer.referenceCode,
        code,
        status: SepayTransactionStatus.REVIEW,
      },
      select: { id: true },
    });

    const payment = await db.planPayment.findUnique({
      where: { code },
      select: { ...payableSelect, ...payerSelect, status: true },
    });
    const payer = payerOf(payment);
    const review = async (reason: string): Promise<AdminEvent> => {
      await db.sepayTransaction.update({
        where: { id: transferId },
        data: { note: reason.slice(0, 255), paymentId: payment?.id ?? null },
        select: { id: true },
      });
      return { kind: 'PAYMENT_REVIEW', reason, code, amount, payer };
    };
    if (!payment) return review('Không tìm thấy mã thanh toán này.');
    if (payment.status !== PlanPaymentStatus.PENDING) return review(NOT_PENDING[payment.status]);

    const problem = await this.payments.autoApplyProblem(db, payment, amount);
    // Only a still-pending payment is claimed, so two notices never both apply.
    const claimed = await db.planPayment.updateMany({
      where: { id: payment.id, status: PlanPaymentStatus.PENDING },
      data: {
        status: problem ? PlanPaymentStatus.REVIEW : PlanPaymentStatus.PAID,
        sepayTransactionId: transfer.id,
        paidAmount: amount,
        paidAt: new Date(),
      },
    });
    if (claimed.count === 0) return review(NOT_PENDING.PAID);
    if (problem) return review(problem);

    const extendedTo = await this.payments.apply(db, payment);
    await db.planPayment.update({
      where: { id: payment.id },
      data: { extendedTo },
      select: { id: true },
    });
    await db.sepayTransaction.update({
      where: { id: transferId },
      data: { status: SepayTransactionStatus.APPLIED, paymentId: payment.id },
      select: { id: true },
    });
    if (payer?.kind === 'SIGNUP') {
      return {
        kind: 'SIGNUP_PAID',
        fullName: payer.name,
        phone: payer.phone,
        planName: payment.planName,
        amount,
      };
    }
    return {
      kind: 'PLAN_PAID',
      change: payment.kind === PlanPaymentKind.CHANGE,
      familyName: payer?.name ?? '',
      planName: payment.planName,
      amount,
      expiresAt: extendedTo,
    };
  }
}
