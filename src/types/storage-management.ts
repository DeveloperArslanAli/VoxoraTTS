export type StorageBucket = 'audio' | 'voices' | 'tmp';

export type CleanupSchedule = 'hourly' | 'daily' | 'weekly' | 'manual';

export interface StorageBucketLimit {
  bucket: StorageBucket;
  label: string;
  max_size_mb: number;
}

export interface RetentionPolicy {
  bucket: StorageBucket;
  max_age_days: number;
  max_size_mb: number;
  auto_cleanup: boolean;
  cleanup_schedule: CleanupSchedule;
  protect_premium: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface StorageBucketUsage {
  bucket: StorageBucket;
  label: string;
  total_size_bytes: number;
  max_size_mb: number;
  usage_pct: number;
  file_count: number;
  oldest_file_at: string | null;
  profile_count: number | null;
}

export interface StorageTrendPoint {
  date: string;
  total_size_mb: number;
  audio_size_mb: number;
  voices_size_mb: number;
  tmp_size_mb: number;
}

export interface StorageFileItem {
  bucket: StorageBucket;
  path: string;
  filename: string;
  owner_user_id: string | null;
  owner_display_name: string | null;
  file_type: string;
  size_bytes: number;
  created_at: string | null;
  updated_at: string | null;
  expires_at: string | null;
  signed_url: string | null;
  can_preview: boolean;
}

export interface StorageFilePagination {
  page: number;
  limit: number;
  total_items: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

export interface CleanupCandidateSummary {
  path: string;
  size_bytes: number;
  created_at: string | null;
  reason: string;
}

export interface CleanupPreview {
  bucket: StorageBucket;
  policy: RetentionPolicy;
  eligible_count: number;
  eligible_size_bytes: number;
  protected_count: number;
  protected_size_bytes: number;
  candidates: CleanupCandidateSummary[];
}

export interface CleanupExecutionResult {
  bucket: StorageBucket;
  deleted_count: number;
  deleted_size_bytes: number;
  failed_paths: string[];
  executed_at: string;
}
