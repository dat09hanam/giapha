'use client';

import { ArrowRight, Check, CheckCircle2 } from 'lucide-react';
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
import { getApiErrorMessage } from '@/lib/api-error';
import {
  checkGoogleAccount,
  profileDestination,
  signUpWithGoogle,
  type GoogleSignupResult,
} from '@/lib/auth-api';
import { editServiceRegistration, submitServiceRegistration } from '@/lib/pricing-api';
import { formatPlanPrice } from '@/lib/pricing-plans';
import { phoneDigits } from '@/lib/phone';
import type { PricingPlan, ServiceRegistrationCreated } from '@/types/pricing';

import { PlanPicker, useActivePricingPlans } from './plan-picker';
import styles from './pricing.module.css';
import { SignupPaymentStep } from './signup-payment-step';

type Stage = 'plan' | 'details' | 'finish';

/** The dialog's steps, e.g. "1 Thông tin đăng ký → 2 Thanh toán". */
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
 * The public sign-up form, the same two steps for every plan:
 * 1. the family's details, with the Google account to become clan head;
 * 2. payment: the VietQR transfer for a paid plan with online payment on, otherwise a thank-you
 *    while the admin follows up.
 * A free plan needs Google and opens the family at once; a paid plan's Google is optional and its
 * family is opened once the money arrives (see `SignupPaymentStep`).
 * Opened without a `plan` (the "Tạo gia phả" buttons), a first step lists the plans on sale.
 */
