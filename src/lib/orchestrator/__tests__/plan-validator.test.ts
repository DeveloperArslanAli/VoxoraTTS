/**
 * Plan Validator Tests
 *
 * Tests for TTS-only plan feature validation.
 *
 * @see src/lib/orchestrator/plan-validator.ts
 *
 * Sprint: S2.06 — TTS Orchestrator Core
 */

import { describe, expect, it } from 'vitest';

import { validatePlanFeatures } from '@/lib/orchestrator/plan-validator';
import type { PlanFeatures } from '@/types/subscription';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Basic plan — TTS enabled */
const basicFeatures: PlanFeatures = {
  tts: true,
};

/** Empty / default features (all undefined) */
const emptyFeatures: PlanFeatures = {};

// ---------------------------------------------------------------------------
// TTS-only mode
// ---------------------------------------------------------------------------

describe('validatePlanFeatures — TTS-only', () => {
  it('passes when features.tts is true', () => {
    const result = validatePlanFeatures('standard', basicFeatures);
    expect(result.valid).toBe(true);
    expect(result.reason).toBeUndefined();
  });

  it('passes when features.tts is undefined (treated as allowed)', () => {
    const result = validatePlanFeatures('standard', emptyFeatures);
    expect(result.valid).toBe(true);
  });

  it('fails when features.tts is explicitly false', () => {
    const result = validatePlanFeatures('standard', { tts: false });
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('not available');
  });
});
