'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { Presence } from '@/components/ui/presence';
import { GOOGLE_CLIENT_ID } from '@/lib/auth-api';
import type { PricingPlan } from '@/types/pricing';

import { PlanCarousel } from './plan-carousel';
import { PlanRegistrationDialog } from './plan-registration-dialog';
import { PricingCard } from './pricing-card';

export function PricingTable({ plans }: { plans: readonly PricingPlan[] }) {
  // Every plan opens the two-step dialog. The plan the admin marked for Google sign-up is opened by
  // the visitor themselves (family details, then Google); the others send a registration request,
  // paid online when possible, that the admin follows up.
  const selfServicePlanId = GOOGLE_CLIENT_ID
    ? plans.find((plan) => plan.googleSignup)?.id
    : undefined;
  const [chosen, setChosen] = useState<PricingPlan | null>(null);
  const [inBrowser, setInBrowser] = useState(false);
  useEffect(() => setInBrowser(true), []);

  return (
    <>
      <PlanCarousel names={plans.map((plan) => plan.name)}>
        {plans.map((plan) => (
          <PricingCard key={plan.id} plan={plan} onChoose={() => setChosen(plan)} />
        ))}
      </PlanCarousel>
      {inBrowser
        ? createPortal(
            <Presence>
              {chosen ? (
                <PlanRegistrationDialog
                  plan={chosen}
                  selfService={chosen.id === selfServicePlanId}
                  onClose={() => setChosen(null)}
                />
              ) : null}
            </Presence>,
            document.body,
          )
        : null}
    </>
  );
}
