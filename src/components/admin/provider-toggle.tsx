'use client';

import { AlertTriangle } from 'lucide-react';

import { Badge } from '@/components/ui/badge';

interface ProviderToggleProps {
  enabled: boolean;
  onToggle: (next: boolean) => void;
  warning?: string | null;
}

export function ProviderToggle({ enabled, onToggle, warning }: ProviderToggleProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-body-sm font-medium">Provider Status</p>
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => onToggle(event.target.checked)}
            className="border-border h-4 w-4 rounded"
          />
          <Badge variant={enabled ? 'success' : 'default'}>
            {enabled ? 'Enabled' : 'Disabled'}
          </Badge>
        </label>
      </div>

      {warning ? (
        <p className="text-caption text-warning inline-flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5" />
          {warning}
        </p>
      ) : null}
    </div>
  );
}
