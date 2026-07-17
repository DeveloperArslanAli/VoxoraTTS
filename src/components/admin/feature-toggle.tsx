'use client';

import { cn } from '@/lib/utils';

interface FeatureToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function FeatureToggle({
  label,
  description,
  checked,
  disabled = false,
  onChange,
}: FeatureToggleProps) {
  return (
    <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-body-sm font-medium">{label}</p>
          {description ? (
            <p className="text-caption text-foreground-muted mt-0.5">{description}</p>
          ) : null}
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={checked}
          disabled={disabled}
          onClick={() => onChange(!checked)}
          className={cn(
            'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
            checked ? 'bg-primary' : 'bg-border',
            disabled && 'cursor-not-allowed opacity-60',
          )}
        >
          <span
            className={cn(
              'bg-surface-card inline-block h-5 w-5 rounded-full transition-transform',
              checked ? 'translate-x-5' : 'translate-x-1',
            )}
          />
        </button>
      </div>
    </div>
  );
}
