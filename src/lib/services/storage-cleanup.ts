import { createAdminClient } from '@/lib/supabase/server';
import { SIGNED_URL_EXPIRY_SECONDS } from '@/config/constants';
import type { Database } from '@/types/database';
import type {
  CleanupExecutionResult,
  CleanupPreview,
  RetentionPolicy,
  StorageBucket,
  StorageBucketUsage,
  StorageFileItem,
  StorageFilePagination,
  StorageTrendPoint,
} from '@/types/storage-management';
import {
  defaultRetentionPolicies,
  normalizeRetentionPolicy,
} from '@/lib/validations/storage-retention';

type AdminClient = Awaited<ReturnType<typeof createAdminClient>>;

type RetentionRow = Database['public']['Tables']['storage_retention_policies']['Row'];
type RetentionUpdate = Database['public']['Tables']['storage_retention_policies']['Update'];

type AudioFileRow = Pick<
  Database['public']['Tables']['audio_files']['Row'],
  'id' | 'user_id' | 'storage_path' | 'format' | 'file_size_bytes' | 'created_at' | 'expires_at'
>;

type VoiceProfileRow = Pick<
  Database['public']['Tables']['voice_profiles']['Row'],
  'sample_storage_path' | 'status'
>;

type ActiveJobRow = Pick<Database['public']['Tables']['tts_jobs']['Row'], 'user_id' | 'status'>;

type PremiumSubscriptionRow = Pick<
  Database['public']['Tables']['subscriptions']['Row'],
  'user_id'
> & {
  plans:
    | Pick<Database['public']['Tables']['plans']['Row'], 'slug'>
    | Array<Pick<Database['public']['Tables']['plans']['Row'], 'slug'>>
    | null;
};

interface StorageObjectRecord {
  bucket: StorageBucket;
  path: string;
  filename: string;
  size_bytes: number;
  created_at: string | null;
  updated_at: string | null;
  owner_user_id: string | null;
  file_type: string;
}

interface FileListParams {
  page: number;
  limit: number;
  search: string;
  sort: 'name' | 'size' | 'created' | 'user';
  order: 'asc' | 'desc';
  user: string | null;
  fileType: string | null;
  from: string | null;
  to: string | null;
}

interface CleanupOptions {
  emergency: boolean;
}

type SupabaseErrorLike = {
  code?: string | null;
  message?: string | null;
};

type SchemaDependencyError = Error & {
  code: 'SCHEMA_DEPENDENCY_MISSING';
  dependency: {
    type: 'table';
    name: string;
  };
};

const DAY_MS = 24 * 60 * 60 * 1000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIST_PAGE_SIZE = 100;
const MAX_SCAN_FILES = 5000;
const CLEANUP_BATCH_SIZE = 50;

function isMissingTableError(error: SupabaseErrorLike | null | undefined, tableName: string) {
  if (!error) return false;

  const code = (error.code ?? '').toUpperCase();
  const message = (error.message ?? '').toLowerCase();
  const qualified = `public.${tableName}`.toLowerCase();
  const relationQuoted = `relation \"${tableName}\" does not exist`.toLowerCase();
  const relationQualifiedQuoted = `relation \"${qualified}\" does not exist`.toLowerCase();

  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    message.includes(`could not find the table '${qualified}'`) ||
    message.includes(relationQuoted) ||
    message.includes(relationQualifiedQuoted)
  );
}

function schemaDependencyError(tableName: string, operation: string): SchemaDependencyError {
  const error = new Error(
    `Required database object public.${tableName} is missing. Apply pending migrations before attempting to ${operation}.`,
  ) as SchemaDependencyError;

  error.name = 'SchemaDependencyError';
  error.code = 'SCHEMA_DEPENDENCY_MISSING';
  error.dependency = {
    type: 'table',
    name: `public.${tableName}`,
  };

  return error;
}

async function assertRetentionPoliciesTableAvailable(admin: AdminClient, operation: string) {
  const { error } = await admin.from('storage_retention_policies').select('bucket').limit(1);
  if (!error) return;

  if (isMissingTableError(error, 'storage_retention_policies')) {
    throw schemaDependencyError('storage_retention_policies', operation);
  }

  throw new Error(error.message);
}

async function assertAudioFilesTableAvailable(admin: AdminClient, operation: string) {
  const { error } = await admin.from('audio_files').select('id').limit(1);
  if (!error) return;

  if (isMissingTableError(error, 'audio_files')) {
    throw schemaDependencyError('audio_files', operation);
  }

  throw new Error(error.message);
}

