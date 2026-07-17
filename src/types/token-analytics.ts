export interface TokenAnalyticsPeriod {
  from: string;
  to: string;
  granularity: 'day' | 'hour';
}

export interface TokenSeriesPoint {
  bucket: string;
  total_tokens: number;
  tts_tokens: number;
  clone_tokens: number;
  style_tokens: number;
  basic_tokens: number;
  premium_tokens: number;
  unique_users: number;
  estimated_cost_pkr: number;
}

export interface TokenHeatmapCell {
  day_of_week: number;
  day_label: string;
  hour: number;
  tokens: number;
}

export interface TokenPlanUtilizationSummary {
  plan_slug: string;
  plan_name: string;
  users: number;
  exhausted_users: number;
  exhausted_pct: number;
  avg_utilization_pct: number;
  avg_days_to_exhaustion: number | null;
}

export interface TokenProviderCostSummary {
  provider_slug: string;
  provider_name: string;
  cost_per_1000_tokens: number;
  tokens: number;
  token_share_pct: number;
  estimated_cost_pkr: number;
}

export interface TokenAnalyticsSummary {
  total_tokens_consumed: number;
  average_tokens_per_user: number;
  peak_consumption_day: string | null;
  peak_consumption_tokens: number;
  token_utilization_rate_pct: number;
  month_over_month_growth_pct: number;
  projected_month_tokens: number;
  current_month_tokens: number;
  previous_month_tokens: number;
  users_exhausting_before_cycle_pct: number;
  average_days_to_exhaustion: number | null;
  recommendation: string;
  estimated_provider_cost_pkr: number;
  estimated_subscription_revenue_pkr: number;
  estimated_margin_pkr: number;
}

export interface TokenAnalyticsResponseData {
  period: TokenAnalyticsPeriod;
  summary: TokenAnalyticsSummary;
  series: TokenSeriesPoint[];
  heatmap: TokenHeatmapCell[];
  plan_utilization: TokenPlanUtilizationSummary[];
  provider_costs: TokenProviderCostSummary[];
  generated_at: string;
}

export interface TokenUsageUserItem {
  user_id: string;
  display_name: string;
  plan_name: string;
  plan_slug: string;
  tokens_allocated: number;
  tokens_consumed: number;
  tokens_remaining: number;
  utilization_pct: number;
  is_top_consumer: boolean;
}

export interface TokenUsageUserPagination {
  page: number;
  limit: number;
  total_items: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

export interface TokenUsageUsersResponseData {
  items: TokenUsageUserItem[];
  pagination: TokenUsageUserPagination;
  filters: {
    from: string;
    to: string;
    plan: 'all' | 'basic' | 'premium';
    usage: 'all' | 'high' | 'low';
    sort: 'user' | 'plan' | 'allocated' | 'consumed' | 'remaining' | 'utilization';
    order: 'asc' | 'desc';
    search: string;
  };
  generated_at: string;
}
