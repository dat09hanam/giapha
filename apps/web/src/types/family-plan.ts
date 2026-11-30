import type { ServiceRegistrationStatus } from '@/types/pricing';

/** Used against allowed; a null limit means the plan sets no cap. */
export type PlanUsage = { used: number; limit: number | null };

export type PlanChangeRequest = {
  id: string;
  planId: string | null;
  planName: string;
  status: ServiceRegistrationStatus;
  createdAt: string;
};

/** What a clan head sees about their family's plan. */
export type FamilyPlanOverview = {
  plan: {
    id: string;
    name: string;
    /** What this family pays per period: the price when it was put on the plan. */
    price: number;
    billingPeriod: string | null;
    /** Null: the plan never expires. */
    durationMonths: number | null;
  };
  /** Null: the plan never expires. */
  planExpiresAt: string | null;
  /** Whole days until the plan ends, counted up; null when it never expires. */
  daysLeft: number | null;
  expired: boolean;
  members: PlanUsage;
  managers: PlanUsage;
  /** Megabytes. */
  storageMb: PlanUsage;
  /** The latest request the admin has not finished; null when there is none. */
  pendingRequest: PlanChangeRequest | null;
  /** True when the clan head can renew by bank transfer from the plan page. */
  canRenewOnline: boolean;
  /** True when the clan head can buy another paid plan by bank transfer instead of a request. */
  canPayOnline: boolean;
};

export type PlanPaymentStatus = 'PENDING' | 'PAID' | 'REVIEW' | 'REJECTED';

/**
 * RENEW: one more period of the family's plan; CHANGE: another plan, starting when paid; SIGNUP:
 * a visitor pays for the plan right after the sign-up form, before the family is opened.
 */
export type PlanPaymentKind = 'RENEW' | 'CHANGE' | 'SIGNUP';

/**
 * A plan payment by VietQR transfer, confirmed by SePay. A renewal costs the price the family
 * signed up at; another plan costs its price when the code was issued.
 */
export type PlanPayment = {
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

export type PlanChangeInput = {
  planId: string;
  fullName: string;
  phone: string;
  email?: string;
};
