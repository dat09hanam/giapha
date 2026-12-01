'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { Presence } from '@/components/ui/presence';

import { PlanRegistrationDialog } from './plan-registration-dialog';

/**
 * A "Tạo gia phả" button: opens the sign-up dialog at its plan-choice step, then the same steps
 * as a plan chosen on the price table. Without JavaScript the link leads to the price table.
 */
export function CreateFamilyLink({
  href = '/#bang-gia',
  className,
  onOpen,
  children,
}: {
  href?: string;
  className?: string;
  onOpen?: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <>
      <a
        href={href}
        className={className}
        aria-haspopup="dialog"
        onClick={(event) => {
          event.preventDefault();
          onOpen?.();
          setOpen(true);
        }}
      >
        {children}
      </a>
      {mounted
        ? createPortal(
            <Presence>
              {open ? <PlanRegistrationDialog onClose={() => setOpen(false)} /> : null}
            </Presence>,
            document.body,
          )
        : null}
    </>
  );
}
