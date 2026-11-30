'use client';

import {
  ArrowDownToLine,
  ArrowRight,
  BadgeCheck,
  BellRing,
  CheckCheck,
  ReceiptText,
  Search,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';

import { SectionCard } from '@/components/admin/admin-layout';
import { PaymentAccountCard } from '@/components/admin/payment-account-card';
import { Field } from '@/components/auth/form-fields';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Presence } from '@/components/ui/presence';
import { Segmented } from '@/components/ui/segmented';
import { SheetDialog } from '@/components/ui/sheet-dialog';
import { useToast } from '@/components/ui/toast';
import {
  confirmPlanPayment,
  rejectPlanPayment,
  resolveSepayTransfer,
} from '@/lib/admin-payments-api';
import { getApiErrorMessage } from '@/lib/api-error';
import { formatPlanDuration } from '@/lib/pricing-plans';
import { cn } from '@/lib/utils';
import type { PlanPaymentStatus } from '@/types/family-plan';
import {
  paymentNeedsAction,
  type AdminPaymentsOverview,
  type AdminPlanPayment,
  type AdminSepayTransfer,
  type SepayTransferStatus,
} from '@/types/payments';

const DATE_TIME = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function formatMoney(value: number): string {
  return `${value.toLocaleString('vi-VN')}đ`;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

function plain(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
}

const PAYMENT_STATUS: Record<PlanPaymentStatus, { label: string; className: string }> = {
  PENDING: {
    label: 'Chờ chuyển khoản',
    className: 'bg-stone-100 text-stone-700 ring-stone-400/30',
  },
  PAID: {
    label: 'Đã thanh toán',
    className: 'bg-emerald-50 text-emerald-900 ring-emerald-700/25',
  },
  REVIEW: { label: 'Cần kiểm tra', className: 'bg-amber-50 text-amber-900 ring-amber-700/25' },
  REJECTED: { label: 'Đã đóng', className: 'bg-stone-100 text-stone-500 ring-stone-400/30' },
};

const TRANSFER_STATUS: Record<SepayTransferStatus, { label: string; className: string }> = {
  APPLIED: {
    label: 'Đã áp dụng',
    className: 'bg-emerald-50 text-emerald-900 ring-emerald-700/25',
  },
  REVIEW: { label: 'Cần xử lý', className: 'bg-amber-50 text-amber-900 ring-amber-700/25' },
  RESOLVED: { label: 'Đã xử lý', className: 'bg-stone-100 text-stone-600 ring-stone-400/30' },
};

function Pill({ className, children }: { className: string; children: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-semibold ring-1 ring-inset',
        className,
      )}
    >
      {children}
    </span>
  );
}

function PaymentStatusPill({ payment }: { payment: AdminPlanPayment }) {
  if (payment.status === 'PENDING' && payment.reportedAt) {
    return (
      <Pill className="bg-brand-50 text-brand-800 ring-brand-700/25">Trưởng họ báo đã chuyển</Pill>
    );
  }
  const status = PAYMENT_STATUS[payment.status];
  return <Pill className={status.className}>{status.label}</Pill>;
}

/** The line under the payer's name: the family's address, or the visitor's phone. */
function payerDetail(payer: AdminPlanPayment['payer']): string {
  return payer.kind === 'FAMILY'
    ? `/${payer.slug}${payer.deleted ? ' · đã xóa' : ''}`
    : `Đăng ký mới · ${payer.phone}${payer.cancelled ? ' · đã hủy' : ''}`;
}

/** What the payment buys, e.g. "Gia hạn Gói Vàng · 1 năm" or "Gói Bạc → Gói Vàng". */
function PurchaseLine({ payment }: { payment: AdminPlanPayment }) {
  if (payment.kind === 'SIGNUP') {
    return (
      <p className="truncate font-medium text-wood-800">
        Đăng ký “{payment.planName}” · {formatPlanDuration(payment.durationMonths).toLowerCase()}
      </p>
    );
  }
  if (payment.kind === 'RENEW') {
    return (
      <p className="truncate font-medium text-wood-800">
        Gia hạn “{payment.planName}” · {formatPlanDuration(payment.durationMonths).toLowerCase()}
      </p>
    );
  }
  return (
    <p className="flex min-w-0 items-center gap-1.5 font-medium text-wood-800">
      <span className="truncate text-stone-500">{payment.fromPlanName ?? 'Gói cũ'}</span>
      <ArrowRight className="size-3.5 shrink-0 text-gold-700" aria-label="sang" />
      <span className="truncate">{payment.planName}</span>
    </p>
  );
}

