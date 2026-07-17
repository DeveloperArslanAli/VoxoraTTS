'use client';

import { Save } from 'lucide-react';

import { Button } from '@/components/ui/button';

export interface CircuitBreakerConfigValue {
  failureThreshold: number;
  cooldownPeriodMs: number;
  halfOpenMaxAttempts: number;
  monitorWindow: number;
}

interface BreakerConfigFormProps {
  value: CircuitBreakerConfigValue;
  isSaving?: boolean;
  isDirty?: boolean;
  disabled?: boolean;
  onChange: (next: CircuitBreakerConfigValue) => void;
  onSave: () => void;
}

function clampInt(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function BreakerConfigForm({
  value,
  isSaving = false,
  isDirty = false,
  disabled = false,
  onChange,
  onSave,
}: BreakerConfigFormProps) {
  const cooldownSeconds = Math.floor(value.cooldownPeriodMs / 1000);
  const monitorWindowSeconds = Math.floor(value.monitorWindow / 1000);

  return (
    <div className="border-border bg-surface-elevated/30 mt-4 rounded-md border p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-body-sm font-medium">Threshold Configuration</p>
        <Button
          variant="secondary"
          size="sm"
          onClick={onSave}
          disabled={disabled || isSaving || !isDirty}
        >
          <Save className="h-4 w-4" />
          Save Thresholds
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <label className="space-y-1">
          <span className="text-caption text-foreground-muted">Failure Threshold</span>
          <input
            type="number"
            min={1}
            max={20}
            value={value.failureThreshold}
            disabled={disabled || isSaving}
            onChange={(event) =>
              onChange({
                ...value,
                failureThreshold: clampInt(Number(event.target.value), 1, 20),
              })
            }
            className="border-border bg-surface-card h-10 w-full rounded-md border px-3 text-sm"
          />
        </label>

        <label className="space-y-1">
          <span className="text-caption text-foreground-muted">Cooldown (seconds)</span>
          <input
            type="number"
            min={10}
            max={300}
            value={cooldownSeconds}
            disabled={disabled || isSaving}
            onChange={(event) =>
              onChange({
                ...value,
                cooldownPeriodMs: clampInt(Number(event.target.value), 10, 300) * 1000,
              })
            }
            className="border-border bg-surface-card h-10 w-full rounded-md border px-3 text-sm"
          />
        </label>

        <label className="space-y-1">
          <span className="text-caption text-foreground-muted">Half-Open Attempts</span>
          <input
            type="number"
            min={1}
            max={5}
            value={value.halfOpenMaxAttempts}
            disabled={disabled || isSaving}
            onChange={(event) =>
              onChange({
                ...value,
                halfOpenMaxAttempts: clampInt(Number(event.target.value), 1, 5),
              })
            }
            className="border-border bg-surface-card h-10 w-full rounded-md border px-3 text-sm"
          />
        </label>

        <label className="space-y-1">
          <span className="text-caption text-foreground-muted">Monitor Window (seconds)</span>
          <input
            type="number"
            min={30}
            max={600}
            value={monitorWindowSeconds}
            disabled={disabled || isSaving}
            onChange={(event) =>
              onChange({
                ...value,
                monitorWindow: clampInt(Number(event.target.value), 30, 600) * 1000,
              })
            }
            className="border-border bg-surface-card h-10 w-full rounded-md border px-3 text-sm"
          />
        </label>
      </div>
    </div>
  );
}
