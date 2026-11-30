'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import type { PlanPayment } from '@/types/family-plan';

export function formatMoney(value: number): string {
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

/** The VietQR image and the transfer details to copy, shared by every plan payment dialog. */
export function TransferDetails({ payment }: { payment: PlanPayment }) {
  return (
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
  );
}
