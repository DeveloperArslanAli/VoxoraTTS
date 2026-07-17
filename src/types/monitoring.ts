export type MonitoringOverallStatus = 'healthy' | 'degraded' | 'down';

export type MonitoringComponentId =
  | 'supabase_database'
  | 'supabase_auth'
  | 'supabase_storage'
  | 'tts_provider_primary'
  | 'tts_provider_backup'
  | 'vercel_functions';

export type MonitoringComponentStatus = 'healthy' | 'degraded' | 'down';

export interface MonitoringComponentHealth {
  id: MonitoringComponentId;
  label: string;
  status: MonitoringComponentStatus;
  latency_ms: number | null;
  uptime_pct_24h: number | null;
  last_checked_at: string | null;
  details: Record<string, unknown>;
}

export interface MonitoringHealthResponseData {
  overall_status: MonitoringOverallStatus;
  checked_at: string;
  components: MonitoringComponentHealth[];
}

export type MonitoringPeriod = '1h' | '24h' | '7d';

export interface MonitoringLatencyCards {
  avg_api_response_ms_1h: number | null;
  tts_p50_ms: number | null;
  tts_p95_ms: number | null;
  db_p95_ms: number | null;
}

export interface MonitoringLatencyTimelinePoint {
  timestamp: string;
  api_latency_ms: number | null;
  tts_latency_ms: number | null;
  db_latency_ms: number | null;
}

export interface MonitoringErrorRateCards {
  tts_failure_rate_1h: number | null;
  tts_failure_rate_24h: number | null;
  api_5xx_rate_1h: number | null;
  api_5xx_rate_24h: number | null;
  auth_failure_rate_24h: number | null;
}

export interface MonitoringErrorTimelinePoint {
  timestamp: string;
  tts_error_count: number;
  auth_error_count: number;
  storage_error_count: number;
  other_error_count: number;
}

export interface MonitoringRecentErrorItem {
  id: string;
  timestamp: string;
  type: 'tts_error' | 'auth_error' | 'storage_error' | 'other_error';
  user_id: string | null;
  user_display_name: string | null;
  message: string;
}

export interface MonitoringMetricsResponseData {
  period: MonitoringPeriod;
  generated_at: string;
  latency_cards: MonitoringLatencyCards;
  error_rate_cards: MonitoringErrorRateCards;
  latency_timeline: MonitoringLatencyTimelinePoint[];
  error_timeline: MonitoringErrorTimelinePoint[];
  recent_errors: MonitoringRecentErrorItem[];
}

export type AlertRuleMetric = 'latency' | 'error_rate' | 'storage' | 'queue_depth';
export type AlertRuleOperator = '>' | '<' | '>=';
export type AlertRuleUnit = 'ms' | '%' | 'MB' | 'count';
export type AlertRuleSeverity = 'warning' | 'critical';
export type AlertStatus = 'active' | 'acknowledged' | 'resolved';

export interface AlertRule {
  id: string;
  component: 'database' | 'auth' | 'storage_any' | 'tts_provider' | 'api' | 'queue';
  metric: AlertRuleMetric;
  operator: AlertRuleOperator;
  threshold: number;
  unit: AlertRuleUnit;
  severity: AlertRuleSeverity;
  enabled: boolean;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
}

export interface MonitoringAlertItem {
  id: string;
  rule_id: string | null;
  component: string;
  metric: AlertRuleMetric;
  current_value: number;
  threshold: number;
  unit: AlertRuleUnit;
  severity: AlertRuleSeverity;
  status: AlertStatus;
  message: string;
  note: string | null;
  triggered_at: string;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  updated_at: string;
}

export interface MonitoringAlertsResponseData {
  active_alerts: MonitoringAlertItem[];
  history_alerts: MonitoringAlertItem[];
  generated_at: string;
}

export interface MonitoringAlertRulesResponseData {
  rules: AlertRule[];
  generated_at: string;
}
