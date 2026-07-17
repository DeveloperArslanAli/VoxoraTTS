'use client';

export interface FailoverFormValue {
  maxConsecutiveFailures: number;
  cooldownSeconds: number;
  autoRecovery: boolean;
}

interface FailoverConfigProps {
  value: FailoverFormValue;
  onChange: (next: FailoverFormValue) => void;
}

function toInt(value: number, fallback: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.floor(value);
}

export function FailoverConfig({ value, onChange }: FailoverConfigProps) {
  return (
    <div className="space-y-3">
      <p className="text-body-sm font-medium">Failover Rules</p>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1">
          <span className="text-caption text-foreground-muted">Max Consecutive Failures</span>
          <input
            type="number"
            min={1}
            max={20}
            value={value.maxConsecutiveFailures}
            onChange={(event) =>
              onChange({
                ...value,
                maxConsecutiveFailures: Math.min(
                  20,
                  Math.max(1, toInt(Number(event.target.value), 1)),
                ),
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
            value={value.cooldownSeconds}
            onChange={(event) =>
              onChange({
                ...value,
                cooldownSeconds: Math.min(300, Math.max(10, toInt(Number(event.target.value), 30))),
              })
            }
            className="border-border bg-surface-card h-10 w-full rounded-md border px-3 text-sm"
          />
        </label>
      </div>

      <label className="inline-flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={value.autoRecovery}
          onChange={(event) => onChange({ ...value, autoRecovery: event.target.checked })}
          className="border-border h-4 w-4 rounded"
        />
        Auto-recovery enabled
      </label>
    </div>
  );
}
