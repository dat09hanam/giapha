import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  FamilyStatus,
  PlanPaymentKind,
  PlanPaymentStatus,
  Prisma,
  ServiceRegistrationStatus,
} from '@prisma/client';

import { AdminNotifyService } from '../admin-notify/admin-notify.service.js';
import { planExpiry, renewedExpiry } from '../common/family-plan.js';
import { limitsExceeded, planTooSmallMessage, readFamilyUsage } from '../common/plan-fit.js';
import { planRightsSelect, resolvePlanRights } from '../common/plan-rights.js';
import { PrismaService } from '../database/prisma.service.js';
import { FamiliesService } from '../families/families.service.js';
import { PaymentAccountService, type BankAccount } from './payment-account.service.js';
import { generatePaymentCode, vietQrUrl } from './sepay.js';

/** How long a QR is offered before a fresh one is issued; a late transfer still counts. */
const OFFER_MS = 24 * 60 * 60 * 1000;
/** A pending code this close to its end is not handed out again. */
const REUSE_MARGIN_MS = 30 * 60 * 1000;
const CODE_ATTEMPTS = 5;

const PAYMENTS_OFF = 'Thanh toán trực tuyến chưa được bật. Vui lòng liên hệ Admin để gia hạn.';
const PLAN_UNAVAILABLE = 'Gói dịch vụ này hiện không còn nhận đăng ký.';

export function formatMoney(amount: number): string {
  return `${amount.toLocaleString('vi-VN')}đ`;
}

const paymentSelect = {
  id: true,
  code: true,
  kind: true,
  planName: true,
  amount: true,
  durationMonths: true,
  status: true,
  expiresAt: true,
  reportedAt: true,
  paidAt: true,
  extendedTo: true,
} satisfies Prisma.PlanPaymentSelect;

type PaymentRecord = Prisma.PlanPaymentGetPayload<{ select: typeof paymentSelect }>;

/** What applying a payment to its family needs to know. */
export const payableSelect = {
  id: true,
  familyId: true,
  kind: true,
  planId: true,
  fromPlanId: true,
  planName: true,
  amount: true,
  durationMonths: true,
} satisfies Prisma.PlanPaymentSelect;

export type PayableRecord = Prisma.PlanPaymentGetPayload<{ select: typeof payableSelect }>;

/** A plan payment as the clan head sees it, with what to transfer. */
export type PlanPaymentView = {
  id: string;
  code: string;
  kind: PlanPaymentKind;
  planName: string;
  amount: number;
  /** Null: the plan bought never expires. */
  durationMonths: number | null;
  status: PlanPaymentStatus;
  expiresAt: string;
  /** When the clan head asked the admin to check the transfer by hand. */
  reportedAt: string | null;
  paidAt: string | null;
  extendedTo: string | null;
  /** The plan end date if paid now; null when the plan bought never expires. */
  previewExpiresAt: string | null;
  transfer: {
    bank: string;
    accountNumber: string;
    accountName: string | null;
    content: string;
    qrUrl: string;
  };
};

/** What one payment buys; copied onto the payment when its code is issued. */
type PaymentTerms = {
  kind: PlanPaymentKind;
  planId: string;
  planName: string;
  fromPlanId: string | null;
  amount: number;
  durationMonths: number | null;
};

type FamilyForPayment = {
  planId: string;
  planPrice: number;
  plan: Prisma.PricingPlanGetPayload<{ select: typeof planRightsSelect & { name: true } }>;
};

/**
 * Plan payments by VietQR bank transfer, as in the wedding app: the clan head renews the family's
 * plan or buys another one, SePay reports the money and the plan is applied at once. A transfer
 * the webhook cannot match is reported by the clan head and settled by the admin.
 */
