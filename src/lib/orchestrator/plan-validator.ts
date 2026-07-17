/**
 * Plan Validator
 *
 * Validates that the user's subscription plan allows the requested
 * generation mode. Pure function — no side effects.
 *
 * Validation rule:
 *   - `standard` → plan must have `features.tts !== false`
 *
 * @see docs/sprints/phase-2-core-tts/S2.06-tts-orchestrator-core.md §3.3
 *
 * Sprint: S2.06 — TTS Orchestrator Core
 */

import type { PlanFeatures } from '@/types/subscription';
import type { OrchestrationMode, PlanValidationResult } from './types';

// ---------------------------------------------------------------------------
// Plan-based feature validation
// ---------------------------------------------------------------------------

/**
 * Check whether the user's plan features allow the requested mode.
 *
 * @param mode     — Detected orchestration mode
 * @param features — Feature flags from the user's active plan
 *
 * @returns A `PlanValidationResult` indicating pass/fail with reason.
 */
export function validatePlanFeatures(
  _mode: OrchestrationMode,
  features: PlanFeatures,
): PlanValidationResult {
  // `features.tts` is optional — treat undefined/true as allowed.
  if (features.tts === false) {
    return {
      valid: false,
      reason: 'Text-to-speech is not available on your current plan.',
    };
  }

  return { valid: true };
}