export const STORAGE_BUCKETS: Array<{ bucket: StorageBucket; label: string; max_size_mb: number }> =
  [
    { bucket: 'audio', label: 'Audio', max_size_mb: 400 },
    { bucket: 'voices', label: 'Voices', max_size_mb: 150 },
    { bucket: 'tmp', label: 'Temp', max_size_mb: 100 },
  ];

function roundTo(value: number, digits: number) {
  return Number(value.toFixed(digits));
}

function storageBucketMap() {
  return new Map(STORAGE_BUCKETS.map((item) => [item.bucket, item]));
}

export function isValidStorageBucket(bucket: string): bucket is StorageBucket {
  return bucket === 'audio' || bucket === 'voices' || bucket === 'tmp';
}

function parseOwnerFromPath(path: string) {
  const firstSegment = path.split('/')[0] ?? '';
  return UUID_REGEX.test(firstSegment) ? firstSegment : null;
}

function fileTypeFromName(filename: string) {
  const dotIndex = filename.lastIndexOf('.');
  if (dotIndex < 0) return 'unknown';
  return filename.slice(dotIndex + 1).toLowerCase();
}

function parseMetadataSize(metadata: unknown) {
  if (!metadata || typeof metadata !== 'object') return 0;

  const record = metadata as Record<string, unknown>;
  const size = record.size;

  if (typeof size === 'number' && Number.isFinite(size)) return Math.max(0, size);
  if (typeof size === 'string') {
    const parsed = Number(size);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }

  return 0;
}

function hasPreviewSupport(fileType: string) {
  return ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'jpg', 'jpeg', 'png', 'gif', 'webp'].includes(
    fileType,
  );
}

function parseDateSafe(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function normalizePlan(raw: PremiumSubscriptionRow['plans']) {
  const candidate = Array.isArray(raw) ? (raw[0] ?? null) : raw;
  if (!candidate) return null;

  return { slug: candidate.slug };
}

function compareFiles(
  a: StorageFileItem,
  b: StorageFileItem,
  sort: FileListParams['sort'],
  order: FileListParams['order'],
) {
  let value = 0;

  if (sort === 'size') {
    value = a.size_bytes - b.size_bytes;
  } else if (sort === 'created') {
    const aTime = parseDateSafe(a.created_at)?.getTime() ?? 0;
    const bTime = parseDateSafe(b.created_at)?.getTime() ?? 0;
    value = aTime - bTime;
  } else if (sort === 'user') {
    const aUser = (a.owner_display_name ?? a.owner_user_id ?? '').toLowerCase();
    const bUser = (b.owner_display_name ?? b.owner_user_id ?? '').toLowerCase();
    value = aUser.localeCompare(bUser, 'en', { sensitivity: 'base' });
  } else {
    value = a.filename.localeCompare(b.filename, 'en', { sensitivity: 'base' });
  }

  return order === 'asc' ? value : -value;
}

function inDateRange(value: string | null, from: string | null, to: string | null) {
  const date = parseDateSafe(value);
  if (!date) return true;

  const fromDate = parseDateSafe(from);
  const toDate = parseDateSafe(to);

  if (fromDate && date.getTime() < fromDate.getTime()) return false;
  if (toDate && date.getTime() > toDate.getTime()) return false;

  return true;
}

function retentionExpiresAt(createdAt: string | null, policy: RetentionPolicy) {
  if (policy.max_age_days <= 0) return null;

  const created = parseDateSafe(createdAt);
  if (!created) return null;

  return new Date(created.getTime() + policy.max_age_days * DAY_MS).toISOString();
}

async function listBucketObjectsRecursive(
  admin: AdminClient,
  bucket: StorageBucket,
  maxItems: number = MAX_SCAN_FILES,
): Promise<StorageObjectRecord[]> {
  const files: StorageObjectRecord[] = [];

  async function walk(prefix: string) {
    let offset = 0;

    while (files.length < maxItems) {
      const { data, error } = await admin.storage.from(bucket).list(prefix, {
        limit: LIST_PAGE_SIZE,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      });

      if (error) {
        if (error.message.toLowerCase().includes('bucket not found')) {
          return;
        }

        throw new Error(`[storage:list:${bucket}] ${error.message}`);
      }

      const entries = (data ?? []) as Array<{
        id: string | null;
        name: string;
        created_at: string | null;
        updated_at: string | null;
        metadata: unknown;
      }>;

      if (entries.length === 0) {
        return;
      }

      for (const entry of entries) {
        if (files.length >= maxItems) return;

        const name = entry.name?.trim();
        if (!name) continue;

        const fullPath = prefix ? `${prefix}/${name}` : name;
        const sizeBytes = parseMetadataSize(entry.metadata);
        const isFolder = entry.id === null && sizeBytes === 0;

        if (isFolder) {
          await walk(fullPath);
          continue;
        }

        files.push({
          bucket,
          path: fullPath,
          filename: name,
          size_bytes: sizeBytes,
          created_at: entry.created_at,
          updated_at: entry.updated_at,
          owner_user_id: parseOwnerFromPath(fullPath),
          file_type: fileTypeFromName(name),
        });
      }

      if (entries.length < LIST_PAGE_SIZE) return;
      offset += LIST_PAGE_SIZE;
    }
  }

  await walk('');
  return files;
}

async function getProfileDisplayMap(admin: AdminClient, userIds: string[]) {
  if (userIds.length === 0) return new Map<string, string>();

  const { data, error } = await admin.from('profiles').select('id, display_name').in('id', userIds);

  if (error) {
    throw new Error(error.message);
  }

  return new Map((data ?? []).map((profile) => [profile.id, profile.display_name ?? 'User']));
}

async function getPremiumUserSet(admin: AdminClient) {
  const { data, error } = await admin
    .from('subscriptions')
    .select('user_id, plans(slug)')
    .eq('status', 'active');

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data ?? []) as PremiumSubscriptionRow[];
  const premiumUserIds = new Set<string>();

  for (const row of rows) {
    const plan = normalizePlan(row.plans);
    if (plan?.slug === 'premium') {
      premiumUserIds.add(row.user_id);
    }
  }

  return premiumUserIds;
}

