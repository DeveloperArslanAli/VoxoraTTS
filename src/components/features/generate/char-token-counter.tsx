/**
 * Character / Token Counter Component
 *
 * Displays live character count and estimated token cost as the user types.
 * Color-coded by usage percentage: green (<50%), yellow (50–90%), red (>90%).
 * Debounced at 100ms to avoid excessive recalculation on fast typing.
 *
 * Sprint: S2.09 — TTS Generation UI
 * @see docs/sprints/phase-2-core-tts/S2.09-tts-generation-ui.md §3.2
 */

'use client';

import { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { TOKEN_MAX_TEXT_LENGTH } from '@/config/constants';
import { calculateTokenCost } from '@/lib/services/token-service';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CharTokenCounterProps {
  /** Current text value */
  text: string;
  /** Maximum allowed characters (defaults to TOKEN_MAX_TEXT_LENGTH) */
  maxChars?: number;
  /** Additional class names */
  className?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DEBOUNCE_MS = 100;

function getColorClass(percentage: number): string {
  if (percentage > 90) return 'text-error';
  if (percentage >= 50) return 'text-warning';
  return 'text-success';
}

const fmt = new Intl.NumberFormat('en-US');

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Live character count + token estimate display.
 *
 * @example
 *   <CharTokenCounter text={inputText} />
 */
export function CharTokenCounter({
  text,
  maxChars = TOKEN_MAX_TEXT_LENGTH,
  className,
}: CharTokenCounterProps) {
  const [debouncedText, setDebouncedText] = useState(text);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedText(text), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const charCount = debouncedText.length;
  const percentage = maxChars > 0 ? (charCount / maxChars) * 100 : 0;
  const estimate = useMemo(() => calculateTokenCost(debouncedText), [debouncedText]);

  return (
    <div
      className={cn('text-caption flex items-center justify-between', className)}
      aria-live="polite"
    >
      {/* Character counter */}
      <span className={getColorClass(percentage)}>
        {fmt.format(charCount)} / {fmt.format(maxChars)}
      </span>

      {/* Token estimate */}
      {charCount > 0 && (
        <span className="text-foreground-muted">~{fmt.format(estimate.tokens)} tokens</span>
      )}
    </div>
  );
}
