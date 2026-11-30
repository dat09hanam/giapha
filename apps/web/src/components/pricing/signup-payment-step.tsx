'use client';

import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock3,
  Hourglass,
  TriangleAlert,
  XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { formatMoney, TransferDetails } from '@/components/payments/transfer-details';
import { InlineLoader } from '@/components/ui/heritage-loader';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  consentToSignup,
  getSignupPayment,
  reportSignupPayment,
  type SignupPayment,
} from '@/lib/pricing-api';
import { formatPlanDuration } from '@/lib/pricing-plans';
import { SITE_POLICY_LINKS } from '@/lib/site-contact';
import type { PlanPayment } from '@/types/family-plan';
import type { OpenedSignupFamily } from '@/types/pricing';

import styles from './pricing.module.css';

/** How often the step asks whether the transfer has arrived. */
const POLL_MS = 4000;

function Login({
  label,
  username,
  password,
}: {
  label: string;
  username: string;
  password: string;
}) {
  return (
    <div className="grid gap-1 rounded-xl border border-gold-500/30 bg-white/70 px-4 py-3 text-left text-sm">
      <p className="font-medium text-brand-950">{label}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        <dt className="text-stone-500">Tên đăng nhập</dt>
        <dd className="break-all font-semibold text-stone-900">{username}</dd>
        <dt className="text-stone-500">Mật khẩu</dt>
        <dd className="break-all font-semibold text-stone-900">{password}</dd>
      </dl>
    </div>
  );
}

