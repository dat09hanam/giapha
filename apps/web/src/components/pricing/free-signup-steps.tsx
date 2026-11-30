'use client';

import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import {
  FamilySignupCreated,
  FamilySignupFields,
  toGoogleSignupInput,
  type FamilySignupDetails,
} from '@/components/auth/family-signup-fields';
import { GoogleSignInButton } from '@/components/auth/google-sign-in-button';
import { InlineLoader } from '@/components/ui/heritage-loader';
import { useToast } from '@/components/ui/toast';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  loginWithGoogle,
  profileDestination,
  signUpWithGoogle,
  type GoogleSignupResult,
} from '@/lib/auth-api';

import styles from './pricing.module.css';

export type FreeSignupStage = 'details' | 'google' | 'done';

/**
 * The self-service plan in the pricing dialog: step 1 takes the family's details, step 2 signs up
 * with Google. Whether that Google account already has a family is checked only then: if it does,
 * the visitor is simply signed in to it; otherwise the family is opened with the details of step 1
 * and the visitor becomes its clan head.
 */
export function FreeSignupSteps({
  stage,
  onStage,
  details,
  onDetails,
  onBusy,
}: {
  stage: FreeSignupStage;
  onStage: (stage: FreeSignupStage) => void;
  details: FamilySignupDetails;
  onDetails: (details: FamilySignupDetails) => void;
  /** While true the dialog cannot be closed. */
  onBusy: (busy: boolean) => void;
}) {
  const router = useRouter();
  const showToast = useToast();
  const [busy, setBusyState] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<GoogleSignupResult | null>(null);

  function setBusy(next: boolean): void {
    setBusyState(next);
    onBusy(next);
  }

  function next(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!details.deathAnniversary) {
      setError('Hãy chọn ngày giỗ họ.');
      return;
    }
    setError(null);
    onStage('google');
  }

  async function withGoogle(credential: string): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const result = await loginWithGoogle(credential);
      if (result.status === 'signed-in') {
        showToast({
          kind: 'success',
          message: 'Tài khoản Google này đã có gia phả. Đã đăng nhập.',
        });
        router.replace(profileDestination(result.profile));
        router.refresh();
        return;
      }
      setCreated(await signUpWithGoogle(toGoogleSignupInput(credential, details)));
      onStage('done');
    } catch (caught: unknown) {
      setError(getApiErrorMessage(caught, 'đăng ký dòng họ'));
    } finally {
      setBusy(false);
    }
  }

  if (stage === 'done' && created) {
    return (
      <FamilySignupCreated
        created={created}
        onEnter={() => {
          router.replace(profileDestination(created.profile));
          router.refresh();
        }}
      />
    );
  }

  if (stage === 'google') {
    return (
      <div className="grid gap-3.5">
        <h3 className={styles.formHeading}>
          <span className={styles.cloud} aria-hidden="true" />
          Đăng ký bằng Google
        </h3>
        <p className="rounded-xl border border-gold-500/30 bg-gold-50/70 px-4 py-3 text-sm leading-6 text-stone-700">
          Tài khoản Google bạn chọn sẽ là tài khoản <strong>Trưởng họ</strong> của gia phả{' '}
          <strong className="text-brand-900">{details.name.trim()}</strong>. Nếu tài khoản này đã có
          gia phả, bạn sẽ được đăng nhập vào gia phả đó.
        </p>
        <div className="grid justify-items-center gap-2 py-1">
          <GoogleSignInButton
            text="signup_with"
            disabled={busy}
            onCredential={(credential) => void withGoogle(credential)}
          />
          {busy ? (
            <p className="flex items-center gap-2 text-sm text-stone-500" role="status">
              <InlineLoader className="size-4" />
              Đang tạo gia phả…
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
          className={styles.later}
          disabled={busy}
          onClick={() => {
            setError(null);
            onStage('details');
          }}
        >
          <ArrowLeft size={14} className="mr-1 inline" aria-hidden="true" />
          Sửa thông tin dòng họ
        </button>
      </div>
    );
  }

  return (
    <form className={styles.scrollForm} onSubmit={next}>
      <h3 className={styles.formHeading}>
        <span className={styles.cloud} aria-hidden="true" />
        Nhập thông tin dòng họ
      </h3>
      <FamilySignupFields
        value={details}
        onChange={onDetails}
        idPrefix="free-signup"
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
  );
}
