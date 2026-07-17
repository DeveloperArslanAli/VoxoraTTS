'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';

import { ChangePreview, type PlanChangeItem } from '@/components/admin/change-preview';
import { PlanCard } from '@/components/admin/plan-card';
import { PlanEditor, type PlanEditorFormValues } from '@/components/admin/plan-editor';
import { Card } from '@/components/ui/card';
import type { AdminPlanSummary } from '@/types/subscription';
import { useAdminRealtimeRefresh } from '@/hooks/use-admin-realtime-refresh';

interface AdminPlansApiResponse {
  success: boolean;
  data: {
    plans: AdminPlanSummary[];
  };
  error?: { code: string; message: string };
}

interface AdminPlanUpdateApiResponse {
  success: boolean;
  data: {
    plan: AdminPlanSummary;
    changed: boolean;
  };
  error?: { code: string; message: string };
}

function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

function formatCurrencyPkr(value: number): string {
  return `PKR ${new Intl.NumberFormat('en-US').format(value)}`;
}

function boolLabel(value: boolean) {
  return value ? 'Enabled' : 'Disabled';
}

function pushIfChanged(
  list: PlanChangeItem[],
  label: string,
  before: string | number,
  after: string | number,
) {
  if (String(before) === String(after)) return;
  list.push({
    label,
    before: String(before),
    after: String(after),
  });
}

function buildChangeSummary(
  current: AdminPlanSummary,
  next: PlanEditorFormValues,
): PlanChangeItem[] {
  const changes: PlanChangeItem[] = [];

  pushIfChanged(
    changes,
    'Price (PKR)',
    formatCurrencyPkr(current.price_pkr),
    formatCurrencyPkr(next.price_pkr),
  );
  pushIfChanged(
    changes,
    'Monthly Tokens',
    formatCount(current.monthly_tokens),
    formatCount(next.monthly_tokens),
  );
  pushIfChanged(
    changes,
    'Voice Profile Limit',
    formatCount(current.max_voice_profiles),
    formatCount(next.max_voice_profiles),
  );

  pushIfChanged(
    changes,
    'Max Characters / Request',
    formatCount(current.features.maxCharactersPerRequest ?? 0),
    formatCount(next.features.maxCharactersPerRequest),
  );
  pushIfChanged(
    changes,
    'Concurrent TTS Jobs',
    formatCount(current.features.concurrentTtsJobs ?? 0),
    formatCount(next.features.concurrentTtsJobs),
  );
  pushIfChanged(
    changes,
    'Audio Retention Days',
    formatCount(current.features.audioRetentionDays ?? 0),
    formatCount(next.features.audioRetentionDays),
  );

  pushIfChanged(
    changes,
    'Voice Cloning',
    boolLabel(!!current.features.voiceCloning),
    boolLabel(next.features.voiceCloning),
  );
  pushIfChanged(
    changes,
    'Style Presets',
    boolLabel(!!current.features.stylePresets),
    boolLabel(next.features.stylePresets),
  );
  pushIfChanged(
    changes,
    'Custom Styles',
    boolLabel(!!current.features.customStyles),
    boolLabel(next.features.customStyles),
  );
  pushIfChanged(
    changes,
    'TTS Priority Queue',
    boolLabel(!!current.features.ttsPriorityQueue),
    boolLabel(next.features.ttsPriorityQueue),
  );
  pushIfChanged(
    changes,
    'Priority Queue',
    boolLabel(!!current.features.priorityQueue),
    boolLabel(next.features.priorityQueue),
  );
  pushIfChanged(
    changes,
    'Share Links',
    boolLabel(!!current.features.shareLinks),
    boolLabel(next.features.shareLinks),
  );

  const currentFormats = [...(current.features.exportFormats ?? [])].sort().join(', ');
  const nextFormats = [...next.features.exportFormats].sort().join(', ');
  pushIfChanged(changes, 'Export Formats', currentFormats || 'None', nextFormats || 'None');

  return changes;
}

