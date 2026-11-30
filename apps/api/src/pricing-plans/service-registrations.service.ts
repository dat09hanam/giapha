import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PlanPaymentStatus, Prisma, ServiceRegistrationStatus } from '@prisma/client';

import { AdminNotifyService } from '../admin-notify/admin-notify.service.js';
import { findActiveAmbassadorId, normalizeAmbassadorCode } from '../ambassadors/ambassador-code.js';
import { PrismaService } from '../database/prisma.service.js';
import type { GoogleIdentity } from '../auth/google-id-token.js';
import { FamiliesService } from '../families/families.service.js';
import { PlanPaymentService, type PlanPaymentView } from '../payments/plan-payment.service.js';
import type {
  CreateServiceRegistrationDto,
  UpdateServiceRegistrationDto,
} from './service-registration.dto.js';

const NOT_FOUND = 'Không tìm thấy đăng ký.';
const PLAN_UNAVAILABLE = 'Gói dịch vụ này hiện không còn nhận đăng ký.';
const STALE = 'Đăng ký vừa được cập nhật ở nơi khác. Hãy tải lại trang.';

/**
 * A registration moves one step at a time: NEW → CONTACTED → COMPLETED (confirmed), and may be
 * cancelled until it is confirmed. COMPLETED and CANCELLED are final.
 */
const NEXT_STATUSES: Record<ServiceRegistrationStatus, readonly ServiceRegistrationStatus[]> = {
  NEW: [ServiceRegistrationStatus.CONTACTED, ServiceRegistrationStatus.CANCELLED],
  CONTACTED: [ServiceRegistrationStatus.COMPLETED, ServiceRegistrationStatus.CANCELLED],
  COMPLETED: [],
  CANCELLED: [],
};

const STATUS_LABELS: Record<ServiceRegistrationStatus, string> = {
  NEW: 'Mới',
  CONTACTED: 'Đã liên hệ',
  COMPLETED: 'Đã xác nhận',
  CANCELLED: 'Đã hủy',
};

function assertStatusStep(from: ServiceRegistrationStatus, to: ServiceRegistrationStatus): void {
  if (NEXT_STATUSES[from].includes(to)) return;
  throw new BadRequestException(
    `Không thể chuyển đăng ký từ “${STATUS_LABELS[from]}” sang “${STATUS_LABELS[to]}”. Trạng thái đi lần lượt Mới → Đã liên hệ → Đã xác nhận.`,
  );
}

const registrationSelect = {
  id: true,
  planId: true,
  planName: true,
  fullName: true,
  email: true,
  phone: true,
  ambassadorCode: true,
  familyName: true,
  deathAnniversary: true,
  ancestryOrigin: true,
  googleEmail: true,
  status: true,
  adminNote: true,
  seenAt: true,
  fromPlanName: true,
  createdAt: true,
  updatedAt: true,
  family: { select: { name: true, slug: true, deletedAt: true, plan: { select: { name: true } } } },
  payments: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { status: true, amount: true, paidAmount: true, paidAt: true },
  },
} satisfies Prisma.ServiceRegistrationSelect;