async function getActiveJobUserSet(admin: AdminClient) {
  const { data, error } = await admin
    .from('tts_jobs')
    .select('user_id, status')
    .in('status', ['pending', 'processing']);

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data ?? []) as ActiveJobRow[];
  return new Set(rows.map((row) => row.user_id));
}

async function getProtectedVoiceSamplePaths(admin: AdminClient) {
  const { data, error } = await admin
    .from('voice_profiles')
    .select('sample_storage_path, status')
    .in('status', ['pending', 'processing', 'ready']);

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data ?? []) as VoiceProfileRow[];
  const paths = new Set<string>();

  for (const row of rows) {
    if (row.sample_storage_path && row.sample_storage_path.trim().length > 0) {
      paths.add(row.sample_storage_path);
    }
  }

  return paths;
}

function computeUsage(
  bucket: StorageBucket,
  label: string,
  maxSizeMb: number,
  files: StorageObjectRecord[],
) {
  const totalSizeBytes = files.reduce((sum, file) => sum + Math.max(0, file.size_bytes), 0);
  const oldest =
    files
      .map((file) => parseDateSafe(file.created_at)?.getTime() ?? Number.POSITIVE_INFINITY)
      .sort((a, b) => a - b)[0] ?? Number.POSITIVE_INFINITY;

  return {
    bucket,
    label,
    total_size_bytes: totalSizeBytes,
    max_size_mb: maxSizeMb,
    usage_pct: maxSizeMb > 0 ? roundTo((totalSizeBytes / (maxSizeMb * 1024 * 1024)) * 100, 2) : 0,
    file_count: files.length,
    oldest_file_at: Number.isFinite(oldest) ? new Date(oldest).toISOString() : null,
  };
}

function trendDates(days: number) {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - (days - 1));

  const dates: Date[] = [];
  for (let index = 0; index < days; index += 1) {
    const date = new Date(start.getTime() + index * DAY_MS);
    dates.push(date);
  }

  return dates;
}

function cumulativeSizeByDate(
  files: Array<{ created_at: string | null; size_bytes: number }>,
  until: Date,
) {
  const cutoff = Date.UTC(
    until.getUTCFullYear(),
    until.getUTCMonth(),
    until.getUTCDate(),
    23,
    59,
    59,
    999,
  );

  return files.reduce((sum, file) => {
    const created = parseDateSafe(file.created_at);
    if (!created) return sum;
    if (created.getTime() <= cutoff) return sum + Math.max(0, file.size_bytes);
    return sum;
  }, 0);
}

