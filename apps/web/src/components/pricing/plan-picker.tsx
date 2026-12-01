'use client';

import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useSiteContact } from '@/components/social/site-contact-provider';
import { InlineLoader } from '@/components/ui/heritage-loader';
import { getApiErrorMessage } from '@/lib/api-error';
import { getActivePricingPlans } from '@/lib/pricing-api';
import { formatPlanPrice, pricingPlanIcon } from '@/lib/pricing-plans';
import { phoneHref } from '@/lib/site-contact';
import { cn } from '@/lib/utils';
import type { PricingPlan } from '@/types/pricing';

import styles from './pricing.module.css';

export type PlanList =
  | { status: 'loading' }
  | { status: 'ready'; plans: PricingPlan[] }
  | { status: 'error'; message: string };

/** Loads the plans on sale once `enabled`; `reload` tries again after a failure. */
export function useActivePricingPlans(enabled: boolean): { list: PlanList; reload: () => void } {
  const [list, setList] = useState<PlanList>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    getActivePricingPlans().then(
      (plans) => {
        if (live) setList({ status: 'ready', plans });
      },
      (caught: unknown) => {
        if (live) {
          setList({ status: 'error', message: getApiErrorMessage(caught, 'tải bảng giá dịch vụ') });
        }
      },
    );
    return () => {
      live = false;
    };
  }, [enabled, attempt]);

  return {
    list,
    reload: () => {
      setList({ status: 'loading' });
      setAttempt((count) => count + 1);
    },
  };
}

/** What sets a plan apart in one line: its description, else the first things it includes. */
function planSummary(plan: PricingPlan): string {
  if (plan.description?.trim()) return plan.description.trim();
  return plan.features
    .filter((feature) => feature.style !== 'STRIKETHROUGH')
    .slice(0, 3)
    .map((feature) => feature.text)
    .join(' · ');
}

function PlanOption({
  plan,
  chosen,
  onPick,
}: {
  plan: PricingPlan;
  chosen: boolean;
  onPick: () => void;
}) {
  const Icon = pricingPlanIcon(plan.icon);
  const showOriginalPrice = plan.originalPrice !== null && plan.originalPrice > plan.price;
  const summary = planSummary(plan);
  return (
    <button
      type="button"
      className={cn(styles.planOption, plan.isFeatured && styles.planOptionFeatured)}
      data-tone={plan.tone}
      aria-pressed={chosen}
      onClick={onPick}
    >
      <span className={styles.planOptionEmblem} aria-hidden="true">
        <Icon size={20} strokeWidth={1.7} />
      </span>
      <span className={styles.planOptionBody}>
        <span className={styles.planOptionHead}>
          <span className={styles.planOptionName}>{plan.name}</span>
          {plan.badge ? <span className={styles.planOptionBadge}>{plan.badge}</span> : null}
        </span>
        <span className={styles.planOptionPrice}>
          <span>
            <strong>{formatPlanPrice(plan.price)}</strong>
            {plan.price > 0 && plan.billingPeriod ? `/${plan.billingPeriod}` : null}
          </span>
          {showOriginalPrice ? (
            <s>
              <span className="sr-only">Giá gốc: </span>
              {formatPlanPrice(plan.originalPrice ?? 0)}
            </s>
          ) : null}
        </span>
        {summary ? <span className={styles.planOptionSummary}>{summary}</span> : null}
      </span>
      <ChevronRight className={styles.planOptionArrow} size={18} aria-hidden="true" />
    </button>
  );
}

/**
 * The first step of the sign-up opened from "Tạo gia phả": the plans on sale as one-tap rows.
 * Picking one moves straight on to the family's details.
 */
export function PlanPicker({
  list,
  chosenId,
  onPick,
  onRetry,
}: {
  list: PlanList;
  chosenId: string | null;
  onPick: (plan: PricingPlan) => void;
  onRetry: () => void;
}) {
  const contact = useSiteContact();

  if (list.status === 'loading') {
    return (
      <div className={styles.pickerState} role="status">
        <InlineLoader className="size-5" />
        Đang tải các gói dịch vụ…
      </div>
    );
  }
  if (list.status === 'error') {
    return (
      <div className={styles.pickerState}>
        <p className={styles.formError} role="alert">
          {list.message}
        </p>
        <button type="button" className={styles.submit} onClick={onRetry}>
          Thử lại
        </button>
      </div>
    );
  }
  if (list.plans.length === 0) {
    return (
      <div className={styles.pickerState} role="status">
        <p>
          Hiện chưa có gói dịch vụ nào mở đăng ký. Hãy gọi{' '}
          <a className={styles.policy} href={phoneHref(contact.phone)}>
            {contact.phone}
          </a>{' '}
          để được tư vấn.
        </p>
      </div>
    );
  }
  return (
    <div className={styles.scrollForm}>
      <h3 className={styles.formHeading}>
        <span className={styles.cloud} aria-hidden="true" />
        Chọn gói cho dòng họ
      </h3>
      <ul className={styles.planOptions}>
        {list.plans.map((plan) => (
          <li key={plan.id}>
            <PlanOption plan={plan} chosen={plan.id === chosenId} onPick={() => onPick(plan)} />
          </li>
        ))}
      </ul>
    </div>
  );
}