export type ServiceRegistrationResponse = {
  id: string;
  planId: string | null;
  planName: string;
  fullName: string;
  email: string | null;
  phone: string;
  ambassadorCode: string | null;
  /** The family to open as typed in the form; null for older sign-ups and plan changes. */
  familyName: string | null;
  deathAnniversary: string | null;
  ancestryOrigin: string | null;
  /** The verified Google account to make clan head; null when the visitor skipped it. */
  googleEmail: string | null;
  status: ServiceRegistrationStatus;
  adminNote: string | null;
  /** Null until an admin opened the list after this registration arrived. */
  seenAt: string | null;
  /** The family asking to change plan; null for a new family's sign-up. */
  family: { name: string; slug: string; currentPlanName: string } | null;
  /** The family's plan when it sent the request; null for a sign-up or an older request. */
  fromPlanName: string | null;
  /** The sign-up's latest bank transfer for the plan; null when none was offered. */
  payment: {
    status: PlanPaymentStatus;
    amount: number;
    paidAmount: number | null;
    paidAt: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
};

/** What the visitor gets back: the transfer to make now, or null when the admin follows up. */
/** The family a paid sign-up opened; `accounts` only in the answer that opened it. */
export type OpenedSignupFamily = {
  name: string;
  slug: string;
  /** The clan head signs in with the Google account linked in step 2. */
  google: boolean;
  accounts: {
    /** Null when the clan head signs in with Google. */
    clanHead: { username: string; password: string } | null;
    member: { username: string; password: string };
  } | null;
};

export type SignupPaymentView = PlanPaymentView & { opened: OpenedSignupFamily | null };

export type ServiceRegistrationCreated = { id: string; payment: PlanPaymentView | null };

function toResponse(
  record: Prisma.ServiceRegistrationGetPayload<{ select: typeof registrationSelect }>,
): ServiceRegistrationResponse {
  const { family, payments, ...registration } = record;
  const [payment] = payments;
  return {
    ...registration,
    payment: payment ? { ...payment, paidAt: payment.paidAt?.toISOString() ?? null } : null,
    family:
      family && !family.deletedAt
        ? { name: family.name, slug: family.slug, currentPlanName: family.plan.name }
        : null,
    seenAt: record.seenAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

@Injectable()
export class ServiceRegistrationsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FamiliesService) private readonly families: FamiliesService,
    @Inject(AdminNotifyService) private readonly notifier: AdminNotifyService,
    @Inject(PlanPaymentService) private readonly payments: PlanPaymentService,
  ) {}

  /**
   * Records a visitor's sign-up and tells the admin. For a paid plan with online payment on, the
   * transfer for it is issued at once so the form can offer it as its second step.
   */
  async create(
    input: CreateServiceRegistrationDto,
    google: GoogleIdentity | null,
    /** Set when the visitor went back from the payment step to correct their sign-up. */
    editId?: string,
  ): Promise<ServiceRegistrationCreated> {
    if (editId) await this.assertEditable(editId, input.planId);
    const plan = await this.prisma.pricingPlan.findFirst({
      where: { id: input.planId, isActive: true },
      select: { id: true, name: true, price: true },
    });
    if (!plan) throw new BadRequestException(PLAN_UNAVAILABLE);
    // A free plan is opened at once through Google sign-up (`/auth/google/register`), so it is
    // never left as an anonymous request for the admin.
    if (plan.price <= 0) {
      throw new BadRequestException(
        'Gói miễn phí cần liên kết tài khoản Google của Trưởng họ để đăng ký.',
      );
    }
    // A mistyped code is refused now, while the visitor can still correct it.
    await findActiveAmbassadorId(this.prisma, input.ambassadorCode);
    if (
      google &&
      (await this.prisma.user.count({
        where: { OR: [{ googleSub: google.sub }, { email: google.email.toLowerCase() }] },
      }))
    ) {
      throw new ConflictException(
        'Tài khoản Google này đã có gia phả. Hãy chọn tài khoản Google khác hoặc bỏ qua bước này.',
      );
    }
    const familyName = input.familyName?.trim() || null;
    const fullName = input.fullName?.trim() || google?.name?.trim() || familyName;
    if (!fullName || fullName.length < 2) {
      throw new BadRequestException('Hãy nhập họ và tên hoặc tên dòng họ.');
    }
    const data = {
      planId: plan.id,
      planName: plan.name,
      fullName: fullName.slice(0, 100),
      email: (input.email?.trim() || google?.email || '').toLowerCase() || null,
      phone: input.phone.trim(),
      familyName,
      deathAnniversary: input.deathAnniversary ?? null,
      ancestryOrigin: input.ancestryOrigin?.trim() || null,
      googleSub: google?.sub ?? null,
      googleEmail: google?.email.toLowerCase() ?? null,
      ambassadorCode: normalizeAmbassadorCode(input.ambassadorCode),
      // Kept as given when the sign-up is corrected without ticking again.
      ...(input.agreed ? { consentAt: new Date() } : {}),
    };
    if (editId) {
      // Same plan, so the open transfer code stays valid and is answered again.
      // Conditional, so a sign-up opened or handled since the check above is left alone.
      const { count } = await this.prisma.serviceRegistration.updateMany({
        where: {
          id: editId,
          status: ServiceRegistrationStatus.NEW,
          familyOpenedAt: null,
          payments: { none: { status: { not: PlanPaymentStatus.PENDING } } },
        },
        data,
      });
      if (count === 0) {
        throw new ConflictException(
          'Đăng ký này đã được xử lý nên không sửa được nữa. Hãy liên hệ quản trị viên.',
        );
      }
      return { id: editId, payment: await this.payments.createSignup(editId) };
    }
    const created = await this.prisma.serviceRegistration.create({
      data,
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        planName: true,
        ambassadorCode: true,
      },
    });
    const { id, ...contact } = created;
    this.notifier.notify({ kind: 'SERVICE_REGISTRATION', ...contact });
    return { id, payment: await this.payments.createSignup(id) };
  }

  /** The visitor ticked the terms on the payment step; agreeing again changes nothing. */
  async consent(id: string): Promise<void> {
    const found = await this.prisma.serviceRegistration.count({ where: { id } });
    if (!found) throw new NotFoundException(NOT_FOUND);
    await this.prisma.serviceRegistration.updateMany({
      where: { id, consentAt: null },
      data: { consentAt: new Date() },
    });
  }

  /** A sign-up can be corrected only while nothing has been paid or done with it yet. */
  private async assertEditable(id: string, planId: string): Promise<void> {
    const registration = await this.prisma.serviceRegistration.findUnique({
      where: { id },
      select: {
        planId: true,
        familyId: true,
        status: true,
        familyOpenedAt: true,
        payments: {
          where: { status: { not: PlanPaymentStatus.PENDING } },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (
      !registration ||
      registration.familyId ||
      registration.planId !== planId ||
      registration.status !== ServiceRegistrationStatus.NEW ||
      registration.familyOpenedAt ||
      registration.payments.length > 0
    ) {
      throw new ConflictException(
        'Đăng ký này đã được xử lý nên không sửa được nữa. Hãy liên hệ quản trị viên.',
      );
    }
  }

  /**
   * The sign-up transfer as polled by the visitor. Once it is paid, the family typed in step 1 is
   * opened right here (whether SePay or the admin confirmed the money), and the logins are
   * answered this once; they are never stored.
   */
  async signupPayment(id: string, paymentId: string): Promise<SignupPaymentView> {
    const payment = await this.payments.get({ registrationId: id }, paymentId);
    if (payment.status !== PlanPaymentStatus.PAID) return { ...payment, opened: null };
    return { ...payment, opened: await this.openFamily(id) };
  }

  private async openFamily(id: string): Promise<OpenedSignupFamily | null> {
    const registration = await this.prisma.serviceRegistration.findUnique({
      where: { id },
      select: {
        planId: true,
        familyId: true,
        familyName: true,
        deathAnniversary: true,
        ancestryOrigin: true,
        phone: true,
        fullName: true,
        ambassadorCode: true,
        googleSub: true,
        googleEmail: true,
        status: true,
        openedFamilyId: true,
      },
    });
    if (!registration || registration.familyId || !registration.planId) return null;
    if (registration.openedFamilyId) {
      const family = await this.prisma.family.findFirst({
        where: { id: registration.openedFamilyId, deletedAt: null },
        select: { name: true, slug: true },
      });
      return family ? { ...family, google: registration.googleSub !== null, accounts: null } : null;
    }
    // Older sign-ups without the family's details are opened by the admin as before.
    if (
      !registration.familyName ||
      !registration.deathAnniversary ||
      registration.status === ServiceRegistrationStatus.CANCELLED
    ) {
      return null;
    }
    // Claimed first, so two polls never open the family twice.
    const claimed = await this.prisma.serviceRegistration.updateMany({
      where: { id, familyOpenedAt: null },
      data: { familyOpenedAt: new Date() },
    });
    if (claimed.count === 0) return null;
    try {
      const created = await this.families.createFamily(
        {
          name: registration.familyName,
          deathAnniversary: registration.deathAnniversary,
          ancestryOrigin: registration.ancestryOrigin ?? undefined,
          headEmail: registration.googleEmail ?? undefined,
          headName: registration.fullName,
          headPhone: registration.phone,
          planId: registration.planId,
          ambassadorCode: registration.ambassadorCode ?? undefined,
        },
        registration.googleSub,
      );
      await this.prisma.serviceRegistration.update({
        where: { id },
        data: { openedFamilyId: created.family.id, status: ServiceRegistrationStatus.COMPLETED },
        select: { id: true },
      });
      const accounts = created.accounts;
      return {
        name: created.family.name,
        slug: created.family.slug,
        google: registration.googleSub !== null,
        accounts: accounts
          ? {
              clanHead: registration.googleSub
                ? null
                : {
                    username: accounts.memberPlus.username,
                    password: accounts.memberPlus.password,
                  },
              member: { username: accounts.member.username, password: accounts.member.password },
            }
          : null,
      };
    } catch (error: unknown) {
      // Released so the admin (or a later poll) can open it; the money stays recorded.
      await this.prisma.serviceRegistration.update({
        where: { id },
        data: { familyOpenedAt: null },
        select: { id: true },
      });
      throw error;
    }
  }

  async listAll(): Promise<ServiceRegistrationResponse[]> {
    const records = await this.prisma.serviceRegistration.findMany({
      orderBy: { createdAt: 'desc' },
      select: registrationSelect,
    });
    return records.map(toResponse);
  }

  /** Marks every unread registration as seen; the admin opened the list. */
  async markAllSeen(): Promise<void> {
    await this.prisma.serviceRegistration.updateMany({
      where: { seenAt: null },
      data: { seenAt: new Date() },
    });
  }

  /**
   * Changes the status one step and/or the admin's note. Confirming a family's plan request also
   * puts the family on the requested plan, in the same transaction.
   */
  async update(
    id: string,
    input: UpdateServiceRegistrationDto,
  ): Promise<ServiceRegistrationResponse> {
    const existing = await this.prisma.serviceRegistration.findUnique({
      where: { id },
      select: { status: true, familyId: true, planId: true },
    });
    if (!existing) throw new NotFoundException(NOT_FOUND);
    const status =
      input.status === undefined || input.status === existing.status ? undefined : input.status;
    if (status) assertStatusStep(existing.status, status);
    const note = input.adminNote === undefined ? undefined : input.adminNote?.trim() || null;

    await this.prisma.$transaction(async (transaction) => {
      // Conditional on the status read above, so two admins cannot both take the same step.
      const { count } = await transaction.serviceRegistration.updateMany({
        where: { id, status: existing.status },
        data: { status, adminNote: note },
      });
      if (count === 0) throw new ConflictException(STALE);
      if (status !== ServiceRegistrationStatus.COMPLETED || !existing.familyId) return;
      if (!existing.planId) {
        throw new BadRequestException(
          'Gói được yêu cầu đã bị xóa nên không thể xác nhận. Hãy hủy đăng ký này.',
        );
      }
      await this.families.applyPlan(existing.familyId, existing.planId, transaction);
    });

    const record = await this.prisma.serviceRegistration.findUniqueOrThrow({
      where: { id },
      select: registrationSelect,
    });
    return toResponse(record);
  }

  /**
   * Deletes a registration with the transfers it never received. One that money arrived for keeps
   * its payment (the foreign key restricts the delete), so the record of that money stays; it can
   * be cancelled instead.
   */
  async remove(id: string): Promise<void> {
    try {
      await this.prisma.$transaction(async (transaction) => {
        await transaction.planPayment.deleteMany({
          where: {
            registrationId: id,
            status: { in: [PlanPaymentStatus.PENDING, PlanPaymentStatus.REJECTED] },
            paidAt: null,
          },
        });
        const { count } = await transaction.serviceRegistration.deleteMany({ where: { id } });
        if (count === 0) throw new NotFoundException(NOT_FOUND);
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ConflictException(
          'Đăng ký này đã có tiền chuyển đến nên không xóa được. Hãy chuyển sang “Đã hủy” nếu cần.',
        );
      }
      throw error;
    }
  }
}