async function mapSignedUrls(admin: AdminClient, files: StorageFileItem[]) {
  const signed = new Map<string, string | null>();

  for (const file of files) {
    const { data, error } = await admin.storage
      .from(file.bucket)
      .createSignedUrl(file.path, SIGNED_URL_EXPIRY_SECONDS);

    if (error || !data?.signedUrl) {
      signed.set(file.path, null);
      continue;
    }

    signed.set(file.path, data.signedUrl);
  }

  return signed;
}

export async function getRetentionPolicies(admin?: AdminClient) {
  const client = admin ?? (await createAdminClient());
  const defaults = defaultRetentionPolicies();

  const { error: upsertError } = await client.from('storage_retention_policies').upsert(
    defaults.map((policy) => ({
      bucket: policy.bucket,
      max_age_days: policy.max_age_days,
      max_size_mb: policy.max_size_mb,
      auto_cleanup: policy.auto_cleanup,
      cleanup_schedule: policy.cleanup_schedule,
      protect_premium: policy.protect_premium,
    })),
    { onConflict: 'bucket' },
  );

  if (upsertError) {
    if (isMissingTableError(upsertError, 'storage_retention_policies')) {
      console.warn(
        '[StorageCleanup] storage_retention_policies table is missing. Returning default retention policies.',
      );
      return defaults;
    }

    throw new Error(upsertError.message);
  }

  const { data, error } = await client
    .from('storage_retention_policies')
    .select('*')
    .order('bucket', { ascending: true });

  if (error) {
    if (isMissingTableError(error, 'storage_retention_policies')) {
      console.warn(
        '[StorageCleanup] storage_retention_policies table is missing. Returning default retention policies.',
      );
      return defaults;
    }

    throw new Error(error.message);
  }

  const rows = (data ?? []) as RetentionRow[];
  const rowByBucket = new Map(rows.map((row) => [row.bucket, row]));

  return (['audio', 'voices', 'tmp'] as StorageBucket[]).map((bucket) => {
    const row = rowByBucket.get(bucket);
    if (!row) {
      const fallback = defaults.find((item) => item.bucket === bucket);
      if (!fallback) {
        throw new Error(`Missing fallback retention policy for ${bucket}.`);
      }
      return fallback;
    }

    return normalizeRetentionPolicy({
      bucket: row.bucket,
      max_age_days: row.max_age_days,
      max_size_mb: row.max_size_mb,
      auto_cleanup: row.auto_cleanup,
      cleanup_schedule: row.cleanup_schedule,
      protect_premium: row.protect_premium,
      updated_by: row.updated_by,
      updated_at: row.updated_at,
    });
  });
}

export async function updateRetentionPolicies(
  policies: Array<Omit<RetentionPolicy, 'updated_by' | 'updated_at'>>,
  adminUserId: string,
  admin?: AdminClient,
) {
  const client = admin ?? (await createAdminClient());

  for (const policy of policies) {
    const update: RetentionUpdate = {
      max_age_days: policy.max_age_days,
      max_size_mb: policy.max_size_mb,
      auto_cleanup: policy.auto_cleanup,
      cleanup_schedule: policy.cleanup_schedule,
      protect_premium: policy.protect_premium,
      updated_by: adminUserId,
      updated_at: new Date().toISOString(),
    };

    const { error } = await client
      .from('storage_retention_policies')
      .update(update)
      .eq('bucket', policy.bucket);

    if (error) {
      if (isMissingTableError(error, 'storage_retention_policies')) {
        throw schemaDependencyError('storage_retention_policies', 'update retention policies');
      }

      throw new Error(error.message);
    }
  }

  return getRetentionPolicies(client);
}

