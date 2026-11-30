'use client';

import { ArrowLeft, ArrowRight, Check, CheckCircle2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import {
  EMPTY_FAMILY_SIGNUP,
  FamilySignupCreated,
  FamilySignupFields,
  toGoogleSignupInput,
} from '@/components/auth/family-signup-fields';
import { GoogleSignInButton } from '@/components/auth/google-sign-in-button';
import { InlineLoader } from '@/components/ui/heritage-loader';
import { ScrollDialog } from '@/components/ui/scroll-dialog';
import { useToast } from '@/components/ui/toast';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  loginWithGoogle,
  profileDestination,
  signUpWithGoogle,
  type GoogleSignupResult,
} from '@/lib/auth-api';
import { submitServiceRegistration } from '@/lib/pricing-api';
import { formatPlanPrice } from '@/lib/pricing-plans';
import { phoneDigits } from '@/lib/phone';
import type { PricingPlan, ServiceRegistrationCreated } from '@/types/pricing';

import styles from './pricing.module.css';
import { SignupPaymentStep } from './signup-payment-step';

type Stage = 'details' | 'google' | 'finish';

/** The dialog's steps, e.g. "1 Thông tin dòng họ → 2 Tài khoản Google → 3 Thanh toán". */
function Steps({ labels, current }: { labels: readonly string[]; current: number }) {
  return (
    <ol className={styles.steps} aria-label="Các bước đăng ký">
      {labels.map((label, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'next';
        return (
          <li
            key={label}
            className={styles.step}
            data-state={state}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span className={styles.stepNumber} aria-hidden="true">
              {state === 'done' ? <Check size={14} strokeWidth={2.6} /> : index + 1}
            </span>
            <span className="truncate">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The public sign-up form, the same three steps for every plan:
 * 1. the family's details;
 * 2. the Google account to become clan head, which may be skipped;
 * 3. payment: the VietQR transfer for a paid plan with online payment on, otherwise a thank-you
 *    while the admin follows up.
 * On the plan the admin marked for Google self-service, linking Google opens the family at once.
 */
export function PlanRegistrationDialog({
  plan,
  selfService = false,
  onClose,
}: {
  plan: PricingPlan;
  /** The plan the admin marked for Google self-service sign-up. */
  selfService?: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const showToast = useToast();
  const [stage, setStage] = useState<Stage>('details');
  const [details, setDetails] = useState(EMPTY_FAMILY_SIGNUP);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState<ServiceRegistrationCreated | null>(null);
  const [opened, setOpened] = useState<GoogleSignupResult | null>(null);

  function next(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!details.deathAnniversary) {
      setError('Hãy chọn ngày giỗ họ.');
      return;
    }
    setError(null);
    setStage('google');
  }

  /** Sends the sign-up, with the Google account when one was linked, and moves to payment. */
  async function register(credential?: string): Promise<void> {
    setRegistered(
      await submitServiceRegistration({
        planId: plan.id,
        familyName: details.name.trim(),
        deathAnniversary: details.deathAnniversary,
        ancestryOrigin: details.ancestryOrigin.trim() || undefined,
        phone: phoneDigits(details.headPhone),
        ambassadorCode: details.ambassadorCode || undefined,
        googleCredential: credential,
        agreed: details.agreed,
      }),
    );
    setStage('finish');
  }

  async function run(task: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (caught: unknown) {
      setError(getApiErrorMessage(caught, 'gửi đăng ký'));
    } finally {
      setBusy(false);
    }
  }

  async function withGoogle(credential: string): Promise<void> {
    if (!selfService) return register(credential);
    // Self-service: an account that already has a family is simply signed in to it.
    const result = await loginWithGoogle(credential);
    if (result.status === 'signed-in') {
      showToast({ kind: 'success', message: 'Tài khoản Google này đã có gia phả. Đã đăng nhập.' });
      router.replace(profileDestination(result.profile));
      router.refresh();
      return;
    }
    setOpened(await signUpWithGoogle(toGoogleSignupInput(credential, details)));
    setStage('finish');
  }

  const price =
    formatPlanPrice(plan.price) +
    (plan.price > 0 && plan.billingPeriod ? `/${plan.billingPeriod}` : '');
  const payment = registered?.payment ?? null;
  const stepIndex = stage === 'details' ? 0 : stage === 'google' ? 1 : 2;
  const familyName = details.name.trim();

  return (
    <ScrollDialog
      title={
        <>
          Đăng ký dịch vụ <em>gia phả</em>
        </>
      }
      subtitle={
        <>
          Gói <strong>{plan.name}</strong> · {price}
        </>
      }
      onClose={onClose}
      busy={busy}
      size={payment ? 'lg' : 'md'}
    >
      <Steps
        labels={[
          'Thông tin dòng họ',
          'Tài khoản Google',
          plan.price > 0 ? 'Thanh toán' : 'Hoàn tất',
        ]}
        current={stepIndex}
      />
      <div className={styles.formCard}>
        {stage === 'details' ? (
          <form className={styles.scrollForm} onSubmit={next}>
            <h3 className={styles.formHeading}>
              <span className={styles.cloud} aria-hidden="true" />
              Nhập thông tin dòng họ
            </h3>
            <FamilySignupFields
              value={details}
              onChange={setDetails}
              idPrefix="plan-signup"
              inputClassName={styles.input}
            />
            {error ? (
              <p className={styles.formError} role="alert">
                {error}
              </p>
            ) : null}
            <button type="submit" className={styles.submit}>
              Tiếp theo
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </form>
        ) : stage === 'google' ? (
          <div className="grid gap-3.5">
            <h3 className={styles.formHeading}>
              <span className={styles.cloud} aria-hidden="true" />
              Liên kết tài khoản Google
            </h3>
            <p className="rounded-xl border border-gold-500/30 bg-gold-50/70 px-4 py-3 text-sm leading-6 text-stone-700">
              Tài khoản Google bạn chọn sẽ là tài khoản <strong>Trưởng họ</strong> của gia phả{' '}
              <strong className="text-brand-900">{familyName}</strong>, dùng để đăng nhập sau này.
              {selfService
                ? ' Nếu tài khoản này đã có gia phả, bạn sẽ được đăng nhập vào gia phả đó.'
                : ' Bạn có thể bỏ qua; chúng tôi sẽ gửi thông tin đăng nhập khi mở gia phả.'}
            </p>
            <div className="grid justify-items-center gap-2 py-1">
              <GoogleSignInButton
                text="continue_with"
                disabled={busy}
                onCredential={(credential) => void run(() => withGoogle(credential))}
              />
              {busy ? (
                <p className="flex items-center gap-2 text-sm text-stone-500" role="status">
                  <InlineLoader className="size-4" />
                  Đang gửi đăng ký…
                </p>
              ) : null}
            </div>
            {error ? (
              <p className={styles.formError} role="alert">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              className={styles.submit}
              disabled={busy}
              onClick={() => void run(() => register())}
            >
              Bỏ qua
              <ArrowRight size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.later}
              disabled={busy}
              onClick={() => {
                setError(null);
                setStage('details');
              }}
            >
              <ArrowLeft size={14} className="mr-1 inline" aria-hidden="true" />
              Sửa thông tin dòng họ
            </button>
          </div>
        ) : opened ? (
          <FamilySignupCreated
            created={opened}
            onEnter={() => {
              router.replace(profileDestination(opened.profile));
              router.refresh();
            }}
          />
        ) : registered && payment ? (
          <SignupPaymentStep
            registrationId={registered.id}
            initial={payment}
            name={familyName || 'bạn'}
            phone={details.headPhone}
            onClose={onClose}
          />
        ) : (
          <div className={styles.thanks} role="status">
            <CheckCircle2 size={44} strokeWidth={1.6} aria-hidden="true" />
            <h3>Đã gửi đăng ký</h3>
            <p>
              Cảm ơn {familyName || 'bạn'}. Chúng tôi sẽ liên hệ qua số điện thoại Trưởng họ trong
              thời gian sớm nhất để mở gia phả.
            </p>
            <button type="button" className={styles.submit} onClick={onClose}>
              Đóng
            </button>
          </div>
        )}
      </div>
    </ScrollDialog>
  );
}
