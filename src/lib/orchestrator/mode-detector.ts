/**
 * Mode Detector
 *
 * Determines the TTS generation mode.
 * Pure function — no side effects, fully testable.
 *
 * TTS-only runtime always resolves to `standard`.
 *
 * @see docs/02-SYSTEM-ARCHITECTURE.md — Orchestrator layer
 * @see docs/sprints/phase-2-core-tts/S2.06-tts-orchestrator-core.md §3.2
 *
 * Sprint: S2.06 — TTS Orchestrator Core
 */

import type { GenerationRequest, OrchestrationMode } from './types';

// ---------------------------------------------------------------------------
// Mode detection
// ---------------------------------------------------------------------------

/**
 * Detect the orchestration mode from the incoming generation request.
 */
export function detectMode(
  _request: Pick<GenerationRequest, 'voiceProfileId' | 'stylePreset' | 'styleParams'>,
): OrchestrationMode {
  return 'standard';
}

// ---------------------------------------------------------------------------
// DB enum mapping
// ---------------------------------------------------------------------------

/**
 * Map an orchestration mode to the database `gen_type_enum` value
 * used in the `usage_logs.type` column.
 *
 * TTS-only runtime always logs `'tts'`.
 */
export function modeToGenType(_mode: OrchestrationMode): 'tts' {
  return 'tts';
}

/**
 * Map an orchestration mode to a `CapabilityFilter` for the provider registry.
 *
 * TTS-only runtime always requires baseline TTS capability.
 */
export function modeToCapabilityFilter(mode: OrchestrationMode): {
  tts?: boolean;
  voiceCloning?: boolean;
  styleSynthesis?: boolean;
} {
  void mode;
  return { tts: true };
}