export async function getStorageDashboardData(admin?: AdminClient): Promise<{
  buckets: StorageBucketUsage[];
  total_size_bytes: number;
  total_limit_mb: number;
  total_usage_pct: number;
  trend: StorageTrendPoint[];
  warnings: string[];
}> {
  const client = admin ?? (await createAdminClient());
  const warnings: string[] = [];

  const limits = storageBucketMap();

  const [audioResult, voicesFiles, tmpFiles, voiceProfilesResult] = await Promise.all([
    client
      .from('audio_files')
      .select('id, storage_path, file_size_bytes, created_at, user_id')
      .order('created_at', { ascending: true }),
    listBucketObjectsRecursive(client, 'voices'),
    listBucketObjectsRecursive(client, 'tmp'),
    client.from('voice_profiles').select('sample_storage_path').neq('status', 'failed'),
  ]);

  let audioRows = (audioResult.data ?? []) as Array<{
    id: string;
    storage_path: string;
    file_size_bytes: number | null;
    created_at: string;
    user_id: string;
  }>;

  if (audioResult.error) {
    if (isMissingTableError(audioResult.error, 'audio_files')) {
      warnings.push(
        'Storage metadata table public.audio_files is missing. Audio usage is reported as 0.',
      );
      audioRows = [];
    } else {
      throw new Error(audioResult.error.message);
    }
  }

  let voiceProfiles = voiceProfilesResult.data ?? [];
  if (voiceProfilesResult.error) {
    if (isMissingTableError(voiceProfilesResult.error, 'voice_profiles')) {
      warnings.push(
        'Voice profile table public.voice_profiles is missing. Voice profile counts are reported as 0.',
      );
      voiceProfiles = [];
    } else {
      throw new Error(voiceProfilesResult.error.message);
    }
  }

  const audioFiles: StorageObjectRecord[] = audioRows.map((row) => ({
    bucket: 'audio',
    path: row.storage_path,
    filename: row.storage_path.split('/').pop() ?? row.storage_path,
    size_bytes: Math.max(0, row.file_size_bytes ?? 0),
    created_at: row.created_at,
    updated_at: row.created_at,
    owner_user_id: row.user_id,
    file_type: fileTypeFromName(row.storage_path),
  }));

  const voicesUsage = computeUsage(
    'voices',
    limits.get('voices')?.label ?? 'Voices',
    limits.get('voices')?.max_size_mb ?? 150,
    voicesFiles,
  );

  const tmpUsage = computeUsage(
    'tmp',
    limits.get('tmp')?.label ?? 'Temp',
    limits.get('tmp')?.max_size_mb ?? 100,
    tmpFiles,
  );

  const audioUsage = computeUsage(
    'audio',
    limits.get('audio')?.label ?? 'Audio',
    limits.get('audio')?.max_size_mb ?? 400,
    audioFiles,
  );

  const buckets: StorageBucketUsage[] = [
    {
      ...audioUsage,
      profile_count: null,
    },
    {
      ...voicesUsage,
      profile_count: voiceProfiles.filter((profile) => profile.sample_storage_path !== null).length,
    },
    {
      ...tmpUsage,
      profile_count: null,
    },
  ];

  const totalSizeBytes = buckets.reduce((sum, bucket) => sum + bucket.total_size_bytes, 0);
  const totalLimitMb = buckets.reduce((sum, bucket) => sum + bucket.max_size_mb, 0);
  const totalUsagePct =
    totalLimitMb > 0 ? roundTo((totalSizeBytes / (totalLimitMb * 1024 * 1024)) * 100, 2) : 0;

  const dates = trendDates(30);

  const trend = dates.map((date) => {
    const audioBytes = cumulativeSizeByDate(audioFiles, date);
    const voicesBytes = cumulativeSizeByDate(voicesFiles, date);
    const tmpBytes = cumulativeSizeByDate(tmpFiles, date);

    return {
      date: date.toISOString().slice(0, 10),
      audio_size_mb: roundTo(audioBytes / 1024 / 1024, 2),
      voices_size_mb: roundTo(voicesBytes / 1024 / 1024, 2),
      tmp_size_mb: roundTo(tmpBytes / 1024 / 1024, 2),
      total_size_mb: roundTo((audioBytes + voicesBytes + tmpBytes) / 1024 / 1024, 2),
    };
  });

  return {
    buckets,
    total_size_bytes: totalSizeBytes,
    total_limit_mb: totalLimitMb,
    total_usage_pct: totalUsagePct,
    trend,
    warnings,
  };
}

