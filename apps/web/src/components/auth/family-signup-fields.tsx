'use client';

import { ArrowRight, CheckCircle2, MapPin, Phone, Users } from 'lucide-react';

import { AmbassadorCodeField } from '@/components/ambassador/ambassador-code-field';
import { Button } from '@/components/ui/button';
import { DeathAnniversaryPicker } from '@/components/ui/death-anniversary-picker';
import type { GoogleSignupInput, GoogleSignupResult } from '@/lib/auth-api';
import { formatPhone, phoneDigits } from '@/lib/phone';
import { SITE_POLICY_LINKS } from '@/lib/site-contact';

import { Field } from './form-fields';

const linkClass = 'font-medium text-brand-800 underline underline-offset-4';

/** What a family opened by Google self-service sign-up starts with. */
export type FamilySignupDetails = {
  name: string;
  /** `MM-DD` from the picker; empty until chosen. */
  deathAnniversary: string;
  ancestryOrigin: string;
  /** As typed, e.g. 0963.966.405. */
  headPhone: string;
  ambassadorCode: string;
  agreed: boolean;
};

export const EMPTY_FAMILY_SIGNUP: FamilySignupDetails = {
  name: '',
  deathAnniversary: '',
  ancestryOrigin: '',
  headPhone: '',
  ambassadorCode: '',
  agreed: false,
};

export function toGoogleSignupInput(
  credential: string,
  details: FamilySignupDetails,
): GoogleSignupInput {
  return {
    credential,
    name: details.name.trim(),
    deathAnniversary: details.deathAnniversary,
    ancestryOrigin: details.ancestryOrigin.trim() || undefined,
    headPhone: phoneDigits(details.headPhone),
    ambassadorCode: details.ambassadorCode || undefined,
    agreed: details.agreed,
  };
}

/**
 * The family details of a Google self-service sign-up, shared by the sign-up page and the pricing
 * dialog. `idPrefix` keeps ids unique; `inputClassName` lets the dialog style the inputs its way.
 */
export function FamilySignupFields({
  value,
  onChange,
  idPrefix,
  inputClassName,
  disabled = false,
  showConsent = true,
}: {
  value: FamilySignupDetails;
  onChange: (next: FamilySignupDetails) => void;
  idPrefix: string;
  inputClassName?: string;
  disabled?: boolean;
  /** False when the terms are agreed later, on the payment step. */
  showConsent?: boolean;
}) {
  function set<K extends keyof FamilySignupDetails>(key: K, next: FamilySignupDetails[K]): void {
    onChange({ ...value, [key]: next });
  }
  return (
    <>
      <Field
        id={`${idPrefix}-family-name`}
        name="name"
        label="Tên dòng họ *"
        icon={<Users />}
        className={inputClassName}
        placeholder="Họ Nguyễn"
        minLength={2}
        maxLength={100}
        value={value.name}
        onChange={(event) => set('name', event.target.value)}
        disabled={disabled}
        required
      />
      <DeathAnniversaryPicker
        id={`${idPrefix}-death-anniversary`}
        label="Ngày giỗ họ *"
        value={value.deathAnniversary}
        onChange={(next) => set('deathAnniversary', next)}
        disabled={disabled}
        required
      />
      <Field
        id={`${idPrefix}-ancestry-origin`}
        name="ancestryOrigin"
        label="Quê quán, nguồn gốc"
        icon={<MapPin />}
        className={inputClassName}
        placeholder="Thanh Lộc, Can Lộc, Hà Tĩnh"
        maxLength={255}
        value={value.ancestryOrigin}
        onChange={(event) => set('ancestryOrigin', event.target.value)}
        disabled={disabled}
      />
      <Field
        id={`${idPrefix}-head-phone`}
        name="headPhone"
        label="Số điện thoại Trưởng họ *"
        icon={<Phone />}
        className={inputClassName}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        pattern="0\d{3}\.\d{3}\.\d{3}"
        title="Số điện thoại gồm 10 chữ số, bắt đầu bằng 0."
        maxLength={12}
        placeholder="0963.966.405"
        value={value.headPhone}
        onChange={(event) => set('headPhone', formatPhone(event.target.value))}
        disabled={disabled}
        required
      />
      <AmbassadorCodeField
        id={`${idPrefix}-ambassador-code`}
        label="Mã đại sứ"
        className={inputClassName}
        value={value.ambassadorCode}
        onChange={(next) => set('ambassadorCode', next)}
      />
      {showConsent ? (
        <label className="flex items-start gap-2 text-sm leading-6 text-stone-700">
          <input
            type="checkbox"
            className="mt-1 size-4 accent-brand-700"
            checked={value.agreed}
            onChange={(event) => set('agreed', event.target.checked)}
            disabled={disabled}
            required
          />
          <span>
            Tôi đồng ý với{' '}
            <a href={SITE_POLICY_LINKS.terms} target="_blank" rel="noopener" className={linkClass}>
              quy định sử dụng
            </a>{' '}
            và{' '}
            <a
              href={SITE_POLICY_LINKS.privacy}
              target="_blank"
              rel="noopener"
              className={linkClass}
            >
              chính sách bảo mật
            </a>
            .
          </span>
        </label>
      ) : null}
    </>
  );
}

/** The family was opened: who leads it, and the shared member login shown this once. */
export function FamilySignupCreated({
  created,
  onEnter,
}: {
  created: GoogleSignupResult;
  onEnter: () => void;
}) {
  return (
    <div className="grid gap-4">
      <p className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden="true" />
        <span>
          Đã tạo gia phả <strong>{created.profile.family?.name}</strong>. Bạn là Trưởng họ và đăng
          nhập bằng tài khoản Google này.
        </span>
      </p>
      <div className="grid gap-1 rounded-xl border border-gold-500/30 bg-white/70 px-4 py-3 text-sm">
        <p className="font-medium text-brand-950">Tài khoản chung cho Thành viên</p>
        <p className="text-xs leading-5 text-stone-500">
          Gửi cho người trong họ để họ đăng nhập xem gia phả. Hãy lưu lại, mật khẩu chỉ hiện một
          lần.
        </p>
        <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
          <dt className="text-stone-500">Tên đăng nhập</dt>
          <dd className="break-all font-semibold text-stone-900">{created.member.username}</dd>
          <dt className="text-stone-500">Mật khẩu</dt>
          <dd className="break-all font-semibold text-stone-900">{created.member.password}</dd>
        </dl>
      </div>
      <Button type="button" size="lg" onClick={onEnter}>
        Vào gia phả
        <ArrowRight className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
