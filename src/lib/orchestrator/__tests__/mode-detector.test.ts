/**
 * Mode Detector Tests
 *
 * Tests for TTS-only mode detector behavior.
 *
 * @see src/lib/orchestrator/mode-detector.ts
 *
 * Sprint: S2.06 — TTS Orchestrator Core
 */

import { describe, expect, it } from 'vitest';

import {
  detectMode,
  modeToGenType,
  modeToCapabilityFilter,
} from '@/lib/orchestrator/mode-detector';

// ---------------------------------------------------------------------------
// detectMode
// ---------------------------------------------------------------------------

describe('detectMode', () => {
  it('returns "standard" when request is empty', () => {
    expect(detectMode({})).toBe('standard');
  });

  it('returns "standard" when legacy voice/style fields are present', () => {
    expect(detectMode({ voiceProfileId: undefined, stylePreset: undefined })).toBe('standard');
    expect(detectMode({ voiceProfileId: 'legacy-voice' })).toBe('standard');
    expect(detectMode({ stylePreset: 'legacy-style' })).toBe('standard');
    expect(detectMode({ styleParams: { pitch: 0.5 } })).toBe('standard');
  });
});

// ---------------------------------------------------------------------------
// modeToGenType
// ---------------------------------------------------------------------------

describe('modeToGenType', () => {
  it('maps "standard" to "tts"', () => {
    expect(modeToGenType('standard')).toBe('tts');
  });
});

// ---------------------------------------------------------------------------
// modeToCapabilityFilter
// ---------------------------------------------------------------------------

describe('modeToCapabilityFilter', () => {
  it('always returns baseline TTS capability filter', () => {
    expect(modeToCapabilityFilter('standard')).toEqual({ tts: true });
  });
});
