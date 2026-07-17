'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Database, HardDrive, RefreshCw } from 'lucide-react';

import { BucketUsageCard } from '@/components/admin/bucket-usage-card';
import { CleanupPreviewCard } from '@/components/admin/cleanup-preview';
import { FileBrowser, type StorageFileBrowserFilters } from '@/components/admin/file-browser';
import { RetentionConfig, type EditableRetentionPolicy } from '@/components/admin/retention-config';
import { StorageTrendChart } from '@/components/admin/storage-trend-chart';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type {
  CleanupPreview,
  RetentionPolicy,
  StorageBucket,
  StorageBucketUsage,
  StorageFileItem,
  StorageFilePagination,
  StorageTrendPoint,
} from '@/types/storage-management';

interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: { code: string; message: string };
}

interface StorageDashboardPayload {
  buckets: StorageBucketUsage[];
  total_size_bytes: number;
  total_limit_mb: number;
  total_usage_pct: number;
  trend: StorageTrendPoint[];
  retention_policies: RetentionPolicy[];
  generated_at: string;
}

interface RetentionPayload {
  policies: RetentionPolicy[];
  generated_at?: string;
  updated_at?: string;
}

interface BucketListingPayload {
  bucket: StorageBucket;
  items: StorageFileItem[];
  pagination: StorageFilePagination;
}

interface CleanupPayload extends CleanupPreview {
  generated_at?: string;
}

const DEFAULT_FILTERS: StorageFileBrowserFilters = {
  search: '',
  user: '',
  fileType: '',
  from: '',
  to: '',
  sort: 'created',
  order: 'desc',
};