export function PlanRegistrationDialog({
  plan: presetPlan,
  onClose,
}: {
  /** Chosen on the price table; omitted, the visitor picks one in the dialog first. */
  plan?: PricingPlan;
  onClose: () => void;
}) {
  const router = useRouter();
  const picksPlan = !presetPlan;
  const plans = useActivePricingPlans(picksPlan);
  const [plan, setPlan] = useState<PricingPlan | null>(presetPlan ?? null);
  const free = plan?.price === 0;
  const [stage, setStage] = useState<Stage>(picksPlan ? 'plan' : 'details');
  const [details, setDetails] = useState(EMPTY_FAMILY_SIGNUP);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState<ServiceRegistrationCreated | null>(null);
  const [opened, setOpened] = useState<GoogleSignupResult | null>(null);
  // Linked on the details step (required for a free plan); sent with the sign-up.
  const [google, setGoogle] = useState<{ credential: string; email: string } | null>(null);

  /** Validates step 1 and sends it, through Google when an account was linked. */
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!plan) return;
    if (!details.deathAnniversary) {
      setError('Hãy chọn ngày giỗ họ.');
      return;
    }
    if (free && !google) {
      setError('Gói miễn phí cần liên kết tài khoản Google của Trưởng họ.');
      return;
    }
    void run(() => (google ? withGoogle(plan, google.credential) : register(plan)));
  }

  /** Sends the sign-up, with the Google account when one was linked, and moves to payment. */
  async function register(chosen: PricingPlan, credential?: string): Promise<void> {
    const input = {
      planId: chosen.id,
      familyName: details.name.trim(),
      deathAnniversary: details.deathAnniversary,
      ancestryOrigin: details.ancestryOrigin.trim() || undefined,
      phone: phoneDigits(details.headPhone),
      ambassadorCode: details.ambassadorCode || undefined,
      googleCredential: credential,
      // Only paid plans come here; their terms are ticked on the payment step.
    };
    // Coming back from the payment step corrects the same sign-up instead of sending another.
    setRegistered(
      registered
        ? await editServiceRegistration(registered.id, input)
        : await submitServiceRegistration(input),
    );
    setStage('finish');
  }

  async function run(task: () => Promise<void>, action = 'gửi đăng ký'): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (caught: unknown) {
      setError(getApiErrorMessage(caught, action));
    } finally {
      setBusy(false);
    }
  }

  /**
   * Links the Google account only when no account in the system uses it yet; one that does is
   * refused right here, before anything is sent or opened.
   */
  async function linkGoogle(credential: string): Promise<void> {
    const account = await checkGoogleAccount(credential);
    if (!account.available) {
      setError(
        `Tài khoản Google ${account.email} đã có trong hệ thống. Hãy chọn tài khoản Google khác.`,
      );
      return;
    }
    setGoogle({ credential, email: account.email });
  }

  async function withGoogle(chosen: PricingPlan, credential: string): Promise<void> {
    if (chosen.price > 0) return register(chosen, credential);
    // A free plan opens at once with the Google account checked when it was linked.
    setOpened(
      await signUpWithGoogle({ ...toGoogleSignupInput(credential, details), planId: chosen.id }),
    );
    setStage('finish');
  }

  const price = plan
    ? formatPlanPrice(plan.price) +
      (plan.price > 0 && plan.billingPeriod ? `/${plan.billingPeriod}` : '')
    : '';
  const payment = registered?.payment ?? null;
  const stepLabels = [
    ...(picksPlan ? ['Chọn gói'] : []),
    'Thông tin đăng ký',
    free ? 'Hoàn tất' : 'Thanh toán',
  ];
  const stepIndex = (picksPlan ? 1 : 0) + (stage === 'plan' ? -1 : stage === 'details' ? 0 : 1);
  const familyName = details.name.trim();

  return (
    <ScrollDialog
      title={
        <>
          Đăng ký dịch vụ <em>gia phả</em>
        </>
      }
      subtitle={
        plan && stage !== 'plan' ? (
          <>
            Gói <strong>{plan.name}</strong> · {price}
          </>
        ) : (
          'Chọn gói phù hợp với dòng họ để bắt đầu'
        )
      }
      onClose={onClose}
      busy={busy}
      size={payment ? 'lg' : 'md'}
    >
      <Steps labels={stepLabels} current={stepIndex} />
      <div className={styles.formCard}>
        {stage === 'plan' || !plan ? (
          <PlanPicker
            list={plans.list}
            chosenId={plan?.id ?? null}
            onRetry={plans.reload}
            onPick={(picked) => {
              setPlan(picked);
              setError(null);
              setStage('details');
            }}
          />
        ) : stage === 'details' ? (
          <form className={styles.scrollForm} onSubmit={submit}>
            <h3 className={styles.formHeading}>
              <span className={styles.cloud} aria-hidden="true" />
              Nhập thông tin dòng họ
            </h3>
            <FamilySignupFields
              value={details}
              onChange={setDetails}
              idPrefix="plan-signup"
              showConsent={plan.price === 0}
              inputClassName={styles.input}
              disabled={busy}
            />
            <div className="grid gap-2 rounded-xl border border-gold-500/30 bg-gold-50/60 px-4 py-3">
              <p className="text-sm font-semibold text-brand-950">
                Liên kết Google cho Trưởng họ{free ? ' *' : ''}
              </p>
              {google ? (
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-emerald-800">
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-all font-semibold">{google.email}</span>
                  <button
                    type="button"
                    className="text-xs font-semibold text-stone-500 underline underline-offset-2"
                    disabled={busy}
                    onClick={() => setGoogle(null)}
                  >
                    Bỏ liên kết
                  </button>
                </p>
              ) : (
                <>
                  <p className="text-xs leading-5 text-stone-600">
                    {free
                      ? 'Gói miễn phí đăng ký bằng tài khoản Google: gia phả được mở ngay và Trưởng họ đăng nhập bằng tài khoản này. Mỗi tài khoản Google chỉ dùng cho một gia phả.'
                      : 'Trưởng họ sẽ đăng nhập bằng tài khoản này. Bỏ qua thì chúng tôi cấp tài khoản và mật khẩu khi mở gia phả.'}
                  </p>
                  <div className="flex justify-center">
                    <GoogleSignInButton
                      text="continue_with"
                      disabled={busy}
                      onCredential={(credential) =>
                        void run(() => linkGoogle(credential), 'kiểm tra tài khoản Google')
                      }
                    />
                  </div>
                </>
              )}
            </div>
            {error ? (
              <p className={styles.formError} role="alert">
                {error}
              </p>
            ) : null}
            <button type="submit" className={styles.submit} disabled={busy}>
              {busy ? <InlineLoader className="size-4" /> : null}
              {free ? 'Tạo gia phả' : 'Tiếp tục thanh toán'}
              {busy ? null : <ArrowRight size={18} aria-hidden="true" />}
            </button>
            {picksPlan && !registered ? (
              <button
                type="button"
                className={styles.later}
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setStage('plan');
                }}
              >
                Chọn gói khác
              </button>
            ) : null}
          </form>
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
            onBack={() => {
              setError(null);
              setStage('details');
            }}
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