/** How a settled payment was settled, for the history list. */
function settledLine(payment: AdminPlanPayment): string | null {
  const parts: string[] = [];
  if (payment.status === 'PAID') {
    parts.push(
      payment.viaSepay && !payment.resolvedByName
        ? 'SePay tự xác nhận'
        : `Xác nhận tay${payment.resolvedByName ? ` bởi ${payment.resolvedByName}` : ''}`,
    );
    if (payment.paidAt) parts.push(DATE_TIME.format(new Date(payment.paidAt)));
    parts.push(payment.extendedTo ? `hạn mới ${formatDate(payment.extendedTo)}` : 'không thời hạn');
  }
  if (payment.status === 'REJECTED') {
    parts.push(`Đóng${payment.resolvedByName ? ` bởi ${payment.resolvedByName}` : ''}`);
  }
  if (payment.paidAmount !== null && payment.paidAmount !== payment.amount) {
    parts.push(`nhận ${formatMoney(payment.paidAmount)}`);
  }
  if (payment.bankReference) parts.push(`mã GD ${payment.bankReference}`);
  if (payment.adminNote) parts.push(`ghi chú: ${payment.adminNote}`);
  return parts.length ? parts.join(' · ') : null;
}

type Decision = { payment: AdminPlanPayment; action: 'confirm' | 'reject' };

function DecisionDialog({
  decision,
  onClose,
  onDone,
}: {
  decision: Decision;
  onClose: () => void;
  onDone: (saved: AdminPlanPayment) => void;
}) {
  const { payment, action } = decision;
  const [bankReference, setBankReference] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirming = action === 'confirm';

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const input = { note: note.trim() || undefined };
      onDone(
        confirming
          ? await confirmPlanPayment(payment.id, {
              ...input,
              bankReference: bankReference.trim() || undefined,
            })
          : await rejectPlanPayment(payment.id, input),
      );
    } catch (caught: unknown) {
      setError(getApiErrorMessage(caught, confirming ? 'xác nhận thanh toán' : 'từ chối'));
      setSaving(false);
    }
  }

  return (
    <SheetDialog
      title={confirming ? 'Xác nhận đã nhận tiền' : 'Từ chối thanh toán'}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button
            type="submit"
            form="payment-decision-form"
            className={cn(!confirming && 'bg-red-700 text-white hover:bg-red-800')}
            disabled={saving}
          >
            {saving
              ? 'Đang lưu…'
              : confirming
                ? payment.kind === 'SIGNUP'
                  ? 'Xác nhận đã nhận tiền'
                  : 'Xác nhận & áp dụng gói'
                : 'Từ chối'}
          </Button>
        </>
      }
    >
      <form
        id="payment-decision-form"
        className="grid gap-4"
        onSubmit={(event) => void submit(event)}
      >
        <div className="rounded-xl border border-gold-500/30 bg-gold-50/70 px-4 py-3 text-sm">
          <p className="font-semibold text-brand-900">{payment.payer.name}</p>
          <p className="text-xs text-stone-500">{payerDetail(payment.payer)}</p>
          <PurchaseLine payment={payment} />
          <p className="mt-1 text-stone-600">
            {formatMoney(payment.amount)} · nội dung{' '}
            <span className="font-mono font-semibold">{payment.code}</span>
            {payment.paidAmount !== null ? ` · đã nhận ${formatMoney(payment.paidAmount)}` : ''}
          </p>
        </div>
        <p className="text-sm leading-6 text-stone-600">
          {confirming
            ? payment.kind === 'SIGNUP'
              ? 'Đăng ký được ghi nhận đã thanh toán. Gia phả chưa được mở: hãy liên hệ khách và mở dòng họ trên gói này. Chỉ xác nhận khi sao kê đã có khoản tiền này.'
              : payment.kind === 'RENEW'
                ? 'Gói của dòng họ được gia hạn thêm một kỳ ngay bây giờ. Chỉ xác nhận khi sao kê đã có khoản tiền này.'
                : 'Dòng họ được chuyển sang gói mới ngay bây giờ, thời hạn tính từ hôm nay, với giá đã thanh toán. Chỉ xác nhận khi sao kê đã có khoản tiền này.'
            : payment.kind === 'SIGNUP'
              ? 'Mã thanh toán được đóng. Dùng khi không thấy tiền về, hoặc khoản tiền đã được hoàn lại.'
              : 'Mã thanh toán được đóng và gói của dòng họ không đổi. Dùng khi không thấy tiền về, hoặc khoản tiền đã được hoàn lại.'}
        </p>
        {confirming ? (
          <Field
            id="payment-bank-reference"
            label="Mã giao dịch ngân hàng (không bắt buộc)"
            value={bankReference}
            onChange={(event) => setBankReference(event.target.value.toUpperCase())}
            maxLength={100}
            placeholder="Mã trên sao kê, mỗi mã chỉ dùng một lần"
            autoComplete="off"
          />
        ) : null}
        <Field
          id="payment-admin-note"
          label="Ghi chú (không bắt buộc)"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={255}
          autoComplete="off"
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

