import { apiFetch } from '@/lib/api-error';
import type {
  PricingPlan,
  PricingPlanFeatureInput,
  PricingPlanInput,
  ServiceRegistration,
  ServiceRegistrationCreated,
  ServiceRegistrationInput,
  ServiceRegistrationStatus,
} from '@/types/pricing';
import type { PlanPayment } from '@/types/family-plan';
import type { OpenedSignupFamily } from '@/types/pricing';

/** The sign-up transfer; `opened` is the family it opened once paid. */
export type SignupPayment = PlanPayment & { opened?: OpenedSignupFamily | null };

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api').replace(/\/$/, '');

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

/** The plans on sale, for the sign-up dialog opened outside the home page's price table. */
export function getActivePricingPlans(): Promise<PricingPlan[]> {
  return apiFetch<PricingPlan[]>(
    `${API_URL}/pricing-plans`,
    { headers: { Accept: 'application/json' }, cache: 'no-store' },
    'tải bảng giá dịch vụ',
  );
}

export function createPricingPlan(input: PricingPlanInput): Promise<PricingPlan> {
  return apiFetch<PricingPlan>(
    `${API_URL}/pricing-plans`,
    { method: 'POST', credentials: 'include', headers: JSON_HEADERS, body: JSON.stringify(input) },
    'thêm gói dịch vụ',
  );
}

export function updatePricingPlan(id: string, input: PricingPlanInput): Promise<PricingPlan> {
  return apiFetch<PricingPlan>(
    `${API_URL}/pricing-plans/${encodeURIComponent(id)}`,
    { method: 'PATCH', credentials: 'include', headers: JSON_HEADERS, body: JSON.stringify(input) },
    'lưu gói dịch vụ',
  );
}

/** Saves every plan's features and the display order (the array order) in one go. */
export function savePlanFeatureTable(
  plans: { id: string; features: PricingPlanFeatureInput[] }[],
): Promise<PricingPlan[]> {
  return apiFetch<PricingPlan[]>(
    `${API_URL}/pricing-plans/features`,
    {
      method: 'PUT',
      credentials: 'include',
      headers: JSON_HEADERS,
      body: JSON.stringify({ plans }),
    },
    'lưu bảng tính năng',
  );
}

export function deletePricingPlan(id: string): Promise<void> {
  return apiFetch<void>(
    `${API_URL}/pricing-plans/${encodeURIComponent(id)}`,
    { method: 'DELETE', credentials: 'include', headers: { Accept: 'application/json' } },
    'xóa gói dịch vụ',
  );
}

export function submitServiceRegistration(
  input: ServiceRegistrationInput,
): Promise<ServiceRegistrationCreated> {
  return apiFetch<ServiceRegistrationCreated>(
    `${API_URL}/service-registrations`,
    { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(input) },
    'gửi đăng ký',
  );
}

/** The visitor went back from the payment step and corrected their sign-up. */
export function editServiceRegistration(
  id: string,
  input: ServiceRegistrationInput,
): Promise<ServiceRegistrationCreated> {
  return apiFetch<ServiceRegistrationCreated>(
    `${API_URL}/service-registrations/${encodeURIComponent(id)}`,
    { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(input) },
    'cập nhật đăng ký',
  );
}

/** The terms ticked on the payment step, before the transfer is shown. */
export async function consentToSignup(id: string): Promise<void> {
  await apiFetch<void>(
    `${API_URL}/service-registrations/${encodeURIComponent(id)}/consent`,
    { method: 'POST', headers: { Accept: 'application/json' } },
    'ghi nhận đồng ý',
  );
}

function signupPaymentUrl(registrationId: string, paymentId: string): string {
  return `${API_URL}/service-registrations/${encodeURIComponent(registrationId)}/payments/${encodeURIComponent(paymentId)}`;
}

/** The sign-up transfer, polled by the form's payment step until the money arrives. */
export function getSignupPayment(
  registrationId: string,
  paymentId: string,
): Promise<SignupPayment> {
  return apiFetch<SignupPayment>(
    signupPaymentUrl(registrationId, paymentId),
    { headers: { Accept: 'application/json' }, cache: 'no-store' },
    'kiểm tra thanh toán',
  );
}

/** "Báo quản trị viên kiểm tra": the visitor sent the money but the step did not move on. */
export function reportSignupPayment(
  registrationId: string,
  paymentId: string,
): Promise<PlanPayment> {
  return apiFetch<PlanPayment>(
    `${signupPaymentUrl(registrationId, paymentId)}/report`,
    { method: 'POST', headers: { Accept: 'application/json' } },
    'báo quản trị viên kiểm tra',
  );
}

export function updateServiceRegistration(
  id: string,
  change: { status?: ServiceRegistrationStatus; adminNote?: string | null },
): Promise<ServiceRegistration> {
  return apiFetch<ServiceRegistration>(
    `${API_URL}/service-registrations/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      credentials: 'include',
      headers: JSON_HEADERS,
      body: JSON.stringify(change),
    },
    'cập nhật đăng ký',
  );
}

export function deleteServiceRegistration(id: string): Promise<void> {
  return apiFetch<void>(
    `${API_URL}/service-registrations/${encodeURIComponent(id)}`,
    { method: 'DELETE', credentials: 'include', headers: { Accept: 'application/json' } },
    'xóa đăng ký',
  );
}