export default function AdminPlansPage() {
  const [plans, setPlans] = useState<AdminPlanSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [pendingValues, setPendingValues] = useState<PlanEditorFormValues | null>(null);
  const [pendingChanges, setPendingChanges] = useState<PlanChangeItem[]>([]);

  const fetchPlans = useCallback(async () => {
    try {
      setIsLoading(true);

      const response = await fetch('/api/admin/plans', {
        method: 'GET',
        cache: 'no-store',
      });

      const body: AdminPlansApiResponse = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.error?.message ?? 'Failed to load plans.');
      }

      const items = body.data.plans ?? [];
      setPlans(items);
      setEditingPlanId((current) => current ?? items[0]?.id ?? null);
      setError(null);
    } catch (fetchError) {
      const message = fetchError instanceof Error ? fetchError.message : 'Failed to load plans.';
      setError(message);
      setPlans([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPlans();
  }, [fetchPlans]);

  useAdminRealtimeRefresh({
    tables: ['plans', 'subscriptions', 'admin_audit_logs'],
    onChange: fetchPlans,
    debounceMs: 700,
  });

  useEffect(() => {
    if (plans.length === 0) {
      setEditingPlanId(null);
      return;
    }

    const firstPlan = plans[0];
    if (!firstPlan) {
      setEditingPlanId(null);
      return;
    }

    if (!editingPlanId || !plans.some((plan) => plan.id === editingPlanId)) {
      setEditingPlanId(firstPlan.id);
    }
  }, [editingPlanId, plans]);

  const sortedPlans = useMemo(() => [...plans].sort((a, b) => a.price_pkr - b.price_pkr), [plans]);

  const selectedPlan = useMemo(
    () => plans.find((plan) => plan.id === editingPlanId) ?? null,
    [editingPlanId, plans],
  );

  const totalSubscribers = useMemo(
    () => plans.reduce((sum, plan) => sum + plan.active_subscribers, 0),
    [plans],
  );

  const totalRevenue = useMemo(
    () => plans.reduce((sum, plan) => sum + plan.estimated_monthly_revenue_pkr, 0),
    [plans],
  );

  const handlePreview = useCallback(
    (nextValues: PlanEditorFormValues) => {
      if (!selectedPlan) return;

      const summary = buildChangeSummary(selectedPlan, nextValues);
      if (summary.length === 0) {
        setSuccess('No changes detected for this plan.');
        setError(null);
        return;
      }

      setPendingValues(nextValues);
      setPendingChanges(summary);
      setPreviewOpen(true);
      setSuccess(null);
      setError(null);
    },
    [selectedPlan],
  );

  const applyChanges = useCallback(async () => {
    if (!selectedPlan || !pendingValues) return;

    try {
      setIsSaving(true);

      const response = await fetch(`/api/admin/plans/${selectedPlan.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pendingValues),
      });

      const body: AdminPlanUpdateApiResponse = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.error?.message ?? 'Failed to update plan.');
      }

      const updatedPlan = body.data.plan;
      setPlans((current) =>
        current.map((plan) => (plan.id === updatedPlan.id ? updatedPlan : plan)),
      );
      setSuccess(`${updatedPlan.name} plan updated successfully.`);
      setError(null);
      setPreviewOpen(false);
      setPendingValues(null);
      setPendingChanges([]);
    } catch (updateError) {
      const message = updateError instanceof Error ? updateError.message : 'Failed to update plan.';
      setError(message);
      setSuccess(null);
      setPreviewOpen(false);
    } finally {
      setIsSaving(false);
    }
  }, [pendingValues, selectedPlan]);

  const cancelPreview = useCallback(() => {
    setPreviewOpen(false);
    setPendingValues(null);
    setPendingChanges([]);
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-h2 mb-1">Subscription Plan Editor</h1>
        <p className="text-body-sm text-foreground-muted">
          Edit pricing, token allotments, limits, and feature flags with a change preview before
          apply.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-4">
          <p className="text-caption text-foreground-muted">Active Subscribers</p>
          <p className="text-h3 mt-1">{formatCount(totalSubscribers)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-caption text-foreground-muted">Estimated Monthly Revenue</p>
          <p className="text-h3 mt-1">{formatCurrencyPkr(totalRevenue)}</p>
        </Card>
      </div>

      {error ? (
        <Card className="border-red-500/30 bg-red-500/5 p-4">
          <p className="text-body-sm text-red-700">{error}</p>
        </Card>
      ) : null}

      {success ? (
        <Card className="border-emerald-500/30 bg-emerald-500/5 p-4">
          <p className="text-body-sm text-emerald-700">{success}</p>
        </Card>
      ) : null}

      {isLoading ? (
        <Card className="p-6">
          <div className="text-foreground-muted inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading subscription plans...
          </div>
        </Card>
      ) : plans.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-body-sm text-foreground-muted">No subscription plans found.</p>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            {sortedPlans.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                isEditing={plan.id === selectedPlan?.id}
                onEdit={(nextPlan) => {
                  setEditingPlanId(nextPlan.id);
                  setError(null);
                  setSuccess(null);
                }}
              />
            ))}
          </div>

          {selectedPlan ? (
            <PlanEditor
              key={`${selectedPlan.id}:${selectedPlan.updated_at ?? ''}`}
              plan={selectedPlan}
              allPlans={sortedPlans}
              isSaving={isSaving}
              onCancel={() => {
                setPendingValues(null);
                setPendingChanges([]);
                setPreviewOpen(false);
                setError(null);
              }}
              onPreview={handlePreview}
            />
          ) : null}
        </>
      )}

      <ChangePreview
        open={previewOpen}
        planName={selectedPlan?.name ?? 'Plan'}
        affectedSubscribers={selectedPlan?.active_subscribers ?? 0}
        changes={pendingChanges}
        isSubmitting={isSaving}
        onCancel={cancelPreview}
        onConfirm={() => void applyChanges()}
      />
    </div>
  );
}
