import { describe, expect, it } from 'vitest';

import {
  getBillingCycleDay,
  getDaysUntilRenewal,
  getExpiryDateIso,
  isSubscriptionExpired,
} from '@/lib/subscriptions/utils';

describe('subscription utils', () => {
  it('clamps billing cycle day to 28 max', () => {
    expect(getBillingCycleDay(new Date('2026-01-31T00:00:00Z'))).toBe(28);
    expect(getBillingCycleDay(new Date('2026-01-15T00:00:00Z'))).toBe(15);
  });

  it('returns expiry date +30 days by default', () => {
    const iso = getExpiryDateIso(new Date('2026-02-01T00:00:00Z'));
    expect(iso.startsWith('2026-03-03')).toBe(true);
  });

  it('detects expired and non-expired timestamps', () => {
    const now = new Date('2026-02-10T00:00:00Z');
    expect(isSubscriptionExpired('2026-02-09T23:59:59Z', now)).toBe(true);
    expect(isSubscriptionExpired('2026-02-10T00:00:01Z', now)).toBe(false);
    expect(isSubscriptionExpired(null, now)).toBe(false);
  });

  it('computes days until next renewal in current month', () => {
    const now = new Date('2026-02-10T00:00:00Z');
    expect(getDaysUntilRenewal(15, now)).toBe(5);
  });

  it('rolls renewal into next month when cycle day passed', () => {
    const now = new Date('2026-02-20T00:00:00Z');
    expect(getDaysUntilRenewal(10, now)).toBeGreaterThan(15);
  });
});
