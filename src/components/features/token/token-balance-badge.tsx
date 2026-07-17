/**
 * Token Balance Badge (Enhanced)
 *
 * Clickable token balance indicator for the top bar. Navigates
 * to the /tokens usage page. Color-coded by remaining balance percentage.
 *
 * @see docs/sprints/phase-2-core-tts/S2.03-token-ui-balance.md — 3.1
 * @see docs/09-UI-UX-SPECIFICATION.md — Section 5.5
 *
 * Sprint: S2.03 — Token UI & Balance
 */

'use client';

import { useRouter } from 'next/navigation';
import { Coins } from 'lucide-react';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TokenBalanceBadgeProps {
  /** Current token balance */
  balance: number;
  /** Total token allocation for the current period */
  limit?: number;
  /** Additional class names */
  className?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type ColorTier = 'green' | 'yellow' | 'red';

function getColorTier(balance: number, limit?: number): ColorTier {
  if (!limit || limit <= 0) return balance > 0 ? 'green' : 'red';
  const pct = (balance / limit) * 100;
  if (pct > 50) return 'green';
  if (pct > 10) return 'yellow';
  return 'red';
}

const tierStyles: Record<ColorTier, string> = {
  green: 'bg-success/10 text-success hover:bg-success/20',
  yellow: 'bg-warning/10 text-warning hover:bg-warning/20',
  red: 'bg-error/10 text-error hover:bg-error/20',
};

function formatBalance(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Clickable token balance badge. Displays current balance with a coin icon
 * and navigates to the /tokens usage page on click.
 *
 * Color thresholds:
 * - Green: >50% remaining
 * - Yellow: 10–50% remaining
 * - Red: <10% remaining
 */
export function TokenBalanceBadge({ balance, limit, className }: TokenBalanceBadgeProps) {
  const router = useRouter();
  const tier = getColorTier(balance, limit);

  return (
    <button
      type="button"
      onClick={() => router.push('/tokens')}
      className={cn(
        'rounded-pill text-body-sm inline-flex items-center gap-1.5 px-3 py-1 font-semibold transition-colors',
        tierStyles[tier],
        className,
      )}
      aria-label={`Token balance: ${formatBalance(balance)} tokens. Click to view usage details.`}
    >
      <Coins className="h-4 w-4" />
      <span>{formatBalance(balance)}</span>
    </button>
  );
}
