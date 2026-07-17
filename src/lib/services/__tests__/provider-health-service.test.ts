/**
 * Provider Health Service Tests
 *
 * Validates health status derivation and recording logic.
 */

import { describe, it, expect } from 'vitest';
import { deriveHealthStatus } from '../provider-health-service';

describe('deriveHealthStatus', () => {
  it('returns healthy when success rate ≥ 95', () => {
    expect(deriveHealthStatus(100, 0)).toBe('healthy');
    expect(deriveHealthStatus(95, 0)).toBe('healthy');
  });

  it('returns degraded when success rate ≥ 80 and < 95', () => {
    expect(deriveHealthStatus(94, 0)).toBe('degraded');
    expect(deriveHealthStatus(80, 0)).toBe('degraded');
  });

  it('returns unhealthy when success rate ≥ 50 and < 80', () => {
    expect(deriveHealthStatus(79, 0)).toBe('unhealthy');
    expect(deriveHealthStatus(50, 0)).toBe('unhealthy');
  });

  it('returns offline when success rate < 50', () => {
    expect(deriveHealthStatus(49, 0)).toBe('offline');
    expect(deriveHealthStatus(0, 0)).toBe('offline');
  });

  it('returns offline when failure count ≥ 5 regardless of rate', () => {
    expect(deriveHealthStatus(100, 5)).toBe('offline');
    expect(deriveHealthStatus(95, 10)).toBe('offline');
  });

  it('returns healthy when success rate is null (no data)', () => {
    expect(deriveHealthStatus(null, 0)).toBe('healthy');
  });

  it('returns offline when null rate but high failure count', () => {
    expect(deriveHealthStatus(null, 5)).toBe('offline');
  });
});
