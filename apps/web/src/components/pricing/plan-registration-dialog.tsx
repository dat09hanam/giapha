'use client';

import { ArrowRight, Check, CheckCircle2, Mail, Phone, UserRound } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';

import { AmbassadorCodeField } from '@/components/ambassador/ambassador-code-field';
import { Field } from '@/components/auth/form-fields';
import { InlineLoader } from '@/components/ui/heritage-loader';
import { ScrollDialog } from '@/components/ui/scroll-dialog';
import { getApiErrorMessage } from '@/lib/api-error';
import { submitServiceRegistration } from '@/lib/pricing-api';
import { formatPlanPrice } from '@/lib/pricing-plans';
import { formatPhone, phoneDigits } from '@/lib/phone';
import { SITE_POLICY_LINKS } from '@/lib/site-contact';
import type { PricingPlan, ServiceRegistrationCreated } from '@/types/pricing';

import { EMPTY_FAMILY_SIGNUP } from '@/components/auth/family-signup-fields';

import { FreeSignupSteps, type FreeSignupStage } from './free-signup-steps';
import styles from './pricing.module.css';
import { SignupPaymentStep } from './signup-payment-step';

function PolicyLink({ href, children }: { href: string; children: ReactNode }) {
  if (href === '#' || href === '') return <span className={styles.policy}>{children}</span>;
  return (
    <a className={styles.policy} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

/** The dialog's two steps, e.g. "1 Thông tin đăng ký → 2 Thanh toán"; `current` is 0 or 1. */
function Steps({ labels, current }: { labels: readonly [string, string]; current: 0 | 1 }) {
  const steps = labels.map((label, index) => ({
    label,
    state: index < current ? 'done' : index === current ? 'current' : 'next',
  }));
  return (
    <ol className={styles.steps} aria-label="Các bước đăng ký">
      {steps.map((step, index) => (
        <li
          key={step.label}
          className={styles.step}
          data-state={step.state}
          aria-current={step.state === 'current' ? 'step' : undefined}
        >
          <span className={styles.stepNumber} aria-hidden="true">
            {step.state === 'done' ? <Check size={14} strokeWidth={2.6} /> : index + 1}
          </span>
          <span className="truncate">{step.label}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The public sign-up form, opened by choosing any plan. Step 1 sends the visitor's details (the
 * admin is told at once); for a paid plan with online payment on, step 2 shows the VietQR transfer
 * and follows it until SePay reports the money. Otherwise, or when the visitor pays later, the admin
 * follows up by phone. The self-service plan instead takes the family's details, then signs up
 * with Google and opens the family at once (see `FreeSignupSteps`).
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
  const [freeStage, setFreeStage] = useState<FreeSignupStage>('details');
  const [freeDetails, setFreeDetails] = useState(EMPTY_FAMILY_SIGNUP);
  const [freeBusy, setFreeBusy] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [ambassadorCode, setAmbassadorCode] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<ServiceRegistrationCreated | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setSending(true);
    try {
      setCreated(
        await submitServiceRegistration({
          planId: plan.id,
          fullName,
          email: email.trim() || undefined,
          phone: phoneDigits(phone),
          ambassadorCode: ambassadorCode || undefined,
          agreed,
        }),
      );
    } catch (caught: unknown) {
      setError(getApiErrorMessage(caught, 'gửi đăng ký'));
    } finally {
      setSending(false);
    }
  }

  const price =
    formatPlanPrice(plan.price) +
    (plan.price > 0 && plan.billingPeriod ? `/${plan.billingPeriod}` : '');
  const payment = created?.payment ?? null;
  // The steps are shown while a payment step may follow: a paid plan, before the answer says
  // otherwise (online payment off), and during the payment itself.
  const showSteps = plan.price > 0 && (created === null || payment !== null);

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
      busy={sending || freeBusy}
      size={payment ? 'lg' : 'md'}
    >
      {selfService ? (
        freeStage === 'done' ? null : (
          <Steps
            labels={['Thông tin dòng họ', 'Đăng ký bằng Google']}
            current={freeStage === 'google' ? 1 : 0}
          />
        )
      ) : showSteps ? (
        <Steps labels={['Thông tin đăng ký', 'Thanh toán']} current={payment ? 1 : 0} />
      ) : null}
      <div className={styles.formCard}>
        {selfService ? (
          <FreeSignupSteps
            stage={freeStage}
            onStage={setFreeStage}
            details={freeDetails}
            onDetails={setFreeDetails}
            onBusy={setFreeBusy}
          />
        ) : created && payment ? (
          <SignupPaymentStep
            registrationId={created.id}
            initial={payment}
            name={fullName.trim() || 'bạn'}
            phone={phone}
            onClose={onClose}
          />
        ) : created ? (
          <div className={styles.thanks} role="status">
            <CheckCircle2 size={44} strokeWidth={1.6} aria-hidden="true" />
            <h3>Đã gửi đăng ký</h3>
            <p>
              Cảm ơn {fullName.trim() || 'bạn'}. Chúng tôi sẽ liên hệ qua số điện thoại hoặc email
              bạn để lại trong thời gian sớm nhất.
            </p>
            <button type="button" className={styles.submit} onClick={onClose}>
              Đóng
            </button>
          </div>
        ) : (
          <form className={styles.scrollForm} onSubmit={(event) => void submit(event)}>
            <h3 className={styles.formHeading}>
              <span className={styles.cloud} aria-hidden="true" />
              Nhập thông tin đăng ký - Chúng tôi sẽ chủ động liên hệ với bạn
            </h3>
            <Field
              id="signup-name"
              label="Họ và tên *"
              icon={<UserRound />}
              className={styles.input}
              value={fullName}
              autoComplete="name"
              minLength={2}
              maxLength={100}
              required
              placeholder="Nhập họ và tên của bạn"
              onChange={(event) => setFullName(event.currentTarget.value)}
            />
            <Field
              id="signup-email"
              label="Email"
              icon={<Mail />}
              className={styles.input}
              type="email"
              value={email}
              autoComplete="email"
              maxLength={191}
              placeholder="Nhập địa chỉ email của bạn (không bắt buộc)"
              onChange={(event) => setEmail(event.currentTarget.value)}
            />
            <Field
              id="signup-phone"
              label="Số điện thoại *"
              icon={<Phone />}
              className={styles.input}
              type="tel"
              inputMode="numeric"
              value={phone}
              autoComplete="tel"
              pattern="0\d{3}\.\d{3}\.\d{3}"
              title="Số điện thoại gồm 10 chữ số, bắt đầu bằng 0."
              maxLength={12}
              required
              placeholder="Nhập số điện thoại của bạn"
              onChange={(event) => setPhone(formatPhone(event.currentTarget.value))}
            />
            <AmbassadorCodeField
              id="signup-ambassador-code"
              className={styles.input}
              value={ambassadorCode}
              onChange={setAmbassadorCode}
            />
            <div className="grid gap-1.5" data-field="">
              <label className={styles.consent}>
                <input
                  type="checkbox"
                  checked={agreed}
                  required
                  onChange={(event) => setAgreed(event.currentTarget.checked)}
                />
                <span>
                  Tôi đồng ý với{' '}
                  <PolicyLink href={SITE_POLICY_LINKS.privacy}>Chính sách bảo mật</PolicyLink> và{' '}
                  <PolicyLink href={SITE_POLICY_LINKS.terms}>Quy định sử dụng dịch vụ</PolicyLink>
                </span>
              </label>
              <span className={styles.consentError} data-field-error="" aria-live="polite" />
            </div>
            {error ? (
              <p className={styles.formError} role="alert">
                {error}
              </p>
            ) : null}
            <button type="submit" className={styles.submit} disabled={sending}>
              {sending ? <InlineLoader className="size-4" /> : null}
              {/* A paid plan goes on to the payment step; a free one is simply sent. */}
              {showSteps ? 'Tiếp theo' : 'Gửi thông tin'}
              {sending ? null : <ArrowRight size={18} aria-hidden="true" />}
            </button>
          </form>
        )}
      </div>
    </ScrollDialog>
  );
}
