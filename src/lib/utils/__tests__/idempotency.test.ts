/**
 * Idempotency Utility Tests
 *
 * Tests for idempotency key generation, hashing, and validation.
 *
 * Sprint: S2.02 — Token Engine
 */

import { describe, expect, it } from 'vitest';

import {
  generateIdempotencyKey,
  hashContent,
  ttsIdempotencyKey,
  refundIdempotencyKey,
  isValidIdempotencyKey,
} from '@/lib/utils/idempotency';

// ---------------------------------------------------------------------------
// generateIdempotencyKey
// ---------------------------------------------------------------------------

describe('generateIdempotencyKey', () => {
  it('produces key in format userId-operation-hash', () => {
    const key = generateIdempotencyKey('550e8400-e29b-41d4-a716-446655440000', 'tts', 'abc123');
    expect(key).toBe('550e8400-e29b-41d4-a716-446655440000-tts-abc123');
  });

  it('supports different operation types', () => {
    const base = '550e8400-e29b-41d4-a716-446655440000';
    expect(generateIdempotencyKey(base, 'tts', 'h1')).toContain('-tts-');
    expect(generateIdempotencyKey(base, 'refund', 'h1')).toContain('-refund-');
    expect(generateIdempotencyKey(base, 'clone', 'h1')).toContain('-clone-');
    expect(generateIdempotencyKey(base, 'reset', 'h1')).toContain('-reset-');
  });
});

// ---------------------------------------------------------------------------
// hashContent
// ---------------------------------------------------------------------------

describe('hashContent', () => {
  it('returns a deterministic hash string', () => {
    const hash1 = hashContent('Hello, world!');
    const hash2 = hashContent('Hello, world!');
    expect(hash1).toBe(hash2);
  });

  it('returns different hashes for different content', () => {
    const hash1 = hashContent('Hello');
    const hash2 = hashContent('World');
    expect(hash1).not.toBe(hash2);
  });

  it('returns a non-empty string', () => {
    const hash = hashContent('test');
    expect(hash.length).toBeGreaterThan(0);
  });

  it('returns a base-36 string', () => {
    const hash = hashContent('some text');
    expect(hash).toMatch(/^[0-9a-z]+$/);
  });

  it('handles empty string', () => {
    const hash = hashContent('');
    expect(typeof hash).toBe('string');
    expect(hash.length).toBeGreaterThan(0);
  });

  it('handles unicode content', () => {
    const hash = hashContent('日本語テスト');
    expect(typeof hash).toBe('string');
    expect(hash.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// ttsIdempotencyKey
// ---------------------------------------------------------------------------

describe('ttsIdempotencyKey', () => {
  it('produces deterministic key for same user + text', () => {
    const key1 = ttsIdempotencyKey('user-abc', 'Hello world');
    const key2 = ttsIdempotencyKey('user-abc', 'Hello world');
    expect(key1).toBe(key2);
  });

  it('produces different keys for different text', () => {
    const key1 = ttsIdempotencyKey('user-abc', 'Hello');
    const key2 = ttsIdempotencyKey('user-abc', 'Goodbye');
    expect(key1).not.toBe(key2);
  });

  it('produces different keys for different users', () => {
    const key1 = ttsIdempotencyKey('user-1', 'Hello');
    const key2 = ttsIdempotencyKey('user-2', 'Hello');
    expect(key1).not.toBe(key2);
  });

  it('contains tts operation identifier', () => {
    const key = ttsIdempotencyKey('user-abc', 'Hello');
    expect(key).toContain('-tts-');
  });
});

// ---------------------------------------------------------------------------
// refundIdempotencyKey
// ---------------------------------------------------------------------------

describe('refundIdempotencyKey', () => {
  it('produces key using referenceId directly', () => {
    const key = refundIdempotencyKey('550e8400-e29b-41d4-a716-446655440000', 'ref-999');
    expect(key).toBe('550e8400-e29b-41d4-a716-446655440000-refund-ref-999');
  });

  it('is deterministic', () => {
    const key1 = refundIdempotencyKey('user-1', 'ref-1');
    const key2 = refundIdempotencyKey('user-1', 'ref-1');
    expect(key1).toBe(key2);
  });
});

// ---------------------------------------------------------------------------
// isValidIdempotencyKey
// ---------------------------------------------------------------------------

describe('isValidIdempotencyKey', () => {
  it('returns true for well-formed keys', () => {
    const key = ttsIdempotencyKey('550e8400-e29b-41d4-a716-446655440000', 'Hello');
    expect(isValidIdempotencyKey(key)).toBe(true);
  });

  it('returns false for empty string', () => {
    expect(isValidIdempotencyKey('')).toBe(false);
  });

  it('returns false for very long keys', () => {
    const longKey = 'a'.repeat(201);
    expect(isValidIdempotencyKey(longKey)).toBe(false);
  });

  it('returns false for short/malformed keys', () => {
    expect(isValidIdempotencyKey('too-short')).toBe(false);
    expect(isValidIdempotencyKey('abc')).toBe(false);
  });
});
