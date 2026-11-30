'use client';

import {
  BellRing,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  Hourglass,
  TriangleAlert,
  XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { InlineLoader } from '@/components/ui/heritage-loader';
import { SheetDialog } from '@/components/ui/sheet-dialog';
import { getApiErrorMessage } from '@/lib/api-error';
import { createPlanPayment, getPlanPayment, reportPlanPayment } from '@/lib/family-plan-api';
import { formatPlanDuration } from '@/lib/pricing-plans';
import type { PlanPayment } from '@/types/family-plan';

/** How often the dialog asks whether the transfer has arrived. */
const POLL_MS = 4000;

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('vi-VN');
}

function formatMoney(value: number): string {
  return `${value.toLocaleString('vi-VN')}đ`;
}

function CopyRow({
  label,
  value,
  shown,
  emphasis = false,
}: {
  label: string;
  value: string;
  shown?: string;
  emphasis?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <div
      className={
        emphasis
          ? '-mx-2 flex items-center justify-between gap-3 rounded-lg bg-gold-50 px-2 py-2'
          : 'flex items-center justify-between gap-3 py-2'
      }
    >
      <div className="min-w-0">
        <dt className="text-xs text-stone-500">{label}</dt>
        <dd
          className={
            emphasis
              ? 'break-all font-mono text-base font-bold tracking-wide text-brand-900'
              : 'break-all font-semibold text-stone-900'
          }
        >
          {shown ?? value}
        </dd>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`Sao chép ${label.toLowerCase()}`}
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => setCopied(true));
        }}
      >
        {copied ? (
          <Check className="size-4 text-emerald-700" aria-hidden="true" />
        ) : (
          <Copy className="size-4" aria-hidden="true" />
        )}
      </Button>
    </div>
  );
}

