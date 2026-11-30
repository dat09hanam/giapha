import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  PlanPaymentStatus,
  Prisma,
  SepayTransactionStatus,
  ServiceRegistrationStatus,
  type PlanPaymentKind,
} from '@prisma/client';

import { PrismaService } from '../database/prisma.service.js';
import { PaymentAccountService, type PaymentAccountView } from './payment-account.service.js';
import type { ConfirmPlanPaymentDto, RejectPlanPaymentDto } from './plan-payment.dto.js';
import { payableSelect, payerOf, payerSelect, PlanPaymentService } from './plan-payment.service.js';

/** How many of the latest payments and transfers the admin list shows besides open ones. */
const RECENT_LIMIT = 200;
const STALE = 'Thanh toán vừa được xử lý ở nơi khác. Hãy tải lại trang.';

/** Payments the admin must act on: money flagged by the webhook, or reported by the clan head. */
const NEEDS_ACTION: Prisma.PlanPaymentWhereInput = {
  OR: [
    { status: PlanPaymentStatus.REVIEW },
    { status: PlanPaymentStatus.PENDING, reportedAt: { not: null } },
  ],
};

const adminPaymentSelect = {
  id: true,
  code: true,
  kind: true,
  status: true,
  planName: true,
  fromPlanId: true,
  amount: true,
  durationMonths: true,
  expiresAt: true,
  reportedAt: true,
  paidAmount: true,
  paidAt: true,
  extendedTo: true,
  sepayTransactionId: true,
  bankReference: true,
  adminNote: true,
  createdAt: true,
  family: { select: { name: true, slug: true, deletedAt: true } },
  registration: { select: { fullName: true, phone: true, status: true } },
  resolvedBy: { select: { displayName: true } },
} satisfies Prisma.PlanPaymentSelect;

const adminTransferSelect = {
  id: true,
  sepayId: true,
  gateway: true,
  accountNumber: true,
  transactionDate: true,
  amount: true,
  content: true,
  referenceCode: true,
  code: true,
  status: true,
  note: true,
  paymentId: true,
  resolvedAt: true,
  createdAt: true,
  payment: { select: payerSelect },
  resolvedBy: { select: { displayName: true } },
} satisfies Prisma.SepayTransactionSelect;

type PaymentRow = Prisma.PlanPaymentGetPayload<{ select: typeof adminPaymentSelect }>;
type TransferRow = Prisma.SepayTransactionGetPayload<{ select: typeof adminTransferSelect }>;

/** Who a payment is for, as the admin list shows it. */
export type AdminPaymentPayer =
  | { kind: 'FAMILY'; name: string; slug: string; deleted: boolean }
  | { kind: 'SIGNUP'; name: string; phone: string; cancelled: boolean };

/** A plan payment as the platform admin sees it. */
export type AdminPlanPayment = {
  id: string;
  code: string;
  kind: PlanPaymentKind;
  status: PlanPaymentStatus;
  planName: string;
  /** CHANGE only: the plan the family moved from, when it still exists. */
  fromPlanName: string | null;
  amount: number;
  durationMonths: number | null;
  /** The family paying (renew, change) or the visitor who signed up (sign-up). */
  payer: AdminPaymentPayer;
  expiresAt: string;
  reportedAt: string | null;
  paidAmount: number | null;
  paidAt: string | null;
  extendedTo: string | null;
  /** True when SePay confirmed the transfer; false when the admin did or nobody has yet. */
  viaSepay: boolean;
  bankReference: string | null;
  adminNote: string | null;
  resolvedByName: string | null;
  createdAt: string;
};

/** An incoming transfer SePay reported with one of our codes. */
export type AdminSepayTransfer = {
  id: string;
  sepayId: string;
  gateway: string | null;
  accountNumber: string | null;
  transactionDate: string | null;
  amount: number;
  content: string | null;
  referenceCode: string | null;
  code: string;
  status: SepayTransactionStatus;
  note: string | null;
  paymentId: string | null;
  /** The family, or the visitor who signed up, the matched payment is for. */
  payerName: string | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
  createdAt: string;
};

export type AdminPaymentsOverview = {
  account: PaymentAccountView;
  /** Every payment needing action, then the latest ones; newest first. */
  payments: AdminPlanPayment[];
  /** Every transfer waiting for review, then the latest ones; newest first. */
  transfers: AdminSepayTransfer[];
};

function iso(value: Date | null): string | null {
  return value?.toISOString() ?? null;
}

