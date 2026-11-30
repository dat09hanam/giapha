'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { InlineLoader } from '@/components/ui/heritage-loader';
import { useToast } from '@/components/ui/toast';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  GOOGLE_CLIENT_ID,
  loginWithGoogle,
  profileDestination,
  signUpWithGoogle,
  type GoogleSignupResult,
} from '@/lib/auth-api';
import { takePendingGoogleSignup, type PendingGoogleSignup } from '@/lib/google-signup';

import {
  EMPTY_FAMILY_SIGNUP,
  FamilySignupCreated,
  FamilySignupFields,
  toGoogleSignupInput,
} from './family-signup-fields';
import { GoogleSignInButton } from './google-sign-in-button';

const linkClass = 'font-medium text-brand-800 underline underline-offset-4';

/** Self-service sign-up: a Google account opens a family as its clan head. */
export function GoogleSignupForm() {
  const router = useRouter();
  const showToast = useToast();
  const [google, setGoogle] = useState<PendingGoogleSignup | null>(null);
  const [created, setCreated] = useState<GoogleSignupResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState(EMPTY_FAMILY_SIGNUP);

  // A Google sign-in started on the login page goes straight to the family details.
  useEffect(() => {
    const pending = takePendingGoogleSignup();
    if (pending) setGoogle(pending);
  }, []);

  async function handleGoogle(credential: string): Promise<void> {
    setBusy(true);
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
      setGoogle({ credential, email: result.email, name: result.name });
    } catch (error: unknown) {
      showToast({ kind: 'error', message: getApiErrorMessage(error, 'đăng nhập bằng Google') });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!google) return;
    if (!details.deathAnniversary) {
      showToast({ kind: 'error', message: 'Hãy chọn ngày giỗ họ.' });
      return;
    }
    setBusy(true);
    try {
      setCreated(await signUpWithGoogle(toGoogleSignupInput(google.credential, details)));
    } catch (error: unknown) {
      showToast({ kind: 'error', message: getApiErrorMessage(error, 'đăng ký dòng họ') });
    } finally {
      setBusy(false);
    }
  }

  if (!GOOGLE_CLIENT_ID) {
    return (
      <p className="rounded-xl border border-gold-500/30 bg-gold-50 px-4 py-3 text-sm leading-6 text-stone-700">
        Đăng ký trực tuyến đang tạm đóng. Vui lòng liên hệ quản trị viên để được tạo gia phả.
      </p>
    );
  }

  if (created) {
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

  if (!google) {
    return (
      <div className="grid gap-4">
        <GoogleSignInButton
          text="signup_with"
          disabled={busy}
          onCredential={(credential) => void handleGoogle(credential)}
        />
        <p className="text-center text-sm text-stone-600">
          Đã có tài khoản?{' '}
          <Link href="/login" className={linkClass}>
            Đăng nhập
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form className="grid gap-4" onSubmit={(event) => void handleSubmit(event)}>
      <p className="rounded-xl border border-gold-500/30 bg-white/70 px-4 py-3 text-sm leading-6 text-stone-700">
        Đăng ký bằng <strong className="break-all text-stone-900">{google.email}</strong>.{' '}
        <button type="button" className={linkClass} onClick={() => setGoogle(null)} disabled={busy}>
          Đổi tài khoản
        </button>
      </p>
      <FamilySignupFields value={details} onChange={setDetails} idPrefix="signup" disabled={busy} />
      <Button type="submit" size="lg" className="mt-1" disabled={busy}>
        {busy ? (
          <>
            <InlineLoader className="size-4" />
            Đang tạo gia phả…
          </>
        ) : (
          <>
            Tạo gia phả miễn phí
            <ArrowRight className="size-4" aria-hidden="true" />
          </>
        )}
      </Button>
    </form>
  );
}