@Injectable()
export class PlanPaymentService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FamiliesService) private readonly families: FamiliesService,
    @Inject(PaymentAccountService) private readonly accounts: PaymentAccountService,
    @Inject(AdminNotifyService) private readonly notifier: AdminNotifyService,
  ) {}

  /** True when a clan head can pay by bank transfer: an account is set and SePay can confirm. */
  async isEnabled(): Promise<boolean> {
    return this.accounts.webhookReady && (await this.accounts.resolve()) !== null;
  }

  /**
   * Issues (or hands back) the transfer for one purchase. Without a plan, or with the family's
   * own plan, it renews one more period at the price the family keeps; another plan is bought at
   * its price today, and its period starts when the money arrives.
   */
  async create(familyId: string, planId?: string): Promise<PlanPaymentView> {
    const account = await this.accounts.resolve();
    if (!account || !this.accounts.webhookReady) {
      throw new ServiceUnavailableException(PAYMENTS_OFF);
    }
    const family = await this.prisma.family.findFirst({
      where: {
        id: familyId,
        deletedAt: null,
        status: { in: [FamilyStatus.ACTIVE, FamilyStatus.EXPIRED] },
      },
      select: {
        isDemo: true,
        planId: true,
        planPrice: true,
        planExpiresAt: true,
        plan: { select: { name: true, ...planRightsSelect } },
      },
    });
    if (!family) throw new NotFoundException('Không tìm thấy dòng họ.');
    if (family.isDemo) throw new BadRequestException('Gia phả mẫu không thanh toán gói dịch vụ.');
    const terms =
      planId && planId !== family.planId
        ? await this.changeTerms(familyId, family.planId, planId)
        : renewTerms(family);

    const now = Date.now();
    const open = await this.prisma.planPayment.findFirst({
      where: {
        familyId,
        status: PlanPaymentStatus.PENDING,
        kind: terms.kind,
        planId: terms.planId,
        fromPlanId: terms.fromPlanId,
        amount: terms.amount,
        durationMonths: terms.durationMonths,
        expiresAt: { gt: new Date(now + REUSE_MARGIN_MS) },
      },
      orderBy: { createdAt: 'desc' },
      select: paymentSelect,
    });
    const payment = open ?? (await this.issue(familyId, terms, now));
    return toView(payment, account, family.planExpiresAt);
  }

  async get(familyId: string, paymentId: string): Promise<PlanPaymentView> {
    const [payment, family, account] = await Promise.all([
      this.prisma.planPayment.findFirst({
        where: { id: paymentId, familyId },
        select: paymentSelect,
      }),
      this.prisma.family.findUnique({ where: { id: familyId }, select: { planExpiresAt: true } }),
      this.accounts.resolve(),
    ]);
    if (!payment || !family) throw new NotFoundException('Không tìm thấy lần thanh toán này.');
    if (!account) throw new ServiceUnavailableException(PAYMENTS_OFF);
    return toView(payment, account, family.planExpiresAt);
  }

  /**
   * The clan head says the money was sent but the plan has not changed (usually a mistyped
   * transfer content). Marks the payment for the admin to check by hand; asking again is a no-op.
   */
  async report(familyId: string, paymentId: string): Promise<PlanPaymentView> {
    const payment = await this.prisma.planPayment.findFirst({
      where: { id: paymentId, familyId },
      select: {
        id: true,
        code: true,
        status: true,
        reportedAt: true,
        planName: true,
        amount: true,
        family: { select: { name: true, slug: true } },
      },
    });
    if (!payment) throw new NotFoundException('Không tìm thấy lần thanh toán này.');
    if (payment.status === PlanPaymentStatus.PENDING && !payment.reportedAt) {
      const { count } = await this.prisma.planPayment.updateMany({
        where: { id: payment.id, status: PlanPaymentStatus.PENDING, reportedAt: null },
        data: { reportedAt: new Date() },
      });
      if (count > 0) {
        this.notifier.notify({
          kind: 'PAYMENT_REPORTED',
          familyName: payment.family.name,
          slug: payment.family.slug,
          planName: payment.planName,
          amount: payment.amount,
          code: payment.code,
        });
      }
    }
    return this.get(familyId, paymentId);
  }

  /**
   * Why the webhook must not apply this payment to the family as it is now, worded for the
   * admin; null when it may. The admin can still apply it by hand when only these checks fail.
   */
  async autoApplyProblem(
    db: Prisma.TransactionClient,
    payment: PayableRecord,
    received: number,
  ): Promise<string | null> {
    if (received < payment.amount) {
      return `Chuyển thiếu: cần ${formatMoney(payment.amount)}, nhận ${formatMoney(received)}.`;
    }
    const family = await db.family.findUnique({
      where: { id: payment.familyId },
      select: { planId: true, deletedAt: true, plan: { select: planRightsSelect } },
    });
    if (!family || family.deletedAt) return 'Dòng họ đã bị xóa.';
    if (payment.kind === PlanPaymentKind.RENEW) {
      if (family.planId !== payment.planId) return 'Dòng họ đã đổi sang gói khác sau khi tạo mã.';
      if (resolvePlanRights(family.plan.features).durationMonths === null) {
        return 'Gói của dòng họ không còn thời hạn nên không cần gia hạn.';
      }
      return null;
    }
    if (family.planId !== payment.fromPlanId) {
      return family.planId === payment.planId
        ? 'Dòng họ đã ở gói này trước khi tiền về; khoản này là trả trùng.'
        : 'Dòng họ đã đổi sang gói khác sau khi tạo mã.';
    }
    const plan = payment.planId
      ? await db.pricingPlan.findUnique({
          where: { id: payment.planId },
          select: planRightsSelect,
        })
      : null;
    if (!plan) return 'Gói được mua đã bị xóa.';
    const over = limitsExceeded(
      await readFamilyUsage(db, payment.familyId),
      resolvePlanRights(plan.features),
    );
    return over.length > 0 ? `Dữ liệu dòng họ vượt giới hạn gói mới: ${over.join(', ')}.` : null;
  }

  /**
   * Gives the family what a paid payment bought, inside the caller's transaction: a renewal adds
   * its period after the current end; another plan starts today at the price paid. Returns the
   * new plan end date (null: the plan never expires).
   */
  async apply(db: Prisma.TransactionClient, payment: PayableRecord): Promise<Date | null> {
    if (payment.kind === PlanPaymentKind.RENEW) {
      const family = await db.family.findFirst({
        where: { id: payment.familyId, deletedAt: null },
        select: { plan: { select: planRightsSelect } },
      });
      if (!family) throw new BadRequestException('Dòng họ đã bị xóa nên không thể áp dụng.');
      const months = resolvePlanRights(family.plan.features).durationMonths;
      // A plan that no longer expires has no period to add.
      if (months === null) return null;
      return this.families.extendPlan(payment.familyId, payment.durationMonths ?? months, db);
    }
    if (!payment.planId) {
      throw new BadRequestException(
        'Gói được mua đã bị xóa nên không thể áp dụng. Hãy từ chối thanh toán này.',
      );
    }
    const family = await this.families.applyPlan(payment.familyId, payment.planId, db, {
      price: payment.amount,
      durationMonths: payment.durationMonths,
    });
    // The payment settles the clan head's open request for the same plan, so it is never applied
    // a second time from the registrations list.
    await db.serviceRegistration.updateMany({
      where: {
        familyId: payment.familyId,
        planId: payment.planId,
        status: { in: [ServiceRegistrationStatus.NEW, ServiceRegistrationStatus.CONTACTED] },
      },
      data: { status: ServiceRegistrationStatus.COMPLETED },
    });
    return family.planExpiresAt;
  }

  private async changeTerms(
    familyId: string,
    currentPlanId: string,
    planId: string,
  ): Promise<PaymentTerms> {
    const plan = await this.prisma.pricingPlan.findFirst({
      where: { id: planId, isActive: true },
      select: { id: true, name: true, price: true, ...planRightsSelect },
    });
    if (!plan) throw new BadRequestException(PLAN_UNAVAILABLE);
    if (plan.price <= 0) {
      throw new BadRequestException(
        'Gói miễn phí không cần thanh toán. Hãy gửi yêu cầu để quản trị viên chuyển gói.',
      );
    }
    const rights = resolvePlanRights(plan.features);
    // A plan the family's data no longer fits would lock it out of its own tree and files.
    const over = limitsExceeded(await readFamilyUsage(this.prisma, familyId), rights);
    if (over.length > 0) throw new BadRequestException(planTooSmallMessage(over, plan.name));
    return {
      kind: PlanPaymentKind.CHANGE,
      planId: plan.id,
      planName: plan.name,
      fromPlanId: currentPlanId,
      amount: plan.price,
      durationMonths: rights.durationMonths,
    };
  }

  private async issue(familyId: string, terms: PaymentTerms, now: number): Promise<PaymentRecord> {
    const prefix = this.accounts.codePrefix;
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
      try {
        return await this.prisma.planPayment.create({
          data: {
            familyId,
            code: generatePaymentCode(prefix),
            ...terms,
            expiresAt: new Date(now + OFFER_MS),
          },
          select: paymentSelect,
        });
      } catch (error: unknown) {
        const codeTaken =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
        if (!codeTaken) throw error;
      }
    }
    throw new ServiceUnavailableException('Chưa tạo được mã thanh toán. Vui lòng thử lại.');
  }
}