export async function getBucketFilePage(
  bucket: StorageBucket,
  params: FileListParams,
  admin?: AdminClient,
): Promise<{
  items: StorageFileItem[];
  pagination: StorageFilePagination;
}> {
  const client = admin ?? (await createAdminClient());
  const policies = await getRetentionPolicies(client);
  const policyByBucket = new Map(policies.map((policy) => [policy.bucket, policy]));
  const policy = policyByBucket.get(bucket);

  if (!policy) {
    throw new Error(`Missing retention policy for bucket ${bucket}.`);
  }

  let files: StorageFileItem[] = [];

  if (bucket === 'audio') {
    const { data, error } = await client
      .from('audio_files')
      .select('id, user_id, storage_path, format, file_size_bytes, created_at, expires_at')
      .order('created_at', { ascending: false });

    if (error) {
      if (isMissingTableError(error, 'audio_files')) {
        console.warn(
          '[StorageCleanup] audio_files table is missing. Returning empty audio bucket listing.',
        );
      } else {
        throw new Error(error.message);
      }
    } else {
      const rows = (data ?? []) as AudioFileRow[];
      const userIds = [...new Set(rows.map((row) => row.user_id))];
      const profileMap = await getProfileDisplayMap(client, userIds);

      files = rows.map((row) => ({
        bucket,
        path: row.storage_path,
        filename: row.storage_path.split('/').pop() ?? row.storage_path,
        owner_user_id: row.user_id,
        owner_display_name: profileMap.get(row.user_id) ?? null,
        file_type: row.format,
        size_bytes: Math.max(0, row.file_size_bytes ?? 0),
        created_at: row.created_at,
        updated_at: row.created_at,
        expires_at: row.expires_at,
        signed_url: null,
        can_preview: hasPreviewSupport(row.format),
      }));
    }
  } else {
    const objects = await listBucketObjectsRecursive(client, bucket);
    const userIds = [
      ...new Set(objects.map((item) => item.owner_user_id).filter(Boolean) as string[]),
    ];
    const profileMap = await getProfileDisplayMap(client, userIds);

    files = objects.map((object) => ({
      bucket,
      path: object.path,
      filename: object.filename,
      owner_user_id: object.owner_user_id,
      owner_display_name: object.owner_user_id
        ? (profileMap.get(object.owner_user_id) ?? null)
        : null,
      file_type: object.file_type,
      size_bytes: object.size_bytes,
      created_at: object.created_at,
      updated_at: object.updated_at,
      expires_at: retentionExpiresAt(object.created_at, policy),
      signed_url: null,
      can_preview: hasPreviewSupport(object.file_type),
    }));
  }

  const normalizedSearch = params.search.trim().toLowerCase();
  const normalizedType = params.fileType?.trim().toLowerCase() ?? null;

  const filtered = files.filter((file) => {
    if (normalizedSearch) {
      const haystack = `${file.filename} ${file.path}`.toLowerCase();
      if (!haystack.includes(normalizedSearch)) return false;
    }

    if (params.user && file.owner_user_id !== params.user) {
      return false;
    }

    if (normalizedType && file.file_type.toLowerCase() !== normalizedType) {
      return false;
    }

    if (!inDateRange(file.created_at, params.from, params.to)) {
      return false;
    }

    return true;
  });

  const sorted = [...filtered].sort((a, b) => compareFiles(a, b, params.sort, params.order));

  const totalItems = sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / params.limit));
  const page = Math.min(Math.max(1, params.page), totalPages);
  const start = (page - 1) * params.limit;
  const paged = sorted.slice(start, start + params.limit);

  const signedMap = await mapSignedUrls(client, paged);

  const items = paged.map((item) => ({
    ...item,
    signed_url: signedMap.get(item.path) ?? null,
  }));

  return {
    items,
    pagination: {
      page,
      limit: params.limit,
      total_items: totalItems,
      total_pages: totalPages,
      has_next: page < totalPages,
      has_prev: page > 1,
    },
  };
}

function candidateReason(
  file: StorageObjectRecord,
  now: Date,
  policy: RetentionPolicy,
  premiumUsers: Set<string>,
  emergency: boolean,
) {
  if (emergency) return 'emergency';

  const createdAt = parseDateSafe(file.created_at);
  if (!createdAt) return null;

  const ownerPremium = Boolean(file.owner_user_id && premiumUsers.has(file.owner_user_id));
  const multiplier = ownerPremium && policy.protect_premium ? 2 : 1;

  if (policy.max_age_days > 0) {
    const ageMs = now.getTime() - createdAt.getTime();
    const thresholdMs = policy.max_age_days * multiplier * DAY_MS;
    if (ageMs >= thresholdMs) return 'retention_age';
    return null;
  }

  if (file.bucket === 'voices') {
    return 'orphan_voice_file';
  }

  return null;
}