function newestFirst<T extends { id: string; createdAt: Date }>(...lists: T[][]): T[] {
  const byId = new Map<string, T>();
  for (const row of lists.flat()) byId.set(row.id, row);
  return [...byId.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** The platform admin's side of plan payments: reconcile, confirm or reject by hand. */
@Injectable()
export class AdminPaymentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PlanPaymentService) private readonly payments: PlanPaymentService,
    @Inject(PaymentAccountService) private readonly accounts: PaymentAccountService,
  ) {}

  async overview(): Promise<AdminPaymentsOverview> {
    const [open, recent, waiting, latest, account] = await Promise.all([
      this.prisma.planPayment.findMany({ where: NEEDS_ACTION, select: adminPaymentSelect }),
      this.prisma.planPayment.findMany({
        orderBy: { createdAt: 'desc' },
        take: RECENT_LIMIT,
        select: adminPaymentSelect,
      }),
      this.prisma.sepayTransaction.findMany({
        where: { status: SepayTransactionStatus.REVIEW },
        select: adminTransferSelect,
      }),
      this.prisma.sepayTransaction.findMany({
        orderBy: { createdAt: 'desc' },
        take: RECENT_LIMIT,
        select: adminTransferSelect,
      }),
      this.accounts.describe(),
    ]);
    const payments = newestFirst(open, recent);
    return {
      account,
      payments: await this.toPayments(payments),
      transfers: newestFirst(waiting, latest).map(toTransfer),
    };
  }

  /**
   * The admin found the money (the clan head mistyped the content, or the webhook flagged it):
   * the payment is applied as SePay would, without the automatic checks. Transfers waiting on it
   * are settled with it.
   */
  async confirm(
    adminUserId: string,
    paymentId: string,
    input: ConfirmPlanPaymentDto,
  ): Promise<AdminPlanPayment> {
    const bankReference = input.bankReference?.toUpperCase() ?? null;
    if (bankReference) {
      const used = await this.prisma.planPayment.findFirst({
        where: { bankReference, id: { not: paymentId } },
        select: { id: true },
      });
      if (used) throw new ConflictException(REFERENCE_USED);
    }
    try {
      await this.prisma.$transaction(async (db) => {
        const payment = await db.planPayment.findUnique({
          where: { id: paymentId },
          select: { ...payableSelect, status: true, paidAt: true },
        });
        if (!payment) throw new NotFoundException('Không tìm thấy thanh toán này.');
        if (payment.status === PlanPaymentStatus.PAID) {
          throw new ConflictException('Thanh toán này đã được xác nhận.');
        }
        const now = new Date();
        const claimed = await db.planPayment.updateMany({
          where: { id: payment.id, status: payment.status },
          data: {
            status: PlanPaymentStatus.PAID,
            paidAt: payment.paidAt ?? now,
            bankReference,
            resolvedById: adminUserId,
            adminNote: input.note ?? null,
          },
        });
        if (claimed.count === 0) throw new ConflictException(STALE);
        const extendedTo = await this.payments.apply(db, payment);
        await db.planPayment.update({
          where: { id: payment.id },
          data: { extendedTo },
          select: { id: true },
        });
        await settleTransfers(db, payment.id, adminUserId, now);
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(REFERENCE_USED);
      }
      throw error;
    }
    return this.findPayment(paymentId);
  }

  /** The money never arrived, or the admin settled it outside the system (e.g. refunded). */
  async reject(
    adminUserId: string,
    paymentId: string,
    input: RejectPlanPaymentDto,
  ): Promise<AdminPlanPayment> {
    await this.prisma.$transaction(async (db) => {
      const payment = await db.planPayment.findUnique({
        where: { id: paymentId },
        select: { id: true, status: true },
      });
      if (!payment) throw new NotFoundException('Không tìm thấy thanh toán này.');
      if (
        payment.status !== PlanPaymentStatus.PENDING &&
        payment.status !== PlanPaymentStatus.REVIEW
      ) {
        throw new ConflictException('Chỉ từ chối được thanh toán đang chờ hoặc cần kiểm tra.');
      }
      const { count } = await db.planPayment.updateMany({
        where: { id: payment.id, status: payment.status },
        data: {
          status: PlanPaymentStatus.REJECTED,
          resolvedById: adminUserId,
          adminNote: input.note ?? null,
        },
      });
      if (count === 0) throw new ConflictException(STALE);
      await settleTransfers(db, payment.id, adminUserId, new Date());
    });
    return this.findPayment(paymentId);
  }

  /** A transfer the admin has dealt with outside the system (refund, unknown code...). */
  async resolveTransfer(adminUserId: string, transferId: string): Promise<AdminSepayTransfer> {
    const { count } = await this.prisma.sepayTransaction.updateMany({
      where: { id: transferId, status: SepayTransactionStatus.REVIEW },
      data: {
        status: SepayTransactionStatus.RESOLVED,
        resolvedAt: new Date(),
        resolvedById: adminUserId,
      },
    });
    const transfer = await this.prisma.sepayTransaction.findUnique({
      where: { id: transferId },
      select: adminTransferSelect,
    });
    if (!transfer) throw new NotFoundException('Không tìm thấy giao dịch này.');
    if (count === 0 && transfer.status !== SepayTransactionStatus.RESOLVED) {
      throw new ConflictException('Giao dịch này không cần xử lý.');
    }
    return toTransfer(transfer);
  }

  private async findPayment(paymentId: string): Promise<AdminPlanPayment> {
    const row = await this.prisma.planPayment.findUnique({
      where: { id: paymentId },
      select: adminPaymentSelect,
    });
    const [payment] = row ? await this.toPayments([row]) : [];
    if (!payment) throw new NotFoundException('Không tìm thấy thanh toán này.');
    return payment;
  }

  private async toPayments(rows: PaymentRow[]): Promise<AdminPlanPayment[]> {
    const fromIds = [...new Set(rows.flatMap((row) => (row.fromPlanId ? [row.fromPlanId] : [])))];
    const plans = fromIds.length
      ? await this.prisma.pricingPlan.findMany({
          where: { id: { in: fromIds } },
          select: { id: true, name: true },
        })
      : [];
    const planNames = new Map(plans.map((plan) => [plan.id, plan.name]));
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      kind: row.kind,
      status: row.status,
      planName: row.planName,
      fromPlanName: row.fromPlanId ? (planNames.get(row.fromPlanId) ?? null) : null,
      amount: row.amount,
      durationMonths: row.durationMonths,
      payer: payerView(row),
      expiresAt: row.expiresAt.toISOString(),
      reportedAt: iso(row.reportedAt),
      paidAmount: row.paidAmount,
      paidAt: iso(row.paidAt),
      extendedTo: iso(row.extendedTo),
      viaSepay: row.sepayTransactionId !== null,
      bankReference: row.bankReference,
      adminNote: row.adminNote,
      resolvedByName: row.resolvedBy?.displayName ?? null,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}

function payerView(row: PaymentRow): AdminPaymentPayer {
  if (row.family) {
    return {
      kind: 'FAMILY',
      name: row.family.name,
      slug: row.family.slug,
      deleted: row.family.deletedAt !== null,
    };
  }
  // Both relations restrict deletion, so a payment always has one; the fallback only keeps the
  // list readable if the data were ever inconsistent.
  return {
    kind: 'SIGNUP',
    name: row.registration?.fullName ?? 'Không rõ người đăng ký',
    phone: row.registration?.phone ?? '',
    cancelled: !row.registration || row.registration.status === ServiceRegistrationStatus.CANCELLED,
  };
}

const REFERENCE_USED = 'Mã giao dịch ngân hàng này đã được dùng cho một thanh toán khác.';

/** Transfers waiting on a payment the admin has just settled are settled with it. */
async function settleTransfers(
  db: Prisma.TransactionClient,
  paymentId: string,
  adminUserId: string,
  now: Date,
): Promise<void> {
  await db.sepayTransaction.updateMany({
    where: { paymentId, status: SepayTransactionStatus.REVIEW },
    data: { status: SepayTransactionStatus.RESOLVED, resolvedAt: now, resolvedById: adminUserId },
  });
}

function toTransfer(row: TransferRow): AdminSepayTransfer {
  return {
    id: row.id,
    sepayId: row.sepayId,
    gateway: row.gateway,
    accountNumber: row.accountNumber,
    transactionDate: row.transactionDate,
    amount: row.amount,
    content: row.content,
    referenceCode: row.referenceCode,
    code: row.code,
    status: row.status,
    note: row.note,
    paymentId: row.paymentId,
    payerName: payerOf(row.payment)?.name ?? null,
    resolvedAt: iso(row.resolvedAt),
    resolvedByName: row.resolvedBy?.displayName ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
