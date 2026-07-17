'use client';

import { AlertTriangle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export interface PlanChangeItem {
  label: string;
  before: string;
  after: string;
}

interface ChangePreviewProps {
  open: boolean;
  planName: string;
  affectedSubscribers: number;
  changes: PlanChangeItem[];
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function ChangePreview({
  open,
  planName,
  affectedSubscribers,
  changes,
  isSubmitting,
  onCancel,
  onConfirm,
}: ChangePreviewProps) {
  if (!open) return null;

  return (
    <div className="bg-foreground/30 fixed inset-0 z-50 flex items-center justify-center px-4 py-8 backdrop-blur-sm">
      <Card className="max-h-[90vh] w-full max-w-3xl overflow-y-auto p-6">
        <div className="mb-4 flex items-start gap-2">
          <AlertTriangle className="text-warning mt-0.5 h-5 w-5" />
          <div>
            <h3 className="text-h3">Review Changes for {planName}</h3>
            <p className="text-body-sm text-foreground-muted mt-1">
              This update affects {formatCount(affectedSubscribers)} active subscribers. Changes are
              audit logged before becoming effective.
            </p>
          </div>
        </div>

        <div className="border-border overflow-hidden rounded-md border">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-surface-elevated/50 border-border border-b">
                <th className="text-body-sm px-4 py-3 text-left font-semibold">Field</th>
                <th className="text-body-sm px-4 py-3 text-left font-semibold">Current</th>
                <th className="text-body-sm px-4 py-3 text-left font-semibold">Proposed</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((change) => (
                <tr key={change.label} className="border-border border-b last:border-b-0">
                  <td className="text-body-sm px-4 py-3 font-medium">{change.label}</td>
                  <td className="text-body-sm text-foreground-muted px-4 py-3">{change.before}</td>
                  <td className="text-body-sm px-4 py-3 font-semibold">{change.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onConfirm} disabled={isSubmitting}>
            {isSubmitting ? 'Applying Changes...' : 'Confirm and Apply'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