async function collectCleanupContext(admin: AdminClient) {
  const [activeUsers, premiumUsers, protectedVoicePaths] = await Promise.all([
    getActiveJobUserSet(admin),
    getPremiumUserSet(admin),
    getProtectedVoiceSamplePaths(admin),
  ]);

  return {
    activeUsers,
    premiumUsers,
    protectedVoicePaths,
  };
}

function includeSizePressureCandidates(
  allFiles: StorageObjectRecord[],
  selectedPaths: Set<string>,
  currentBytes: number,
  maxSizeBytes: number,
) {
  if (currentBytes <= maxSizeBytes) {
    return selectedPaths;
  }

  const remaining = [...allFiles]
    .filter((file) => !selectedPaths.has(file.path))
    .sort((a, b) => {
      const aCreated = parseDateSafe(a.created_at)?.getTime() ?? 0;
      const bCreated = parseDateSafe(b.created_at)?.getTime() ?? 0;
      return aCreated - bCreated;
    });

  let projectedBytes = currentBytes;

  for (const file of remaining) {
    if (projectedBytes <= maxSizeBytes) break;

    selectedPaths.add(file.path);
    projectedBytes -= Math.max(0, file.size_bytes);
  }

  return selectedPaths;
}

export async function previewBucketCleanup(
  bucket: StorageBucket,
  options: CleanupOptions,
  admin?: AdminClient,
): Promise<CleanupPreview> {
  const client = admin ?? (await createAdminClient());
  const now = new Date();

  const policies = await getRetentionPolicies(client);
  const policy = policies.find((item) => item.bucket === bucket);

  if (!policy) {
    throw new Error(`Missing retention policy for bucket ${bucket}.`);
  }

  let files: StorageObjectRecord[] = [];
  if (bucket === 'audio') {
    const { data, error } = await client
      .from('audio_files')
      .select('id, user_id, storage_path, format, file_size_bytes, created_at, expires_at');

    if (error) {
      if (isMissingTableError(error, 'audio_files')) {
        console.warn(
          '[StorageCleanup] audio_files table is missing. Cleanup preview has no audio candidates.',
        );
      } else {
        throw new Error(error.message);
      }
    } else {
      const rows = (data ?? []) as AudioFileRow[];
      files = rows.map((row) => ({
        bucket,
        path: row.storage_path,
        filename: row.storage_path.split('/').pop() ?? row.storage_path,
        size_bytes: Math.max(0, row.file_size_bytes ?? 0),
        created_at: row.created_at,
        updated_at: row.created_at,
        owner_user_id: row.user_id,
        file_type: row.format,
      }));
    }
  } else {
    files = await listBucketObjectsRecursive(client, bucket);
  }

  const currentBytes = files.reduce((sum, file) => sum + Math.max(0, file.size_bytes), 0);
  const maxSizeBytes = policy.max_size_mb * 1024 * 1024;

  const { activeUsers, premiumUsers, protectedVoicePaths } = await collectCleanupContext(client);

  const protectedPaths = new Set<string>();
  const candidatesByPath = new Map<
    string,
    { size_bytes: number; created_at: string | null; reason: string }
  >();

  for (const file of files) {
    if (activeUsers.has(file.owner_user_id ?? '')) {
      protectedPaths.add(file.path);
      continue;
    }

    if (bucket === 'voices' && protectedVoicePaths.has(file.path)) {
      protectedPaths.add(file.path);
      continue;
    }

    const reason = candidateReason(file, now, policy, premiumUsers, options.emergency);
    if (!reason) continue;

    candidatesByPath.set(file.path, {
      size_bytes: file.size_bytes,
      created_at: file.created_at,
      reason,
    });
  }

  const unprotectedFiles = files.filter((file) => !protectedPaths.has(file.path));

  const selectedPaths = includeSizePressureCandidates(
    unprotectedFiles,
    new Set(candidatesByPath.keys()),
    currentBytes,
    maxSizeBytes,
  );

  const selectedCandidates = [...selectedPaths]
    .map((path) => {
      const existing = candidatesByPath.get(path);
      if (existing) {
        return {
          path,
          size_bytes: existing.size_bytes,
          created_at: existing.created_at,
          reason: existing.reason,
        };
      }

      const file = unprotectedFiles.find((item) => item.path === path);
      if (!file) return null;

      return {
        path,
        size_bytes: file.size_bytes,
        created_at: file.created_at,
        reason: 'size_limit',
      };
    })
    .filter(
      (
        candidate,
      ): candidate is {
        path: string;
        size_bytes: number;
        created_at: string | null;
        reason: string;
      } => Boolean(candidate),
    );

  const eligibleSize = selectedCandidates.reduce((sum, candidate) => sum + candidate.size_bytes, 0);

  const protectedSize = files
    .filter((file) => protectedPaths.has(file.path))
    .reduce((sum, file) => sum + file.size_bytes, 0);

  return {
    bucket,
    policy,
    eligible_count: selectedCandidates.length,
    eligible_size_bytes: eligibleSize,
    protected_count: protectedPaths.size,
    protected_size_bytes: protectedSize,
    candidates: selectedCandidates
      .sort((a, b) => {
        const aTime = parseDateSafe(a.created_at)?.getTime() ?? 0;
        const bTime = parseDateSafe(b.created_at)?.getTime() ?? 0;
        return aTime - bTime;
      })
      .slice(0, 100),
  };
}

