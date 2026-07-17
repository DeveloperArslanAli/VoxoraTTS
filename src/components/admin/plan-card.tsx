'use client';

import { Check, PencilLine, X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { AdminPlanSummary } from '@/types/subscription';

interface PlanCardProps {
  plan: AdminPlanSummary;
  isEditing: boolean;
  onEdit: (plan: AdminPlanSummary) => void;
}

function formatCurrencyPkr(amount: number): string {
  return `PKR ${new Intl.NumberFormat('en-US').format(amount)}`;
}

function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function PlanCard({ plan, isEditing, onEdit }: PlanCardProps) {
  const featureFlags = [
    { label: 'Voice Cloning', enabled: !!plan.features.voiceCloning },
    { label: 'Style Presets', enabled: !!plan.features.stylePresets },
    { label: 'Custom Styles', enabled: !!plan.features.customStyles },
    { label: 'Priority Queue', enabled: !!plan.features.priorityQueue },
    { label: 'Share Links', enabled: !!plan.features.shareLinks },
  ];

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-h3">{plan.name}</h2>
          <p className="text-body-sm text-foreground-muted">
            {formatCurrencyPkr(plan.price_pkr)} / month
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant={plan.is_active ? 'success' : 'default'}>
            {plan.is_active ? 'Active' : 'Inactive'}
          </Badge>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Monthly Tokens</p>
          <p className="text-body mt-1 font-semibold">{formatCount(plan.monthly_tokens)}</p>
        </div>

        <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Voice Profiles</p>
          <p className="text-body mt-1 font-semibold">{formatCount(plan.max_voice_profiles)}</p>
        </div>

        <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Concurrent TTS Jobs</p>
          <p className="text-body mt-1 font-semibold">
            {formatCount(plan.features.concurrentTtsJobs ?? 1)}
          </p>
        </div>

        <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Max Characters / Request</p>
          <p className="text-body mt-1 font-semibold">
            {formatCount(plan.features.maxCharactersPerRequest ?? 1000)}
          </p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Active Subscribers</p>
          <p className="text-body mt-1 font-semibold">{formatCount(plan.active_subscribers)}</p>
        </div>

        <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Est. Monthly Revenue</p>
          <p className="text-body mt-1 font-semibold">
            {formatCurrencyPkr(plan.estimated_monthly_revenue_pkr)}
          </p>
        </div>
      </div>

      <ul className="grid gap-2 sm:grid-cols-2">
        {featureFlags.map((feature) => (
          <li key={`${plan.id}-${feature.label}`} className="text-body-sm flex items-center gap-2">
            {feature.enabled ? (
              <Check className="text-success h-4 w-4" aria-hidden="true" />
            ) : (
              <X className="text-foreground-muted h-4 w-4" aria-hidden="true" />
            )}
            <span>{feature.label}</span>
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-end">
        <Button
          variant={isEditing ? 'secondary' : 'primary'}
          size="sm"
          onClick={() => onEdit(plan)}
        >
          <PencilLine className="h-4 w-4" />
          {isEditing ? 'Editing' : 'Edit Plan'}
        </Button>
      </div>
    </Card>
  );
}