/** Paid and the family is open: the logins (shown once), then on to the login page. */
function Opened({ opened, amount }: { opened: OpenedSignupFamily; amount: number }) {
  const router = useRouter();
  return (
    <div className="grid gap-3.5">
      <p className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden="true" />
        <span>
          Đã nhận {formatMoney(amount)} và tạo gia phả <strong>{opened.name}</strong>.{' '}
          {opened.google
            ? 'Trưởng họ đăng nhập bằng tài khoản Google đã liên kết.'
            : 'Hãy đăng nhập bằng tài khoản Trưởng họ bên dưới.'}
        </span>
      </p>
      {opened.accounts ? (
        <>
          {opened.accounts.clanHead ? (
            <Login label="Tài khoản Trưởng họ" {...opened.accounts.clanHead} />
          ) : null}
          <Login label="Tài khoản chung cho Thành viên" {...opened.accounts.member} />
          <p className="text-xs leading-5 text-stone-500">
            Hãy lưu lại, mật khẩu chỉ hiện một lần.
          </p>
        </>
      ) : null}
      <button type="button" className={styles.submit} onClick={() => router.push('/login')}>
        Đến trang đăng nhập
        <ArrowRight size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

function Outcome({
  payment,
  name,
  onClose,
}: {
  payment: PlanPayment;
  name: string;
  onClose: () => void;
}) {
  const content =
    payment.status === 'PAID'
      ? {
          icon: <CheckCircle2 size={44} strokeWidth={1.6} aria-hidden="true" />,
          title: 'Đã nhận thanh toán',
          text: `Cảm ơn ${name}. Chúng tôi đã nhận ${formatMoney(payment.amount)} cho gói “${payment.planName}” và sẽ liên hệ qua số điện thoại hoặc email bạn để lại để mở gia phả cho dòng họ.`,
        }
      : payment.status === 'REVIEW'
        ? {
            icon: (
              <TriangleAlert
                size={44}
                strokeWidth={1.6}
                className="text-amber-600"
                aria-hidden="true"
              />
            ),
            title: 'Đã nhận chuyển khoản',
            text: 'Khoản chuyển cần quản trị viên kiểm tra thêm (ví dụ số tiền chưa khớp). Quản trị viên đã được báo và sẽ liên hệ với bạn sớm.',
          }
        : {
            icon: (
              <XCircle size={44} strokeWidth={1.6} className="text-stone-500" aria-hidden="true" />
            ),
            title: 'Mã thanh toán đã đóng',
            text: 'Mã thanh toán này đã được quản trị viên đóng. Đăng ký của bạn vẫn được giữ; chúng tôi sẽ liên hệ để hướng dẫn tiếp.',
          };
  return (
    <div className={styles.thanks} role="status">
      {content.icon}
      <h3>{content.title}</h3>
      <p>{content.text}</p>
      <button type="button" className={styles.submit} onClick={onClose}>
        Đóng
      </button>
    </div>
  );
}

function BackLink({ onBack }: { onBack: () => void }) {
  return (
    <button type="button" className={styles.later} onClick={onBack}>
      <ArrowLeft size={14} className="mr-1 inline" aria-hidden="true" />
      Quay lại sửa thông tin đăng ký
    </button>
  );
}

/** The order before paying: plan, who signed up and the amount, with the "Xác nhận" button. */
function OrderSummary({
  payment,
  name,
  phone,
  onPay,
  onBack,
}: {
  payment: PlanPayment;
  name: string;
  phone: string;
  onPay: () => Promise<void>;
  onBack?: () => void;
}) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await onPay();
    } catch (caught: unknown) {
      setError(getApiErrorMessage(caught, 'xác nhận thanh toán'));
      setBusy(false);
    }
  }

  const rows: [label: string, value: string][] = [
    ['Gói dịch vụ', payment.planName],
    [
      'Thời hạn',
      payment.durationMonths === null
        ? 'Không thời hạn'
        : `${formatPlanDuration(payment.durationMonths)}, tính từ ngày mở gia phả`,
    ],
    ['Người đăng ký', name],
    ...(phone ? [['Số điện thoại', phone] as [string, string]] : []),
  ];
  return (
    <div className="grid gap-3.5">
      <h3 className={styles.formHeading}>
        <span className={styles.cloud} aria-hidden="true" />
        Xác nhận thanh toán
      </h3>
      <dl className="divide-y divide-gold-500/20 rounded-xl border border-gold-500/30 bg-white/70 px-4 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-stone-500">{label}</dt>
            <dd className="min-w-0 text-right font-semibold text-stone-900">{value}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 py-3">
          <dt className="shrink-0 font-semibold text-stone-700">Số tiền</dt>
          <dd className="text-xl font-bold text-brand-800">{formatMoney(payment.amount)}</dd>
        </div>
      </dl>
      <label className={styles.consent}>
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => setAgreed(event.currentTarget.checked)}
        />
        <span>
          Tôi đồng ý với{' '}
          <a
            className={styles.policy}
            href={SITE_POLICY_LINKS.terms}
            target="_blank"
            rel="noopener"
          >
            Quy định sử dụng dịch vụ
          </a>{' '}
          và{' '}
          <a
            className={styles.policy}
            href={SITE_POLICY_LINKS.privacy}
            target="_blank"
            rel="noopener"
          >
            Chính sách bảo mật
          </a>
        </span>
      </label>
      {error ? (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        className={styles.submit}
        disabled={!agreed || busy}
        title={agreed ? undefined : 'Hãy đồng ý với quy định sử dụng để tiếp tục.'}
        onClick={() => void pay()}
      >
        {busy ? <InlineLoader className="size-4" /> : null}
        Xác nhận
        {busy ? null : <ArrowRight size={18} aria-hidden="true" />}
      </button>
      {onBack ? <BackLink onBack={onBack} /> : null}
    </div>
  );
}

/**
 * Second step of the sign-up dialog. It opens on the order with a "Xác nhận" button, which shows
 * the VietQR transfer for the plan (its code was issued with the sign-up). SePay reports the money
 * to the server; the step then polls and turns into the result by itself. The sign-up is already
 * saved, so closing the dialog simply leaves it for the admin to follow up.
 */
