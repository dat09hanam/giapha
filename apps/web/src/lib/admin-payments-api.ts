import { apiFetch } from '@/lib/api-error';
import type {
  AdminPlanPayment,
  AdminSepayTransfer,
  PaymentAccount,
  PaymentAccountInput,
  VietQrBank,
} from '@/types/payments';

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api').replace(/\/$/, '');

function post<T>(path: string, body: unknown, action: string): Promise<T> {
  return apiFetch<T>(
    `${API_URL}/admin/payments${path}`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    action,
  );
}

/** The admin found the money: the payment is applied to the family now. */
export function confirmPlanPayment(
  paymentId: string,
  input: { bankReference?: string; note?: string },
): Promise<AdminPlanPayment> {
  return post(`/${encodeURIComponent(paymentId)}/confirm`, input, 'xác nhận thanh toán');
}

export function rejectPlanPayment(
  paymentId: string,
  input: { note?: string },
): Promise<AdminPlanPayment> {
  return post(`/${encodeURIComponent(paymentId)}/reject`, input, 'từ chối thanh toán');
}

export function resolveSepayTransfer(transferId: string): Promise<AdminSepayTransfer> {
  return post(
    `/transfers/${encodeURIComponent(transferId)}/resolve`,
    {},
    'đánh dấu giao dịch đã xử lý',
  );
}

/** The VietQR bank directory, served and cached by the API. */
export async function getVietQrBanks(): Promise<VietQrBank[]> {
  const { banks } = await apiFetch<{ banks: VietQrBank[] }>(
    `${API_URL}/admin/payments/banks`,
    { credentials: 'include', headers: { Accept: 'application/json' } },
    'tải danh sách ngân hàng',
  );
  return banks;
}

export function savePaymentAccount(input: PaymentAccountInput): Promise<PaymentAccount> {
  return apiFetch<PaymentAccount>(
    `${API_URL}/admin/payments/account`,
    {
      method: 'PUT',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
    'lưu tài khoản nhận tiền',
  );
}