function Summary({ payment }: { payment: PlanPayment }) {
  const duration = formatPlanDuration(payment.durationMonths).toLowerCase();
  if (payment.kind === 'RENEW') {
    return (
      <div className="rounded-xl border border-gold-500/30 bg-gold-50/70 px-4 py-3 text-sm">
        <p>
          Gia hạn gói <span className="font-semibold">“{payment.planName}”</span> thêm {duration}{' '}
          với giá{' '}
          <span className="font-semibold text-brand-800">{formatMoney(payment.amount)}</span> (giữ
          nguyên giá lúc đăng ký gói).
        </p>
        {payment.previewExpiresAt ? (
          <p className="mt-1 text-stone-600">
            Hạn dùng mới sau khi thanh toán: {formatDate(payment.previewExpiresAt)}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-gold-500/30 bg-gold-50/70 px-4 py-3 text-sm">
      <p>
        Chuyển sang gói <span className="font-semibold">“{payment.planName}”</span> (
        {payment.durationMonths === null ? 'không thời hạn' : `thời hạn ${duration}`}) với giá{' '}
        <span className="font-semibold text-brand-800">{formatMoney(payment.amount)}</span>.
      </p>
      <p className="mt-1 text-stone-600">
        Gói mới được kích hoạt ngay khi nhận được tiền và tính thời hạn từ ngày thanh toán
        {payment.previewExpiresAt ? `: dùng tới ngày ${formatDate(payment.previewExpiresAt)}` : ''}.
        Dữ liệu của dòng họ luôn được giữ nguyên.
      </p>
    </div>
  );
}

function Outcome({ payment }: { payment: PlanPayment }) {
  if (payment.status === 'PAID') {
    return (
      <div className="grid justify-items-center gap-3 py-6 text-center" role="status">
        <CheckCircle2 className="size-12 text-emerald-600" aria-hidden="true" />
        <p className="text-lg font-semibold text-stone-900">
          {payment.kind === 'RENEW' ? 'Gia hạn thành công' : 'Đã kích hoạt gói mới'}
        </p>
        <p className="text-sm text-stone-600">
          {payment.kind === 'RENEW'
            ? `Gói “${payment.planName}” đã được gia hạn`
            : `Dòng họ đã chuyển sang gói “${payment.planName}”`}
          {payment.extendedTo
            ? ` tới ngày ${formatDate(payment.extendedTo)}`
            : payment.kind === 'CHANGE'
              ? ', dùng không thời hạn'
              : ''}
          . Cảm ơn dòng họ đã tiếp tục đồng hành.
        </p>
      </div>
    );
  }
  if (payment.status === 'REVIEW') {
    return (
      <div className="grid justify-items-center gap-3 py-6 text-center" role="status">
        <TriangleAlert className="size-12 text-amber-600" aria-hidden="true" />
        <p className="text-lg font-semibold text-stone-900">Đã nhận chuyển khoản</p>
        <p className="text-sm text-stone-600">
          Khoản chuyển cần quản trị viên kiểm tra thêm trước khi áp dụng. Quản trị viên đã được báo
          và sẽ liên hệ với dòng họ sớm.
        </p>
      </div>
    );
  }
  return (
    <div className="grid justify-items-center gap-3 py-6 text-center" role="status">
      <XCircle className="size-12 text-stone-500" aria-hidden="true" />
      <p className="text-lg font-semibold text-stone-900">Mã thanh toán đã đóng</p>
      <p className="text-sm text-stone-600">
        Quản trị viên đã đóng mã thanh toán này. Nếu dòng họ vẫn muốn thanh toán, hãy đóng hộp thoại
        và tạo mã mới; cần hỗ trợ thì liên hệ quản trị viên.
      </p>
    </div>
  );
}

/**
 * Pays for the family plan by VietQR transfer. Without a plan it renews the family's plan; with
 * one it buys that plan. SePay reports the transfer to the server, which applies the plan; the
 * dialog polls and switches to the result by itself. "Báo quản trị viên kiểm tra" asks the admin
 * to check by hand when the money left but nothing changed (usually a mistyped content).
 */
export function PlanPaymentDialog({
  familySlug,
  plan,
  onClose,
}: {
  familySlug: string;
  /** The plan to buy; null renews the family's current plan. */
  plan: { id: string; name: string } | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [payment, setPayment] = useState<PlanPayment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const planId = plan?.id;

  useEffect(() => {
    let active = true;
    createPlanPayment(familySlug, planId)
      .then((created) => {
        if (active) setPayment(created);
      })
      .catch((caught: unknown) => {
        if (active) setError(getApiErrorMessage(caught, 'tạo mã thanh toán'));
      });
    return () => {
      active = false;
    };
  }, [familySlug, planId]);

  const paymentId = payment?.status === 'PENDING' ? payment.id : null;
  useEffect(() => {
    if (!paymentId) return;
    const timer = window.setInterval(() => {
      // A failed check is retried on the next tick; the transfer details stay on screen.
      getPlanPayment(familySlug, paymentId)
        .then((latest) => {
          if (latest.status !== 'PENDING') setPayment(latest);
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [familySlug, paymentId]);

  async function report(): Promise<void> {
    if (!payment) return;
    setReporting(true);
    setReportError(null);
    try {
      setPayment(await reportPlanPayment(familySlug, payment.id));
    } catch (caught: unknown) {
      setReportError(getApiErrorMessage(caught, 'báo quản trị viên kiểm tra'));
    } finally {
      setReporting(false);
    }
  }

  const finished = payment !== null && payment.status !== 'PENDING';
  function close(): void {
    if (finished) router.refresh();
    onClose();
  }

  return (
    <SheetDialog
      title={plan ? `Thanh toán gói “${plan.name}”` : 'Gia hạn gói dịch vụ'}
      onClose={close}
      busy={reporting}
      footer={
        <Button type="button" variant={finished ? 'default' : 'ghost'} onClick={close}>
          {finished ? 'Xong' : 'Đóng'}
        </Button>
      }
    >
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : !payment ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-stone-500">
          <InlineLoader className="size-4" />
          Đang tạo mã thanh toán…
        </div>
      ) : payment.status !== 'PENDING' ? (
        <Outcome payment={payment} />
      ) : (
        <div className="grid gap-4">
          <Summary payment={payment} />
          <div className="grid items-center gap-4 sm:grid-cols-[13rem_minmax(0,1fr)]">
            {/* eslint-disable-next-line @next/next/no-img-element -- QR is drawn by vietqr.app */}
            <img
              src={payment.transfer.qrUrl}
              alt={`Mã QR chuyển ${formatMoney(payment.amount)} với nội dung ${payment.code}`}
              className="mx-auto w-52 rounded-xl border border-gold-500/30 bg-white p-2"
            />
            <dl className="divide-y divide-gold-500/20 text-sm">
              <CopyRow label="Ngân hàng" value={payment.transfer.bank} />
              <CopyRow label="Số tài khoản" value={payment.transfer.accountNumber} />
              {payment.transfer.accountName ? (
                <CopyRow label="Chủ tài khoản" value={payment.transfer.accountName} />
              ) : null}
              <CopyRow
                label="Số tiền"
                value={String(payment.amount)}
                shown={formatMoney(payment.amount)}
              />
              <CopyRow label="Nội dung chuyển khoản" value={payment.transfer.content} emphasis />
            </dl>
          </div>
          <p className="flex gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Quét mã QR bằng ứng dụng ngân hàng, hoặc chuyển đúng số tiền với{' '}
              <strong>đúng nội dung “{payment.transfer.content}”</strong> để hệ thống tự nhận ra
              dòng họ và gói. Ghi sai nội dung thì quản trị viên sẽ phải kích hoạt thủ công. Mã có
              hiệu lực tới {new Date(payment.expiresAt).toLocaleString('vi-VN')}.
            </span>
          </p>
          <p
            className="flex items-center justify-center gap-2 text-sm text-stone-500"
            role="status"
          >
            <Hourglass className="size-4 animate-pulse" aria-hidden="true" />
            Đang chờ thanh toán… trang sẽ tự cập nhật khi nhận được tiền, thường trong vòng 1 phút.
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
                  Quản trị viên sẽ đối chiếu sao kê và kích hoạt gói. Dòng họ không cần chuyển thêm.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={reporting}
                onClick={() => void report()}
                className="w-full"
              >
                {reporting ? (
                  <InlineLoader className="size-4" />
                ) : (
                  <BellRing className="size-4" aria-hidden="true" />
                )}
                Đã chuyển nhưng chưa thấy kích hoạt? Báo quản trị viên kiểm tra
              </Button>
              {reportError ? (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                  {reportError}
                </p>
              ) : null}
            </div>
          )}
        </div>
      )}
    </SheetDialog>
  );
}
