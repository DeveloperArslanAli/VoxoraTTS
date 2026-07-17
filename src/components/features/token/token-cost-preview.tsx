/**
 * Token Cost Preview Component
 *
 * Reusable component that shows the estimated token cost for a given
 * character count. Displays insufficient balance warnings when the
 * estimated cost exceeds the user's available tokens.
 *
 *
 * @see docs/sprints/phase-2-core-tts/S2.03-token-ui-balance.md — 3.5
 *
 * Sprint: S2.03 — Token UI & Balance
 */

'use client';

import { useMemo } from 'react';
import { Coins, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { calculateTokenCost } from '@/lib/services/token-service';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TokenCostPreviewProps {
  /** Raw text input to estimate cost for */
  text: string;
  /** User's current available token balance */
  availableBalance?: number;
  /** Additional class names */
  className?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n);

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Shows estimated token cost for a given text input with visual feedback.
 *
 * States:
 * - Empty text → hidden (nothing to show)
 * - Valid text → "~X tokens" with green/neutral styling
 * - Text exceeds limit → validation error message
 * - Cost > balance → "Insufficient balance" in red
 */
export function TokenCostPreview({ text, availableBalance, className }: TokenCostPreviewProps) {
  const baseEstimate = useMemo(() => calculateTokenCost(text), [text]);

  // Don't render anything for empty input
  if (!text.trim()) return null;

  const effectiveTokens = baseEstimate.tokens;
  const hasBalance = availableBalance !== undefined;
  const insufficient = hasBalance && effectiveTokens > availableBalance;

  return (
    <div
      className={cn(
        'text-body-sm flex items-center gap-2',
        insufficient ? 'text-error' : 'text-foreground-muted',
        className,
      )}
      aria-live="polite"
    >
      {insufficient ? (
        <AlertTriangle className="h-4 w-4 shrink-0" />
      ) : (
        <Coins className="h-4 w-4 shrink-0" />
      )}

      <span>
        {baseEstimate.validationError ? (
          <span className="text-error">{baseEstimate.validationError}</span>
        ) : insufficient ? (
          <>
            <span className="font-semibold">Insufficient balance</span>
            {' — '}
            needs ~{fmt(effectiveTokens)} tokens, {fmt(availableBalance!)} available
          </>
        ) : (
          <>
            ~{fmt(baseEstimate.tokens)} tokens
            <span className="text-foreground-muted/60 ml-1">
              ({fmt(baseEstimate.characterCount)} chars)
            </span>
          </>
        )}
      </span>
    </div>
  );
}