function formatSizeMb(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function toEditablePolicies(policies: RetentionPolicy[]): EditableRetentionPolicy[] {
  return [...policies]
    .map((policy) => ({
      bucket: policy.bucket,
      max_age_days: policy.max_age_days,
      max_size_mb: policy.max_size_mb,
      auto_cleanup: policy.auto_cleanup,
      cleanup_schedule: policy.cleanup_schedule,
      protect_premium: policy.protect_premium,
    }))
    .sort((a, b) => {
      const order: Record<StorageBucket, number> = { audio: 0, voices: 1, tmp: 2 };
      return order[a.bucket] - order[b.bucket];
    });
}

function sortEditablePolicies(policies: EditableRetentionPolicy[]) {
  return [...policies].sort((a, b) => {
    const order: Record<StorageBucket, number> = { audio: 0, voices: 1, tmp: 2 };
    return order[a.bucket] - order[b.bucket];
  });
}

function buildFileQuery(page: number, filters: StorageFileBrowserFilters) {
  const query = new URLSearchParams({
    page: String(page),
    limit: '50',
    sort: filters.sort,
    order: filters.order,
  });

  if (filters.search.trim()) query.set('search', filters.search.trim());
  if (filters.user.trim()) query.set('user', filters.user.trim());
  if (filters.fileType.trim()) query.set('file_type', filters.fileType.trim());
  if (filters.from.trim()) query.set('from', filters.from.trim());
  if (filters.to.trim()) query.set('to', filters.to.trim());

  return query.toString();
}

async function readApiResponse<T>(response: Response): Promise<T> {
  const body: ApiResponse<T> = await response.json();

  if (!response.ok || !body.success) {
    throw new Error(body.error?.message ?? 'Request failed.');
  }

  return body.data;
}

export default function AdminStoragePage() {
  const [selectedBucket, setSelectedBucket] = useState<StorageBucket>('audio');

  const [buckets, setBuckets] = useState<StorageBucketUsage[]>([]);
  const [trend, setTrend] = useState<StorageTrendPoint[]>([]);
  const [policyDraft, setPolicyDraft] = useState<EditableRetentionPolicy[]>([]);
  const [policyBaseline, setPolicyBaseline] = useState('[]');
  const [totalSizeBytes, setTotalSizeBytes] = useState(0);
  const [totalLimitMb, setTotalLimitMb] = useState(0);
  const [totalUsagePct, setTotalUsagePct] = useState(0);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [isLoadingDashboard, setIsLoadingDashboard] = useState(true);

  const [fileFilters, setFileFilters] = useState<StorageFileBrowserFilters>(DEFAULT_FILTERS);
  const [appliedFileFilters, setAppliedFileFilters] =
    useState<StorageFileBrowserFilters>(DEFAULT_FILTERS);
  const [filePage, setFilePage] = useState(1);
  const [files, setFiles] = useState<StorageFileItem[]>([]);
  const [pagination, setPagination] = useState<StorageFilePagination | null>(null);
  const [isLoadingFiles, setIsLoadingFiles] = useState(true);
  const [deletingPath, setDeletingPath] = useState<string | null>(null);

  const [cleanupPreview, setCleanupPreview] = useState<CleanupPreview | null>(null);
  const [isLoadingCleanup, setIsLoadingCleanup] = useState(true);
  const [isRunningCleanup, setIsRunningCleanup] = useState(false);

  const [isSavingPolicies, setIsSavingPolicies] = useState(false);

  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [filesError, setFilesError] = useState<string | null>(null);
  const [cleanupError, setCleanupError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    setIsLoadingDashboard((prev) => (buckets.length === 0 ? true : prev));

    try {
      const response = await fetch('/api/admin/storage', {
        method: 'GET',
        cache: 'no-store',
      });

      const payload = await readApiResponse<StorageDashboardPayload>(response);

      setBuckets(payload.buckets);
      setTrend(payload.trend);

      const editablePolicies = toEditablePolicies(payload.retention_policies);
      setPolicyDraft(editablePolicies);
      setPolicyBaseline(JSON.stringify(editablePolicies));

      setTotalSizeBytes(payload.total_size_bytes);
      setTotalLimitMb(payload.total_limit_mb);
      setTotalUsagePct(payload.total_usage_pct);
      setGeneratedAt(payload.generated_at);
      setDashboardError(null);
      setActionError(null);
    } catch (error) {
      setDashboardError(
        error instanceof Error ? error.message : 'Failed to load storage dashboard data.',
      );
    } finally {
      setIsLoadingDashboard(false);
    }
  }, [buckets.length]);

  const fetchFiles = useCallback(
    async (bucket: StorageBucket, page: number) => {
      setIsLoadingFiles(true);

      try {
        const query = buildFileQuery(page, appliedFileFilters);
        const response = await fetch(`/api/admin/storage/${bucket}?${query}`, {
          method: 'GET',
          cache: 'no-store',
        });

        const payload = await readApiResponse<BucketListingPayload>(response);

        setFiles(payload.items);
        setPagination(payload.pagination);
        setFilesError(null);
        setActionError(null);
      } catch (error) {
        setFilesError(error instanceof Error ? error.message : 'Failed to load bucket files.');
        setFiles([]);
        setPagination(null);
      } finally {
        setIsLoadingFiles(false);
      }
    },
    [appliedFileFilters],
  );

  const fetchCleanupPreview = useCallback(async (bucket: StorageBucket) => {
    setIsLoadingCleanup(true);

    try {
      const response = await fetch(`/api/admin/storage/${bucket}/cleanup`, {
        method: 'GET',
        cache: 'no-store',
      });

      const payload = await readApiResponse<CleanupPayload>(response);

      setCleanupPreview(payload);
      setCleanupError(null);
      setActionError(null);
    } catch (error) {
      setCleanupError(error instanceof Error ? error.message : 'Failed to load cleanup preview.');
      setCleanupPreview(null);
    } finally {
      setIsLoadingCleanup(false);
    }
  }, []);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    void fetchFiles(selectedBucket, filePage);
  }, [fetchFiles, filePage, selectedBucket]);

  useEffect(() => {
    void fetchCleanupPreview(selectedBucket);
  }, [fetchCleanupPreview, selectedBucket]);

  const onBucketChange = (bucket: StorageBucket) => {
    setSelectedBucket(bucket);
    setFilePage(1);
  };

  const onApplyFilters = () => {
    setAppliedFileFilters(fileFilters);
    setFilePage(1);
  };

  const onSavePolicies = useCallback(async () => {
    setIsSavingPolicies(true);

    try {
      const response = await fetch('/api/admin/storage/retention', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ policies: policyDraft }),
      });

      const payload = await readApiResponse<RetentionPayload>(response);
      const editablePolicies = toEditablePolicies(payload.policies);
      setPolicyDraft(editablePolicies);
      setPolicyBaseline(JSON.stringify(editablePolicies));
      setActionError(null);
      await Promise.all([
        fetchDashboard(),
        fetchCleanupPreview(selectedBucket),
        fetchFiles(selectedBucket, filePage),
      ]);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Failed to save retention policies.');
    } finally {
      setIsSavingPolicies(false);
    }
  }, [fetchCleanupPreview, fetchDashboard, fetchFiles, filePage, policyDraft, selectedBucket]);

  const onDeleteFile = useCallback(
    async (path: string) => {
      const confirmed = window.confirm(`Delete file ${path}? This action cannot be undone.`);
      if (!confirmed) return;

      setDeletingPath(path);

      try {
        const response = await fetch(`/api/admin/storage/${selectedBucket}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path }),
        });

        await readApiResponse<{ deleted: boolean }>(response);
        setActionError(null);
        await Promise.all([
          fetchDashboard(),
          fetchFiles(selectedBucket, filePage),
          fetchCleanupPreview(selectedBucket),
        ]);
      } catch (error) {
        setActionError(error instanceof Error ? error.message : 'Failed to delete file.');
      } finally {
        setDeletingPath(null);
      }
    },
    [fetchCleanupPreview, fetchDashboard, fetchFiles, filePage, selectedBucket],
  );

  const onRunCleanup = useCallback(
    async (emergency: boolean) => {
      const prompt = emergency
        ? 'Run emergency cleanup for /tmp/? This can delete all temp files.'
        : `Run cleanup for /${selectedBucket}/ based on current retention rules?`;

      const confirmed = window.confirm(prompt);
      if (!confirmed) return;

      setIsRunningCleanup(true);

      try {
        const response = await fetch(`/api/admin/storage/${selectedBucket}/cleanup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emergency }),
        });

        await readApiResponse(response);
        setActionError(null);
        await Promise.all([
          fetchDashboard(),
          fetchFiles(selectedBucket, filePage),
          fetchCleanupPreview(selectedBucket),
        ]);
      } catch (error) {
        setActionError(error instanceof Error ? error.message : 'Failed to execute cleanup.');
      } finally {
        setIsRunningCleanup(false);
      }
    },
    [fetchCleanupPreview, fetchDashboard, fetchFiles, filePage, selectedBucket],
  );

  const sortedBuckets = useMemo(
    () =>
      [...buckets].sort((a, b) => {
        const order: Record<StorageBucket, number> = { audio: 0, voices: 1, tmp: 2 };
        return order[a.bucket] - order[b.bucket];
      }),
    [buckets],
  );

  const hasPolicyChanges = useMemo(
    () => JSON.stringify(sortEditablePolicies(policyDraft)) !== policyBaseline,
    [policyBaseline, policyDraft],
  );

  const onPolicyChange = useCallback(
    (bucket: StorageBucket, patch: Partial<EditableRetentionPolicy>) => {
      setPolicyDraft((current) =>
        current.map((policy) => (policy.bucket === bucket ? { ...policy, ...patch } : policy)),
      );
    },
    [],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 mb-1">Storage Management</h1>
          <p className="text-body-sm text-foreground-muted">
            Real-time bucket usage, retention policy controls, cleanup execution, and file audits.
          </p>
        </div>

        <Button
          size="sm"
          variant="ghost"
          onClick={() => void fetchDashboard()}
          disabled={isLoadingDashboard}
        >
          <RefreshCw className={`h-4 w-4 ${isLoadingDashboard ? 'animate-spin' : ''}`} />
          Refresh Dashboard
        </Button>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2">
            <div className="bg-primary/10 rounded-md p-2">
              <Database className="text-primary h-4 w-4" />
            </div>
            <div>
              <p className="text-caption text-foreground-muted">Total Usage</p>
              <p className="text-body-sm font-semibold">
                {formatSizeMb(totalSizeBytes)} / {totalLimitMb} MB ({totalUsagePct.toFixed(1)}%)
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2">
            <Badge
              variant={totalUsagePct >= 95 ? 'error' : totalUsagePct >= 80 ? 'warning' : 'success'}
            >
              {totalUsagePct >= 95
                ? 'Critical Pressure'
                : totalUsagePct >= 80
                  ? 'High Pressure'
                  : 'Healthy'}
            </Badge>
            <span className="text-caption text-foreground-muted">
              {generatedAt ? `Generated ${new Date(generatedAt).toLocaleString('en-US')}` : '--'}
            </span>
          </div>
        </div>
      </Card>

      {dashboardError ? (
        <Card className="border-error/30 bg-error/5 p-4">
          <p className="text-body-sm text-error">{dashboardError}</p>
        </Card>
      ) : null}

      {actionError ? (
        <Card className="border-warning/30 bg-warning/10 p-4">
          <p className="text-body-sm text-warning">{actionError}</p>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {sortedBuckets.map((usage) => (
          <BucketUsageCard key={usage.bucket} usage={usage} />
        ))}
      </div>

      <StorageTrendChart points={trend} />

      <RetentionConfig
        policies={policyDraft}
        hasChanges={hasPolicyChanges}
        isSaving={isSavingPolicies}
        onPolicyChange={onPolicyChange}
        onSave={() => void onSavePolicies()}
      />

      <Card className="space-y-3 p-4">
        <div className="inline-flex items-center gap-2">
          <HardDrive className="text-primary h-4 w-4" />
          <h3 className="text-h4">Bucket Controls</h3>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={selectedBucket === 'audio' ? 'primary' : 'ghost'}
            onClick={() => onBucketChange('audio')}
          >
            /audio/
          </Button>
          <Button
            size="sm"
            variant={selectedBucket === 'voices' ? 'primary' : 'ghost'}
            onClick={() => onBucketChange('voices')}
          >
            /voices/
          </Button>
          <Button
            size="sm"
            variant={selectedBucket === 'tmp' ? 'primary' : 'ghost'}
            onClick={() => onBucketChange('tmp')}
          >
            /tmp/
          </Button>
        </div>
      </Card>

      <CleanupPreviewCard
        bucket={selectedBucket}
        preview={cleanupPreview}
        loading={isLoadingCleanup}
        running={isRunningCleanup}
        error={cleanupError}
        onRefresh={() => void fetchCleanupPreview(selectedBucket)}
        onRun={(emergency) => void onRunCleanup(emergency)}
      />

      <FileBrowser
        bucket={selectedBucket}
        items={files}
        pagination={pagination}
        filters={fileFilters}
        loading={isLoadingFiles}
        error={filesError}
        deletingPath={deletingPath}
        onFiltersChange={(patch) => setFileFilters((current) => ({ ...current, ...patch }))}
        onApplyFilters={onApplyFilters}
        onPageChange={setFilePage}
        onRefresh={() => void fetchFiles(selectedBucket, filePage)}
        onDelete={(path) => void onDeleteFile(path)}
      />
    </div>
  );
}
