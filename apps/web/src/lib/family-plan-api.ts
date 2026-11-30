import { apiFetch } from '@/lib/api-error';
import type { PlanChangeInput, PlanChangeRequest, PlanPayment } from '@/types/family-plan';

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api').replace(/\/$/, '');

/** Sends the clan head's plan change request; the admin follows up and changes the plan. */
export function requestPlanChange(
  familySlug: string,
  input: PlanChangeInput,
): Promise<PlanChangeRequest> {
  return apiFetch<PlanChangeRequest>(
    `${API_URL}/families/${encodeURIComponent(familySlug)}/plan/requests`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
    'gửi yêu cầu thay đổi gói',
  );
}

function paymentsUrl(familySlug: string, path = ''): string {
  return `${API_URL}/families/${encodeURIComponent(familySlug)}/plan/payments${path}`;
}

/**
 * Issues (or hands back) the transfer for one purchase: without a plan it renews the family's plan
 * for one more period, with another plan it buys that plan.
 */
export function createPlanPayment(familySlug: string, planId?: string): Promise<PlanPayment> {
  return apiFetch<PlanPayment>(
    paymentsUrl(familySlug),
    {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(planId ? { planId } : {}),
    },
    'tạo mã thanh toán',
  );
}

export function getPlanPayment(familySlug: string, paymentId: string): Promise<PlanPayment> {
  return apiFetch<PlanPayment>(
    paymentsUrl(familySlug, `/${encodeURIComponent(paymentId)}`),
    { credentials: 'include', headers: { Accept: 'application/json' }, cache: 'no-store' },
    'kiểm tra thanh toán',
  );
}

/** "Đã chuyển nhưng chưa thấy kích hoạt": asks the admin to check the transfer by hand. */
export function reportPlanPayment(familySlug: string, paymentId: string): Promise<PlanPayment> {
  return apiFetch<PlanPayment>(
    paymentsUrl(familySlug, `/${encodeURIComponent(paymentId)}/report`),
    { method: 'POST', credentials: 'include', headers: { Accept: 'application/json' } },
    'báo quản trị viên kiểm tra',
  );
}
