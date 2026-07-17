/**
 * Subscription utility helpers.
 * Sprint: S2.01 — Subscription Schema
 */

/** Billing cycle day is clamped to 1..28 for safe monthly rollover. */
export function getBillingCycleDay(date = new Date()): number {
  return Math.min(Math.max(date.getDate(), 1), 28);
}

/** Returns ISO timestamp after `days` from the provided date (default: 30). */
export function getExpiryDateIso(fromDate = new Date(), days = 30): string {
  const expiresAt = new Date(fromDate);
  expiresAt.setDate(expiresAt.getDate() + days);
  return expiresAt.toISOString();
}

/** Returns true when expiry is set and has passed. */
export function isSubscriptionExpired(expiresAt: string | null, now = new Date()): boolean {
  if (!expiresAt) return false;

  const expiryDate = new Date(expiresAt);
  if (Number.isNaN(expiryDate.getTime())) return false;

  return expiryDate.getTime() <= now.getTime();
}

/** Returns number of days remaining until the next billing cycle day. */
export function getDaysUntilRenewal(billingCycleDay: number, now = new Date()): number {
  const cycleDay = Math.min(Math.max(billingCycleDay, 1), 28);

  let renewal = new Date(now.getFullYear(), now.getMonth(), cycleDay);
  if (renewal <= now) {
    renewal = new Date(now.getFullYear(), now.getMonth() + 1, cycleDay);
  }

  const diffMs = renewal.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}