function TransferLine({ transfer }: { transfer: AdminSepayTransfer }) {
  return (
    <p className="text-xs leading-5 text-stone-600">
      SePay #{transfer.sepayId}: nhận{' '}
      <span className="font-semibold text-stone-800">{formatMoney(transfer.amount)}</span>
      {transfer.gateway ? ` qua ${transfer.gateway}` : ''} lúc{' '}
      {transfer.transactionDate ?? DATE_TIME.format(new Date(transfer.createdAt))}
      {transfer.note ? (
        <>
          {' — '}
          <span className="font-medium text-amber-900">{transfer.note}</span>
        </>
      ) : null}
    </p>
  );
}

type HistoryFilter = 'ALL' | PlanPaymentStatus;

/**
 * The platform admin's "Thanh toán" tab, as in the wedding app's billing screens: what needs a
 * decision first (transfers SePay could not apply, transfers the clan head reported), then every
 * plan payment and every SePay transfer for reconciliation.
 */
export function PaymentsPanel({ initial }: { initial: AdminPaymentsOverview }) {
  const confirm = useConfirm();
  const showToast = useToast();
  const router = useRouter();
  const [payments, setPayments] = useState(initial.payments);
  const [transfers, setTransfers] = useState(initial.transfers);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<HistoryFilter>('ALL');
  const [query, setQuery] = useState('');

  const open = payments.filter(paymentNeedsAction);
  const openIds = new Set(open.map((payment) => payment.id));
  const looseTransfers = transfers.filter(
    (transfer) =>
      transfer.status === 'REVIEW' && !(transfer.paymentId && openIds.has(transfer.paymentId)),
  );

  const counts = useMemo(() => {
    const byStatus = new Map<PlanPaymentStatus, number>();
    for (const payment of payments) {
      byStatus.set(payment.status, (byStatus.get(payment.status) ?? 0) + 1);
    }
    return byStatus;
  }, [payments]);

  const shown = useMemo(() => {
    const needle = plain(query.trim());
    return payments.filter(
      (payment) =>
        (filter === 'ALL' || payment.status === filter) &&
        (!needle ||
          plain(
            `${payment.code} ${payment.payer.name} ${payerDetail(payment.payer)} ${payment.planName} ${payment.bankReference ?? ''}`,
          ).includes(needle)),
    );
  }, [payments, filter, query]);

  function settled(saved: AdminPlanPayment): void {
    setPayments((current) => current.map((entry) => (entry.id === saved.id ? saved : entry)));
    // The server settles the transfers waiting on this payment with it.
    setTransfers((current) =>
      current.map((transfer) =>
        transfer.paymentId === saved.id && transfer.status === 'REVIEW'
          ? { ...transfer, status: 'RESOLVED', resolvedAt: new Date().toISOString() }
          : transfer,
      ),
    );
    setDecision(null);
    showToast({
      kind: 'success',
      message:
        saved.status === 'PAID'
          ? `Đã xác nhận thanh toán của ${saved.payer.name}.`
          : `Đã đóng mã ${saved.code}.`,
    });
    // The sidebar badge and the families list are read on the server.
    router.refresh();
  }

  async function resolve(transfer: AdminSepayTransfer): Promise<void> {
    const ok = await confirm({
      title: 'Đánh dấu giao dịch đã xử lý?',
      message: `Khoản ${formatMoney(transfer.amount)} (mã ${transfer.code}) sẽ không còn trong danh sách cần xử lý. Hệ thống không tự hoàn tiền; hãy xử lý với người chuyển trước.`,
      confirmLabel: 'Đã xử lý',
    });
    if (!ok) return;
    setBusyId(transfer.id);
    try {
      const saved = await resolveSepayTransfer(transfer.id);
      setTransfers((current) => current.map((entry) => (entry.id === saved.id ? saved : entry)));
      router.refresh();
    } catch (error: unknown) {
      showToast({ kind: 'error', message: getApiErrorMessage(error, 'cập nhật giao dịch') });
    } finally {
      setBusyId(null);
    }
  }

  function actionsFor(payment: AdminPlanPayment) {
    // A sign-up confirmed by hand only records the money, so a cancelled one can still be settled.
    const canConfirm =
      payment.status !== 'PAID' && !(payment.payer.kind === 'FAMILY' && payment.payer.deleted);
    const canReject = payment.status === 'PENDING' || payment.status === 'REVIEW';
    return (
      <div className="flex items-center gap-1.5">
        {canConfirm ? (
          <Button
            type="button"
            size="sm"
            variant={paymentNeedsAction(payment) ? 'default' : 'outline'}
            disabled={busyId !== null}
            onClick={() => setDecision({ payment, action: 'confirm' })}
          >
            <BadgeCheck className="size-4" aria-hidden="true" />
            Xác nhận
          </Button>
        ) : null}
        {canReject ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Từ chối mã ${payment.code}`}
            title="Từ chối"
            disabled={busyId !== null}
            onClick={() => setDecision({ payment, action: 'reject' })}
          >
            <X className="size-4 text-stone-600" aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    );
  }

  const filterOptions = [
    { value: 'ALL' as const, label: 'Tất cả', count: payments.length },
    ...(['PENDING', 'REVIEW', 'PAID', 'REJECTED'] as const).map((status) => ({
      value: status,
      label: PAYMENT_STATUS[status].label,
      count: counts.get(status) ?? 0,
    })),
  ];

  return (
    <div className="grid min-w-0 gap-6">
      <PaymentAccountCard initial={initial.account} />

      <SectionCard
        icon={<BellRing aria-hidden="true" />}
        title="Cần xử lý"
        description="Khoản tiền SePay không tự áp dụng được (chuyển thiếu, trả trùng, mã không tồn tại…) và các lần trưởng họ báo đã chuyển nhưng chưa thấy kích hoạt. Đối chiếu sao kê rồi xác nhận hoặc từ chối."
      >
        {open.length === 0 && looseTransfers.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gold-500/40 py-8 text-center text-sm text-stone-500">
            Không có khoản nào cần xử lý.
          </p>
        ) : (
          <ul className="grid gap-3">
            {open.map((payment) => (
              <li
                key={payment.id}
                className="grid gap-2 rounded-xl border border-brand-700/30 bg-white/85 p-4 shadow-[inset_4px_0_0_var(--color-brand-700)]"
              >
                <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_auto] md:items-center">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-brand-950">{payment.payer.name}</p>
                    <p className="truncate text-xs text-stone-500">{payerDetail(payment.payer)}</p>
                    <div className="mt-1.5">
                      <PaymentStatusPill payment={payment} />
                    </div>
                  </div>
                  <div className="min-w-0 text-sm">
                    <PurchaseLine payment={payment} />
                    <p className="text-xs text-stone-500">
                      {formatMoney(payment.amount)} · mã{' '}
                      <span className="font-mono font-semibold text-brand-800">{payment.code}</span>
                    </p>
                  </div>
                  {actionsFor(payment)}
                </div>
                {payment.reportedAt && payment.status === 'PENDING' ? (
                  <p className="text-xs leading-5 text-stone-600">
                    {payment.payer.kind === 'FAMILY' ? 'Trưởng họ' : 'Khách đăng ký'} báo đã chuyển
                    lúc {DATE_TIME.format(new Date(payment.reportedAt))} nhưng SePay chưa ghi nhận
                    khoản nào mang mã này.
                  </p>
                ) : null}
                {transfers
                  .filter((transfer) => transfer.paymentId === payment.id)
                  .map((transfer) => (
                    <TransferLine key={transfer.id} transfer={transfer} />
                  ))}
              </li>
            ))}
            {looseTransfers.map((transfer) => (
              <li
                key={transfer.id}
                className="grid gap-2 rounded-xl border border-amber-700/30 bg-white/85 p-4 shadow-[inset_4px_0_0_var(--color-amber-600)]"
              >
                <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_auto] md:items-center">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-brand-950">
                      {transfer.payerName ?? 'Không rõ người chuyển'}
                    </p>
                    <div className="mt-1.5">
                      <Pill className={TRANSFER_STATUS.REVIEW.className}>Giao dịch cần xử lý</Pill>
                    </div>
                  </div>
                  <div className="min-w-0 text-sm">
                    <p className="font-medium text-wood-800">{formatMoney(transfer.amount)}</p>
                    <p className="truncate text-xs text-stone-500" title={transfer.content ?? ''}>
                      mã <span className="font-mono font-semibold">{transfer.code}</span>
                      {transfer.content ? ` · “${transfer.content}”` : ''}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId !== null}
                    onClick={() => void resolve(transfer)}
                  >
                    <CheckCheck className="size-4" aria-hidden="true" />
                    Đã xử lý
                  </Button>
                </div>
                <TransferLine transfer={transfer} />
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        icon={<ReceiptText aria-hidden="true" />}
        title="Lịch sử thanh toán"
        description="Mọi mã thanh toán gia hạn và đổi gói của các dòng họ. Có thể xác nhận tay cả khi trưởng họ chưa báo, ví dụ khi họ ghi sai nội dung chuyển khoản."
      >
        <div className="grid gap-4">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-center">
            <Segmented
              label="Lọc theo trạng thái"
              options={filterOptions}
              value={filter}
              onChange={setFilter}
              className="overflow-x-auto"
            />
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gold-700"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                aria-label="Tìm theo mã thanh toán, dòng họ hoặc gói"
                placeholder="Tìm mã, dòng họ, gói…"
                onChange={(event) => setQuery(event.currentTarget.value)}
                className="h-11 w-full rounded-lg border border-gold-700/45 bg-[var(--card)] pl-10 pr-3 text-base outline-none transition focus:border-brand-700 focus:ring-2 focus:ring-brand-700/15 sm:text-sm"
              />
            </div>
          </div>
          {shown.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gold-500/40 py-10 text-center text-sm text-stone-500">
              {payments.length === 0
                ? 'Chưa có mã thanh toán nào. Mã được tạo khi trưởng họ bấm gia hạn hoặc thanh toán gói.'
                : 'Không có thanh toán nào khớp bộ lọc.'}
            </p>
          ) : (
            <ul className="grid gap-2">
              {shown.map((payment) => {
                const detail = settledLine(payment);
                return (
                  <li
                    key={payment.id}
                    className="grid gap-2 rounded-xl border border-gold-500/25 bg-white/85 px-4 py-3"
                  >
                    <div className="grid gap-2 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_auto] md:items-center">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-brand-950">
                          {payment.payer.name}
                        </p>
                        <p className="text-xs text-stone-500">
                          Tạo lúc {DATE_TIME.format(new Date(payment.createdAt))}
                        </p>
                      </div>
                      <div className="min-w-0 text-sm">
                        <PurchaseLine payment={payment} />
                        <p className="text-xs text-stone-500">
                          {formatMoney(payment.amount)} · mã{' '}
                          <span className="font-mono font-semibold text-brand-800">
                            {payment.code}
                          </span>
                        </p>
                      </div>
                      <div>
                        <PaymentStatusPill payment={payment} />
                      </div>
                      {actionsFor(payment)}
                    </div>
                    {detail ? <p className="text-xs leading-5 text-stone-600">{detail}</p> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </SectionCard>

      <SectionCard
        icon={<ArrowDownToLine aria-hidden="true" />}
        title="Giao dịch SePay"
        description="Các khoản tiền vào có mã thanh toán của hệ thống mà SePay đã báo về, mới nhất trước. Khoản không mang mã nào không được lưu."
      >
        {transfers.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gold-500/40 py-8 text-center text-sm text-stone-500">
            Chưa có giao dịch nào từ SePay.
          </p>
        ) : (
          <ul className="grid gap-2">
            {transfers.map((transfer) => {
              const status = TRANSFER_STATUS[transfer.status];
              return (
                <li
                  key={transfer.id}
                  className="grid gap-1 rounded-xl border border-gold-500/25 bg-white/85 px-4 py-3 text-sm md:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1.4fr)_auto] md:items-center md:gap-3"
                >
                  <p className="font-semibold text-stone-900">{formatMoney(transfer.amount)}</p>
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-semibold text-brand-800">
                      {transfer.code}
                    </p>
                    <p className="truncate text-xs text-stone-500">
                      {transfer.payerName ?? 'Không rõ người chuyển'}
                    </p>
                  </div>
                  <p
                    className="min-w-0 truncate text-xs text-stone-500"
                    title={transfer.content ?? ''}
                  >
                    {transfer.transactionDate ?? DATE_TIME.format(new Date(transfer.createdAt))}
                    {transfer.gateway ? ` · ${transfer.gateway}` : ''}
                    {transfer.note ? ` · ${transfer.note}` : ''}
                  </p>
                  <Pill className={status.className}>{status.label}</Pill>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      <Presence>
        {decision ? (
          <DecisionDialog decision={decision} onClose={() => setDecision(null)} onDone={settled} />
        ) : null}
      </Presence>
    </div>
  );
}
