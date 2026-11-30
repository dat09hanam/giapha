import type { PlanPaymentKind, PlanPaymentStatus } from '@/types/family-plan';

/** `database`: saved by the admin; `env`: the server's SEPAY_* fallback; `unset`: none. */
export type PaymentAccountSource = 'database' | 'env' | 'unset';

/** The receiving bank account and the SePay setup, as the platform admin sees them. */
export type PaymentAccount = {
  bank: string | null;
  accountNumber: string | null;
  accountName: string | null;
  source: PaymentAccountSource;
  /** True when the server has SEPAY_WEBHOOK_API_KEY, so transfers are confirmed automatically. */
  webhookReady: boolean;
  /** The payment code prefix to set in SePay. */
  codePrefix: string;
};

/** A bank in the VietQR directory, listed by the receiving-account picker. */
export type VietQrBank = {
  /** The 6-digit NAPAS BIN. */
  bin: string;
  /** VietQR's bank code, e.g. VCB. */
  code: string;
  /** The everyday name, e.g. Vietcombank; this is the value saved for the account. */
  shortName: string;
  name: string;
};

export type PaymentAccountInput = {
  bank: string;
  accountNumber: string;
  accountName: string;
  currentPassword: string;
};

/** Who a plan payment is for. */
export type AdminPaymentPayer =
  | { kind: 'FAMILY'; name: string; slug: string; deleted: boolean }
  | { kind: 'SIGNUP'; name: string; phone: string; cancelled: boolean };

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
  /** True when SePay confirmed the transfer. */
  viaSepay: boolean;
  bankReference: string | null;
  adminNote: string | null;
  resolvedByName: string | null;
  createdAt: string;
};

/** APPLIED: paid a plan; REVIEW: waits for the admin; RESOLVED: the admin dealt with it. */
export type SepayTransferStatus = 'APPLIED' | 'REVIEW' | 'RESOLVED';

/** An incoming transfer SePay reported with one of our payment codes. */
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
  status: SepayTransferStatus;
  /** Why it waits for the admin. */
  note: string | null;
  paymentId: string | null;
  /** The family, or the visitor who signed up, the matched payment is for. */
  payerName: string | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
  createdAt: string;
};

export type AdminPaymentsOverview = {
  account: PaymentAccount;
  payments: AdminPlanPayment[];
  transfers: AdminSepayTransfer[];
};

/** A payment the admin must act on: flagged by the webhook, or reported by the clan head. */
export function paymentNeedsAction(
  payment: Pick<AdminPlanPayment, 'status' | 'reportedAt'>,
): boolean {
  return (
    payment.status === 'REVIEW' || (payment.status === 'PENDING' && payment.reportedAt !== null)
  );
}

/**
 * Items on the admin's to-do list: payments needing action, plus transfers waiting for review
 * that are not already covered by one of those payments.
 */
export function paymentsAttentionCount(overview: AdminPaymentsOverview): number {
  const open = new Set(overview.payments.filter(paymentNeedsAction).map((payment) => payment.id));
  const loose = overview.transfers.filter(
    (transfer) =>
      transfer.status === 'REVIEW' && !(transfer.paymentId && open.has(transfer.paymentId)),
  );
  return open.size + loose.length;
}
