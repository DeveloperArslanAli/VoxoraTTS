import { describe, expect, it } from 'vitest';

import { activateSubscriptionSchema } from '@/lib/validators/subscription';

describe('activateSubscriptionSchema', () => {
  it('accepts valid planId payload', () => {
    const result = activateSubscriptionSchema.safeParse({
      planId: '550e8400-e29b-41d4-a716-446655440000',
    });

    expect(result.success).toBe(true);
  });

  it('accepts valid planSlug payload', () => {
    const result = activateSubscriptionSchema.safeParse({ planSlug: 'basic' });

    expect(result.success).toBe(true);
  });

  it('rejects missing planId and planSlug', () => {
    const result = activateSubscriptionSchema.safeParse({});

    expect(result.success).toBe(false);
  });

  it('rejects invalid UUID planId', () => {
    const result = activateSubscriptionSchema.safeParse({ planId: 'not-a-uuid' });

    expect(result.success).toBe(false);
  });

  it('trims planSlug', () => {
    const result = activateSubscriptionSchema.safeParse({ planSlug: '  premium  ' });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.planSlug).toBe('premium');
    }
  });
});
