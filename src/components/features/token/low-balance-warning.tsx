/**
 * Low Balance Warning Component
 *
 * Dismissable toast notification when the user's token balance drops
 * below 10% of their monthly allocation. Shown once per session.
 *
 * @see docs/sprints/phase-2-core-tts/S2.03-token-ui-balance.md — 3.4
 *
 * Sprint: S2.03 — Token UI & Balance
 */

'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

import { useCurrentSubscription } from '@/hooks/use-current-subscription';
import { useToast } from '@/components/ui/toast';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const LOW_BALANCE_THRESHOLD = 0.1; // 10%
const SESSION_FLAG = 'voxora_low_balance_warned';

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Monitors token balance and shows a warning toast when balance < 10%.
 * Only fires once per browser session (uses sessionStorage).
 *
 * Render this inside the dashboard layout — it produces no visible UI
 * itself, only triggers toasts.
 */
export function LowBalanceWarning() {
  const { subscription } = useCurrentSubscription();
  const { toast } = useToast();
  const router = useRouter();
  const hasWarned = useRef(false);

  useEffect(() => {
    // Guard: no subscription or already warned this session
    if (!subscription) return;
    if (hasWarned.current) return;

    // Check sessionStorage (survives SPA navigations, cleared on tab close)
    try {
      if (typeof window !== 'undefined' && sessionStorage.getItem(SESSION_FLAG)) return;
    } catch {
      // sessionStorage unavailable (e.g., incognito in some browsers)
    }

    const { token_balance, monthly_tokens } = subscription;
    if (monthly_tokens <= 0) return;

    const ratio = token_balance / monthly_tokens;

    if (ratio < LOW_BALANCE_THRESHOLD) {
      hasWarned.current = true;

      try {
        sessionStorage.setItem(SESSION_FLAG, '1');
      } catch {
        // Ignore write failures
      }

      toast({
        title: 'Low Token Balance',
        description: `You have ${new Intl.NumberFormat('en-US').format(token_balance)} tokens remaining (${Math.round(ratio * 100)}%). Consider upgrading your plan.`,
        variant: 'error',
        duration: 8000,
      });

      // We don't auto-navigate — the toast itself is enough.
      // The upgrade CTA is accessible from /plans.
      void router.prefetch('/plans');
    }
  }, [subscription, toast, router]);

  // This component renders nothing — it's a side-effect only component
  return null;
}
