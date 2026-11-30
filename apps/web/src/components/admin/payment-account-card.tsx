'use client';

import { CreditCard, KeyRound, Landmark, PencilLine, UserRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { SectionCard } from '@/components/admin/admin-layout';
import { BankSelect } from '@/components/admin/bank-select';
import { Field } from '@/components/auth/form-fields';
import { Button } from '@/components/ui/button';
import { Presence } from '@/components/ui/presence';
import { SheetDialog } from '@/components/ui/sheet-dialog';
import { useToast } from '@/components/ui/toast';
import { savePaymentAccount } from '@/lib/admin-payments-api';
import { getApiErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import type { PaymentAccount } from '@/types/payments';

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api').replace(/\/$/, '');
const WEBHOOK_URL = `${API_URL}/payments/sepay/webhook`;

const SOURCE_LABEL: Record<PaymentAccount['source'], string> = {
  database: 'Do quản trị viên lưu',
  env: 'Lấy từ cấu hình máy chủ (SEPAY_BANK…)',
  unset: 'Chưa cấu hình',
};

function StatusPill({ ok, children }: { ok: boolean; children: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset',
        ok
          ? 'bg-emerald-50 text-emerald-900 ring-emerald-700/25'
          : 'bg-amber-50 text-amber-900 ring-amber-700/25',
      )}
    >
      {children}
    </span>
  );
}

function AccountDialog({
  account,
  onClose,
  onSaved,
}: {
  account: PaymentAccount;
  onClose: () => void;
  onSaved: (account: PaymentAccount) => void;
}) {
  const [bank, setBank] = useState(account.bank ?? '');
  const [accountNumber, setAccountNumber] = useState(account.accountNumber ?? '');
  const [accountName, setAccountName] = useState(account.accountName ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!bank.trim()) {
      setError('Hãy chọn ngân hàng của tài khoản nhận tiền.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      onSaved(
        await savePaymentAccount({
          bank: bank.trim(),
          accountNumber: accountNumber.replace(/\s+/g, ''),
          accountName: accountName.trim(),
          currentPassword,
        }),
      );
    } catch (caught: unknown) {
      setError(getApiErrorMessage(caught, 'lưu tài khoản nhận tiền'));
      setSaving(false);
    }
  }

  return (
    <SheetDialog
      title="Tài khoản nhận tiền"
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button type="submit" form="payment-account-form" disabled={saving}>
            {saving ? 'Đang lưu…' : 'Lưu tài khoản'}
          </Button>
        </>
      }
    >
      <form
        id="payment-account-form"
        className="grid gap-4"
        onSubmit={(event) => void submit(event)}
      >
        <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-sm leading-6 text-amber-950">
          Mọi mã QR thanh toán mới sẽ chuyển tiền vào số tài khoản này. Nếu dùng tài khoản ảo (VA)
          của SePay, hãy chọn ngân hàng của VA và nhập số VA dành riêng cho Gia Phả (không nhập tài
          khoản chính). Tài khoản hoặc VA phải đã liên kết với SePay, nếu không hệ thống sẽ không tự
          nhận ra tiền về.
        </p>
        <BankSelect value={bank} onChange={setBank} />
        <Field
          id="payment-account-number"
          label="Số tài khoản hoặc số VA"
          icon={<CreditCard />}
          value={accountNumber}
          onChange={(event) => setAccountNumber(event.target.value.toUpperCase())}
          required
          maxLength={30}
          inputMode="text"
          autoComplete="off"
        />
        <Field
          id="payment-account-name"
          label="Chủ tài khoản"
          icon={<UserRound />}
          value={accountName}
          onChange={(event) => setAccountName(event.target.value.toUpperCase())}
          required
          minLength={2}
          maxLength={100}
          placeholder="NGUYEN VAN A"
          autoComplete="off"
        />
        {/*
          The browser fills the saved admin login into the text field just before a password, which
          would be "Chủ tài khoản". This hidden username field takes that fill instead; it is never read.
        */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
        />
        <Field
          id="payment-account-password"
          label="Mật khẩu quản trị hiện tại"
          icon={<KeyRound />}
          type="password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          required
          autoComplete="current-password"
        />
        {error ? (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}
      </form>
    </SheetDialog>
  );
}

