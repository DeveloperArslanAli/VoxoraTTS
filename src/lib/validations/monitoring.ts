import { z } from 'zod';

export const monitoringPeriodSchema = z.enum(['1h', '24h', '7d']);

export const monitoringAlertRuleSchema = z.object({
  id: z.string().uuid('Rule id must be a valid UUID.'),
  component: z.enum(['database', 'auth', 'storage_any', 'tts_provider', 'api', 'queue']),
  metric: z.enum(['latency', 'error_rate', 'storage', 'queue_depth']),
  operator: z.enum(['>', '<', '>=']),
  threshold: z.number().min(0, 'Threshold must be non-negative.'),
  unit: z.enum(['ms', '%', 'MB', 'count']),
  severity: z.enum(['warning', 'critical']),
  enabled: z.boolean(),
});

export const monitoringAlertRulesUpdateSchema = z.object({
  rules: z.array(monitoringAlertRuleSchema).min(1, 'At least one alert rule is required.'),
});

export const monitoringAlertActionSchema = z.object({
  alert_id: z.string().uuid('Alert id must be a valid UUID.'),
  action: z.enum(['acknowledge', 'resolve']),
  note: z
    .string()
    .trim()
    .max(500, 'Note must be 500 characters or less.')
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});

export type MonitoringPeriodInput = z.infer<typeof monitoringPeriodSchema>;
export type MonitoringAlertRulesUpdateInput = z.infer<typeof monitoringAlertRulesUpdateSchema>;
export type MonitoringAlertActionInput = z.infer<typeof monitoringAlertActionSchema>;
