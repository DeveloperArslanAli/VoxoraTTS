export type UsageAnalyticsTab = 'overview' | 'voices' | 'styles' | 'features';

export interface UsageAnalyticsPeriod {
  from: string;
  to: string;
  granularity: 'day' | 'hour';
  tab: UsageAnalyticsTab;
}

export interface UsageGenerationSeriesPoint {
  bucket: string;
  total_generations: number;
  tts_count: number;
  clone_count: number;
  style_count: number;
}

export interface UsageStatusDistribution {
  completed: number;
  failed: number;
  timeout: number;
  pending: number;
  processing: number;
}

export interface UsagePlanComparisonItem {
  plan_slug: string;
  plan_name: string;
  generations: number;
}

export interface UsageProviderDistributionItem {
  provider_slug: string;
  provider_name: string;
  jobs: number;
  share_pct: number;
}

export interface UsagePipelineMetrics {
  total_jobs: number;
  avg_synthesis_duration_sec: number;
  avg_queue_wait_sec: number;
  failure_rate_pct: number;
  queue_depth: number;
  jobs_completed_per_hour: number;
}

export interface UsageHeatmapCell {
  day_of_week: number;
  day_label: string;
  hour: number;
  generation_count: number;
}

export interface UsageDailyPatternPoint {
  hour: number;
  generation_count: number;
  average_generation_count: number;
}

export interface UsageFeatureAdoptionMetric {
  feature_key: 'clone_profiles' | 'style_presets' | 'premium_custom_styles';
  label: string;
  user_count: number;
  total_users: number;
  adoption_rate_pct: number;
}

export interface UsageFeatureAdoptionSeriesPoint {
  bucket: string;
  clone_users_cumulative: number;
  style_users_cumulative: number;
  clone_adoption_pct: number;
  style_adoption_pct: number;
}

export interface UsageAnalyticsSummary {
  total_generations: number;
  standard_tts_count: number;
  clone_tts_count: number;
  styled_tts_count: number;
  active_tts_jobs_count: number;
}

export interface UsageAnalyticsResponseData {
  period: UsageAnalyticsPeriod;
  summary: UsageAnalyticsSummary;
  generation_series: UsageGenerationSeriesPoint[];
  status_distribution: UsageStatusDistribution;
  plan_comparison: UsagePlanComparisonItem[];
  pipeline_metrics: UsagePipelineMetrics;
  provider_distribution: UsageProviderDistributionItem[];
  heatmap: UsageHeatmapCell[];
  daily_pattern: {
    selected_day: string | null;
    points: UsageDailyPatternPoint[];
  };
  feature_adoption: UsageFeatureAdoptionMetric[];
  adoption_over_time: UsageFeatureAdoptionSeriesPoint[];
  generated_at: string;
}

export interface UsageVoicePopularityItem {
  voice_id: string;
  voice_name: string;
  voice_type: 'system' | 'clone';
  usage_count: number;
  current_week_count: number;
  previous_week_count: number;
  trend_pct: number;
}

export interface UsageStylePopularityItem {
  style_key: string;
  style_name: string;
  usage_count: number;
  current_week_count: number;
  previous_week_count: number;
  trend_pct: number;
}

export interface UsageVoicesResponseData {
  period: {
    from: string;
    to: string;
  };
  system_voices: UsageVoicePopularityItem[];
  clone_voices: UsageVoicePopularityItem[];
  style_popularity: UsageStylePopularityItem[];
  generated_at: string;
}