export function SignupPaymentStep({
  registrationId,
  initial,
  name,
  phone,
  onClose,
  onBack,
}: {
  registrationId: string;
  initial: PlanPayment;
  /** The visitor's name and phone as typed in step 1, for the order and the thank-you. */
  name: string;
  phone: string;
  onClose: () => void;
  /** Back to step 1 to correct the sign-up, while nothing has been paid. */
  onBack?: () => void;
}) {
  const [payment, setPayment] = useState<SignupPayment>(initial);
  const [paying, setPaying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  // Checked only once the transfer details are on screen.
  const pendingId = paying && payment.status === 'PENDING' ? payment.id : null;
  useEffect(() => {
    if (!pendingId) return;
    const timer = window.setInterval(() => {
      // A failed check is retried on the next tick; the transfer details stay on screen.
      getSignupPayment(registrationId, pendingId)
        .then((latest) => {
          if (latest.status !== 'PENDING') setPayment(latest);
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [registrationId, pendingId]);

  async function report(): Promise<void> {
    setReporting(true);
    setReportError(null);
    try {
      setPayment(await reportSignupPayment(registrationId, payment.id));
    } catch (caught: unknown) {
      setReportError(getApiErrorMessage(caught, 'báo quản trị viên kiểm tra'));
    } finally {
      setReporting(false);
    }
  }

  if (payment.status === 'PAID' && payment.opened) {
    return <Opened opened={payment.opened} amount={payment.amount} />;
  }
  if (payment.status !== 'PENDING') {
    return <Outcome payment={payment} name={name} onClose={onClose} />;
  }
  if (!paying) {
    return (
      <OrderSummary
        payment={payment}
        name={name}
        phone={phone}
        onPay={async () => {
          await consentToSignup(registrationId);
          setPaying(true);
        }}
        onBack={onBack}
      />
    );
  }

  const duration =
    payment.durationMonths === null
      ? 'không thời hạn'
      : `thời hạn ${formatPlanDuration(payment.durationMonths).toLowerCase()}`;

  return (
    <div className="grid gap-3.5">
      <h3 className={styles.formHeading}>
        <span className={styles.cloud} aria-hidden="true" />
        Thanh toán qua chuyển khoản
      </h3>
      <div className="rounded-xl border border-gold-500/30 bg-gold-50/70 px-4 py-3 text-sm leading-6">
        <p>
          Gói <span className="font-semibold">“{payment.planName}”</span> ({duration}):{' '}
          <span className="font-semibold text-brand-800">{formatMoney(payment.amount)}</span>.
        </p>
        <p className="text-stone-600">
          Đăng ký của bạn đã được ghi nhận. Sau khi nhận tiền, chúng tôi liên hệ để mở gia phả trên
          gói này; thời hạn tính từ ngày gia phả được mở.
        </p>
      </div>
      <TransferDetails payment={payment} />
      <p className="flex gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900">
        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>
          Quét mã QR bằng ứng dụng ngân hàng, hoặc chuyển đúng số tiền với{' '}
          <strong>đúng nội dung “{payment.transfer.content}”</strong> để hệ thống tự nhận ra đăng ký
          của bạn. Mã có hiệu lực tới {new Date(payment.expiresAt).toLocaleString('vi-VN')}.
        </span>
      </p>
      <p className="flex items-center justify-center gap-2 text-sm text-stone-500" role="status">
        <Hourglass className="size-4 shrink-0 animate-pulse" aria-hidden="true" />
        Đang chờ thanh toán… màn hình sẽ tự cập nhật khi nhận được tiền.
      </p>
      {payment.reportedAt ? (
        <div
          role="status"
          className="flex gap-3 rounded-xl border border-gold-500/30 bg-paper px-4 py-3 text-sm text-stone-700"
        >
          <Clock3 className="mt-0.5 size-5 shrink-0 text-gold-700" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Đã báo quản trị viên lúc {new Date(payment.reportedAt).toLocaleString('vi-VN')}
            </p>
            <p className="mt-0.5 text-xs leading-5 text-stone-600">
              Quản trị viên sẽ đối chiếu sao kê và liên hệ với bạn. Bạn không cần chuyển thêm.
            </p>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-gold-500/50 bg-white px-3 py-2 text-sm font-semibold text-brand-900 transition hover:bg-gold-50 disabled:cursor-progress disabled:opacity-70"
          disabled={reporting}
          onClick={() => void report()}
        >
          {reporting ? (
            <InlineLoader className="size-4" />
          ) : (
            <BellRing className="size-4" aria-hidden="true" />
          )}
          Đã chuyển nhưng chưa thấy xác nhận? Báo quản trị viên kiểm tra
        </button>
      )}
      {reportError ? (
        <p className={styles.formError} role="alert">
          {reportError}
        </p>
      ) : null}
      {onBack && !payment.reportedAt ? <BackLink onBack={onBack} /> : null}
    </div>
  );
}