/** The receiving account clan heads transfer to, and whether SePay can confirm transfers. */
export function PaymentAccountCard({ initial }: { initial: PaymentAccount }) {
  const showToast = useToast();
  const [account, setAccount] = useState(initial);
  const [editing, setEditing] = useState(false);
  const ready = account.source !== 'unset' && account.webhookReady;

  return (
    <SectionCard
      icon={<Landmark aria-hidden="true" />}
      title="Tài khoản nhận tiền"
      description="Trưởng họ chuyển khoản vào tài khoản này qua mã VietQR. SePay theo dõi tài khoản và báo về khi tiền vào để hệ thống tự gia hạn hoặc đổi gói."
      actions={
        <Button type="button" variant="outline" onClick={() => setEditing(true)}>
          <PencilLine className="size-4" aria-hidden="true" />
          {account.source === 'database' ? 'Sửa tài khoản' : 'Nhập tài khoản'}
        </Button>
      }
    >
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill ok={ready}>
            {ready ? 'Thanh toán tự động đang bật' : 'Thanh toán tự động chưa bật'}
          </StatusPill>
          <StatusPill ok={account.source !== 'unset'}>{SOURCE_LABEL[account.source]}</StatusPill>
          <StatusPill ok={account.webhookReady}>
            {account.webhookReady ? 'Đã có API key webhook' : 'Thiếu SEPAY_WEBHOOK_API_KEY'}
          </StatusPill>
        </div>
        {account.source === 'unset' ? (
          <p className="text-sm text-stone-600">
            Chưa có tài khoản nhận tiền nên trưởng họ chưa thể thanh toán trực tuyến; nút gia hạn và
            thanh toán gói được ẩn.
          </p>
        ) : (
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-stone-500">Ngân hàng</dt>
              <dd className="font-semibold text-stone-900">{account.bank}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">Số tài khoản</dt>
              <dd className="font-mono font-semibold tracking-wide text-stone-900">
                {account.accountNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">Chủ tài khoản</dt>
              <dd className="font-semibold text-stone-900">{account.accountName ?? '—'}</dd>
            </div>
          </dl>
        )}
        <details className="rounded-xl border border-gold-500/25 bg-paper/60 px-4 py-3 text-sm text-stone-700">
          <summary className="cursor-pointer font-semibold text-brand-900">
            Cách cài đặt trên my.sepay.vn
          </summary>
          <ol className="mt-3 grid list-decimal gap-2 pl-5 leading-6">
            <li>
              Liên kết tài khoản ngân hàng nhận tiền với SePay. Nếu tài khoản đó đã dùng cho dự án
              khác, tạo thêm một VA riêng cho Gia Phả (Ngân hàng → chi tiết tài khoản → Thêm VA) và
              nhập số VA ở trên.
            </li>
            <li>
              <strong>Công ty → Cấu hình chung → Cấu trúc mã thanh toán</strong>: tiền tố{' '}
              <code className="rounded bg-gold-100 px-1 font-mono">{account.codePrefix}</code>, hậu
              tố 8 ký tự chữ và số.
            </li>
            <li>
              <strong>WebHooks → Thêm webhook</strong>: sự kiện “Có tiền vào”, URL{' '}
              <code className="break-all rounded bg-gold-100 px-1 font-mono">{WEBHOOK_URL}</code>,
              chứng thực “API Key” (dán cùng giá trị với biến <code>SEPAY_WEBHOOK_API_KEY</code> của
              máy chủ API), bật gửi lại khi lỗi.
            </li>
          </ol>
        </details>
      </div>

      <Presence>
        {editing ? (
          <AccountDialog
            account={account}
            onClose={() => setEditing(false)}
            onSaved={(saved) => {
              setAccount(saved);
              setEditing(false);
              showToast({ kind: 'success', message: 'Đã lưu tài khoản nhận tiền.' });
            }}
          />
        ) : null}
      </Presence>
    </SectionCard>
  );
}