export async function executeBucketCleanup(
  bucket: StorageBucket,
  options: CleanupOptions,
  admin?: AdminClient,
): Promise<CleanupExecutionResult> {
  const client = admin ?? (await createAdminClient());

  await assertRetentionPoliciesTableAvailable(client, 'execute storage cleanup');
  if (bucket === 'audio') {
    await assertAudioFilesTableAvailable(client, 'execute audio cleanup');
  }

  const preview = await previewBucketCleanup(bucket, options, client);
  const paths = preview.candidates.map((candidate) => candidate.path);

  if (paths.length === 0) {
    return {
      bucket,
      deleted_count: 0,
      deleted_size_bytes: 0,
      failed_paths: [],
      executed_at: new Date().toISOString(),
    };
  }

  const failedPaths: string[] = [];
  const deletedPaths: string[] = [];

  for (let index = 0; index < paths.length; index += CLEANUP_BATCH_SIZE) {
    const batch = paths.slice(index, index + CLEANUP_BATCH_SIZE);

    const { error } = await client.storage.from(bucket).remove(batch);

    if (error) {
      failedPaths.push(...batch);
      continue;
    }

    deletedPaths.push(...batch);
  }

  if (bucket === 'audio' && deletedPaths.length > 0) {
    const { error } = await client.from('audio_files').delete().in('storage_path', deletedPaths);
    if (error) {
      if (isMissingTableError(error, 'audio_files')) {
        throw schemaDependencyError('audio_files', 'finalize audio cleanup');
      }

      throw new Error(error.message);
    }
  }

  const deletedPathSet = new Set(deletedPaths);
  const deletedSize = preview.candidates
    .filter((candidate) => deletedPathSet.has(candidate.path))
    .reduce((sum, candidate) => sum + candidate.size_bytes, 0);

  return {
    bucket,
    deleted_count: deletedPaths.length,
    deleted_size_bytes: deletedSize,
    failed_paths: failedPaths,
    executed_at: new Date().toISOString(),
  };
}

export async function deleteStorageFile(bucket: StorageBucket, path: string, admin?: AdminClient) {
  const client = admin ?? (await createAdminClient());
  const normalizedPath = path.trim();

  if (!normalizedPath) {
    throw new Error('File path is required.');
  }

  if (bucket === 'audio') {
    await assertAudioFilesTableAvailable(client, 'delete audio file');
  }

  const { activeUsers, protectedVoicePaths } = await collectCleanupContext(client);

  const ownerUserId = parseOwnerFromPath(normalizedPath);
  if (ownerUserId && activeUsers.has(ownerUserId)) {
    return {
      deleted: false,
      reason: 'File belongs to user with active TTS jobs.',
    };
  }

  if (bucket === 'voices' && protectedVoicePaths.has(normalizedPath)) {
    return {
      deleted: false,
      reason: 'File is linked to an active voice profile.',
    };
  }

  const { error } = await client.storage.from(bucket).remove([normalizedPath]);
  if (error) {
    throw new Error(error.message);
  }

  if (bucket === 'audio') {
    const { error } = await client.from('audio_files').delete().eq('storage_path', normalizedPath);
    if (error) {
      if (isMissingTableError(error, 'audio_files')) {
        throw schemaDependencyError('audio_files', 'delete audio metadata');
      }

      throw new Error(error.message);
    }
  }

  return {
    deleted: true,
    reason: null,
  };
}
