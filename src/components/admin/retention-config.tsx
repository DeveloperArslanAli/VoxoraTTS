'use client';

import { Save } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { RetentionPolicy } from '@/types/storage-management';

export type EditableRetentionPolicy = Omit<RetentionPolicy, 'updated_by' | 'updated_at'>;

interface RetentionConfigProps {
  policies: EditableRetentionPolicy[];
  hasChanges: boolean;
  isSaving: boolean;
  onPolicyChange: (
    bucket: RetentionPolicy['bucket'],
    patch: Partial<EditableRetentionPolicy>,
  ) => void;
  onSave: () => void;
}

const BUCKET_ORDER: Record<RetentionPolicy['bucket'], number> = {
  audio: 0,
  voices: 1,
  tmp: 2,
};

function sortedPolicies(policies: EditableRetentionPolicy[]) {
  return [...policies].sort((a, b) => BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket]);
}

export function RetentionConfig({
  policies,
  hasChanges,
  isSaving,
  onPolicyChange,
  onSave,
}: RetentionConfigProps) {
  const sorted = sortedPolicies(policies);

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-h4">Retention Policies</h3>
          <p className="text-caption text-foreground-muted mt-1">
            Configure max file age, bucket limits, schedules, and premium retention overrides.
          </p>
        </div>

        <Button
          size="sm"
          variant="secondary"
          disabled={!hasChanges || isSaving || sorted.length === 0}
          onClick={onSave}
        >
          <Save className="h-4 w-4" />
          Save Policies
        </Button>
      </div>

      <div className="space-y-3">
        {sorted.map((policy) => (
          <div
            key={policy.bucket}
            className="border-border bg-surface-elevated rounded-md border p-4"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h4 className="text-body font-semibold uppercase">/{policy.bucket}/</h4>
              <p className="text-caption text-foreground-muted">
                {policy.bucket === 'voices' && policy.max_age_days === 0
                  ? 'While active'
                  : `Max age: ${policy.max_age_days} day(s)`}
              </p>
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              <label className="text-body-sm space-y-1">
                <span className="text-foreground-muted">Max Age (days)</span>
                <input
                  type="number"
                  min={0}
                  max={3650}
                  value={policy.max_age_days}
                  onChange={(event) =>
                    onPolicyChange(policy.bucket, {
                      max_age_days: Math.max(0, Number(event.target.value) || 0),
                    })
                  }
                  className="border-border bg-surface-card h-10 w-full rounded-md border px-3"
                />
              </label>

              <label className="text-body-sm space-y-1">
                <span className="text-foreground-muted">Max Size (MB)</span>
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={policy.max_size_mb}
                  onChange={(event) =>
                    onPolicyChange(policy.bucket, {
                      max_size_mb: Math.max(1, Number(event.target.value) || 1),
                    })
                  }
                  className="border-border bg-surface-card h-10 w-full rounded-md border px-3"
                />
              </label>

              <label className="text-body-sm space-y-1">
                <span className="text-foreground-muted">Cleanup Schedule</span>
                <select
                  value={policy.cleanup_schedule}
                  onChange={(event) =>
                    onPolicyChange(policy.bucket, {
                      cleanup_schedule: event.target
                        .value as EditableRetentionPolicy['cleanup_schedule'],
                    })
                  }
                  className="border-border bg-surface-card h-10 w-full rounded-md border px-3"
                >
                  <option value="hourly">Hourly</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="manual">Manual</option>
                </select>
              </label>
            </div>

            <div className="mt-3 flex flex-wrap gap-4">
              <label className="text-body-sm inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={policy.auto_cleanup}
                  onChange={(event) =>
                    onPolicyChange(policy.bucket, {
                      auto_cleanup: event.target.checked,
                    })
                  }
                  className="accent-primary h-4 w-4"
                />
                Auto Cleanup
              </label>

              <label className="text-body-sm inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={policy.protect_premium}
                  onChange={(event) =>
                    onPolicyChange(policy.bucket, {
                      protect_premium: event.target.checked,
                    })
                  }
                  className="accent-primary h-4 w-4"
                />
                Premium Users: 2x Retention
              </label>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