/** One more period of the family's own plan, at the price the family keeps. */
function renewTerms(family: FamilyForPayment): PaymentTerms {
  const { durationMonths } = resolvePlanRights(family.plan.features);
  if (durationMonths === null) {
    throw new BadRequestException('Gói của dòng họ không có thời hạn nên không cần gia hạn.');
  }
  if (family.planPrice <= 0) {
    throw new BadRequestException(
      'Gói miễn phí không gia hạn qua chuyển khoản. Hãy chọn gói khác để nâng cấp.',
    );
  }
  return {
    kind: PlanPaymentKind.RENEW,
    planId: family.planId,
    planName: family.plan.name,
    fromPlanId: null,
    amount: family.planPrice,
    durationMonths,
  };
}

function toView(
  payment: PaymentRecord,
  account: BankAccount,
  planExpiresAt: Date | null,
): PlanPaymentView {
  const now = new Date();
  const preview =
    payment.kind === PlanPaymentKind.RENEW
      ? payment.durationMonths === null
        ? null
        : renewedExpiry(planExpiresAt, payment.durationMonths, now)
      : planExpiry(payment.durationMonths, now, false);
  return {
    id: payment.id,
    code: payment.code,
    kind: payment.kind,
    planName: payment.planName,
    amount: payment.amount,
    durationMonths: payment.durationMonths,
    status: payment.status,
    expiresAt: payment.expiresAt.toISOString(),
    reportedAt: payment.reportedAt?.toISOString() ?? null,
    paidAt: payment.paidAt?.toISOString() ?? null,
    extendedTo: payment.extendedTo?.toISOString() ?? null,
    previewExpiresAt: preview?.toISOString() ?? null,
    transfer: {
      ...account,
      content: payment.code,
      qrUrl: vietQrUrl({ ...account, amount: payment.amount, content: payment.code }),
    },
  };
}
