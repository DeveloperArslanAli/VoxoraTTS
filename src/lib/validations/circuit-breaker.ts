import { z } from 'zod';

import { providerCircuitBreakerConfigSchema } from '@/lib/validations/provider-config';

export const circuitBreakerOverrideActionSchema = z.enum(['open', 'close', 'reset']);

export const circuitBreakerOverrideSchema = z.object({
  action: circuitBreakerOverrideActionSchema,
});

export const circuitBreakerConfigUpdateSchema = providerCircuitBreakerConfigSchema;

export const circuitBreakerHistoryEventTypeSchema = z.enum([
  'all',
  'health_check',
  'opened',
  'closed',
  'half_open',
  'manual_open',
  'manual_close',
  'reset',
]);

export const circuitBreakerHistoryTriggerSchema = z.enum(['all', 'auto', 'manual']);

export type CircuitBreakerOverrideAction = z.infer<typeof circuitBreakerOverrideActionSchema>;
export type CircuitBreakerConfigUpdateInput = z.infer<typeof circuitBreakerConfigUpdateSchema>;
export type CircuitBreakerHistoryEventType = z.infer<typeof circuitBreakerHistoryEventTypeSchema>;
export type CircuitBreakerHistoryTrigger = z.infer<typeof circuitBreakerHistoryTriggerSchema>;
