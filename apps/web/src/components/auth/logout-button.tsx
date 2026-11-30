'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { getApiErrorMessage } from '@/lib/api-error';
import { logout as requestLogout } from '@/lib/auth-api';

export function LogoutButton({
  compactOnMobile = false,
  iconOnly = false,
}: {
  compactOnMobile?: boolean;
  /** Just the icon, named by its label and tooltip; for tight spots such as the sidebar. */
  iconOnly?: boolean;
}) {
  const router = useRouter();
  const showToast = useToast();
  const [submitting, setSubmitting] = useState(false);

  async function logout(): Promise<void> {
    setSubmitting(true);

    try {
      await requestLogout();
      router.replace('/login');
      router.refresh();
    } catch (logoutError: unknown) {
      showToast({
        kind: 'error',
        message: getApiErrorMessage(logoutError, 'đăng xuất'),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size={iconOnly ? 'icon' : undefined}
      onClick={logout}
      disabled={submitting}
      aria-label={submitting ? 'Đang đăng xuất' : 'Đăng xuất'}
      title={iconOnly ? 'Đăng xuất' : undefined}
    >
      <LogOut className="size-4" aria-hidden="true" />
      {iconOnly ? null : (
        <span className={compactOnMobile ? 'hidden min-[420px]:inline' : undefined}>
          {submitting ? 'Đang đăng xuất…' : 'Đăng xuất'}
        </span>
      )}
    </Button>
  );
}
