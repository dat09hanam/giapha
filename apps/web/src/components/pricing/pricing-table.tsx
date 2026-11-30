'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { Presence } from '@/components/ui/presence';
import type { PricingPlan } from '@/types/pricing';

import { PlanCarousel } from './plan-carousel';
import { PlanRegistrationDialog } from './plan-registration-dialog';
import { PricingCard } from './pricing-card';

export function PricingTable({ plans }: { plans: readonly PricingPlan[] }) {
  // Every plan opens the two-step dialog: a free plan is opened at once with Google, a paid one
  // once its transfer arrives.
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
                <PlanRegistrationDialog plan={chosen} onClose={() => setChosen(null)} />
              ) : null}
            </Presence>,
            document.body,
          )
        : null}
    </>
  );
}
