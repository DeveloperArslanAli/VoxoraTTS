export interface PlanFeatures {
  tts?: boolean;
  clone?: boolean;
  style?: boolean;
  video?: boolean;
  voiceCloning?: boolean;
  stylePresets?: boolean;
  customStyles?: boolean;
  ttsPriorityQueue?: boolean;
  priorityQueue?: boolean;
  exportFormats?: string[];
  shareLinks?: boolean;
  maxCharactersPerRequest?: number;
  concurrentTtsJobs?: number;
  audioRetentionDays?: number;
}

export interface PlanSummary {
  id: string;
  name: string;
  slug: string;
  price_pkr: number;
  monthly_tokens: number;
  max_voice_profiles: number;
  provider_quality: string;
  queue_priority: string;
  features: PlanFeatures;
  is_active?: boolean;
  updated_at?: string;
}

export interface AdminPlanSummary extends PlanSummary {
  active_subscribers: number;
  estimated_monthly_revenue_pkr: number;
}

export interface CurrentSubscription {
  id: string;
  user_id: string;
  plan_id: string;
  plan_name: string;
  plan_slug: string;
  price_pkr: number;
  monthly_tokens: number;
  max_voice_profiles: number;
  provider_quality: string;
  queue_priority: string;
  features: PlanFeatures;
  token_balance: number;
  tokens_used: number;
  billing_cycle_day: number;
  status: 'active' | 'expired' | 'cancelled';
  started_at: string;
  expires_at: string | null;
}
