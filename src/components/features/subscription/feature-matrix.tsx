'use client';

import { Check, Minus } from 'lucide-react';

import { Card } from '@/components/ui/card';
import type { PlanSummary } from '@/types/subscription';

interface FeatureMatrixProps {
  plans: PlanSummary[];
}

interface FeatureRow {
  label: string;
  value: (plan: PlanSummary) => string | boolean;
}

const FEATURE_ROWS: FeatureRow[] = [
  { label: 'Text-to-Speech', value: (plan) => !!plan.features?.tts },
  {
    label: 'Monthly Tokens',
    value: (plan) => new Intl.NumberFormat('en-US').format(plan.monthly_tokens),
  },
  { label: 'Provider Quality', value: (plan) => plan.provider_quality },
  { label: 'Queue Priority', value: (plan) => plan.queue_priority },
];

function CellValue({ value }: { value: string | boolean }) {
  if (typeof value === 'boolean') {
    return value ? (
      <Check className="text-success mx-auto h-4 w-4" aria-label="Enabled" />
    ) : (
      <Minus className="text-foreground-muted mx-auto h-4 w-4" aria-label="Not included" />
    );
  }

  return <span className="capitalize">{value}</span>;
}

export function FeatureMatrix({ plans }: FeatureMatrixProps) {
  if (plans.length === 0) return null;

  return (
    <Card className="overflow-x-auto p-0">
      <div className="border-border border-b px-6 py-4">
        <h3 className="text-h4">Plan Feature Matrix</h3>
      </div>

      <table className="w-full min-w-160 border-collapse">
        <thead>
          <tr className="border-border border-b">
            <th className="text-body-sm px-6 py-3 text-left font-semibold">Feature</th>
            {plans.map((plan) => (
              <th key={plan.id} className="text-body-sm px-6 py-3 text-center font-semibold">
                {plan.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {FEATURE_ROWS.map((row) => (
            <tr key={row.label} className="border-border border-b last:border-b-0">
              <td className="text-body-sm px-6 py-3 font-medium">{row.label}</td>
              {plans.map((plan) => (
                <td key={`${row.label}-${plan.id}`} className="text-body-sm px-6 py-3 text-center">
                  <CellValue value={row.value(plan)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
