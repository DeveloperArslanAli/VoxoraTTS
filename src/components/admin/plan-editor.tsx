'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Eye, XCircle } from 'lucide-react';

import { FeatureToggle } from '@/components/admin/feature-toggle';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { AdminPlanSummary } from '@/types/subscription';

type ExportFormat = 'mp3' | 'wav' | 'm4a';

export interface PlanEditorFormValues {
  price_pkr: number;
  monthly_tokens: number;
  max_voice_profiles: number;
  features: {
    voiceCloning: boolean;
    stylePresets: boolean;
    customStyles: boolean;
    ttsPriorityQueue: boolean;
    priorityQueue: boolean;
    exportFormats: ExportFormat[];
    shareLinks: boolean;
    maxCharactersPerRequest: number;
    concurrentTtsJobs: number;
    audioRetentionDays: number;
  };
}

interface PlanEditorProps {
  plan: AdminPlanSummary;
  allPlans: AdminPlanSummary[];
  isSaving: boolean;
  onCancel: () => void;
  onPreview: (nextValues: PlanEditorFormValues) => void;
}

const EXPORT_FORMAT_OPTIONS: Array<{ value: ExportFormat; label: string }> = [
  { value: 'mp3', label: 'MP3' },
  { value: 'wav', label: 'WAV' },
  { value: 'm4a', label: 'M4A' },
];

function toEditorValues(plan: AdminPlanSummary): PlanEditorFormValues {
  return {
    price_pkr: plan.price_pkr,
    monthly_tokens: plan.monthly_tokens,
    max_voice_profiles: plan.max_voice_profiles,
    features: {
      voiceCloning: !!plan.features.voiceCloning,
      stylePresets: !!plan.features.stylePresets,
      customStyles: !!plan.features.customStyles,
      ttsPriorityQueue: !!plan.features.ttsPriorityQueue,
      priorityQueue: !!plan.features.priorityQueue,
      exportFormats:
        Array.isArray(plan.features.exportFormats) && plan.features.exportFormats.length > 0
          ? (plan.features.exportFormats
              .filter(
                (value): value is ExportFormat =>
                  value === 'mp3' || value === 'wav' || value === 'm4a',
              )
              .slice(0, 3) as ExportFormat[])
          : ['mp3'],
      shareLinks: !!plan.features.shareLinks,
      maxCharactersPerRequest: plan.features.maxCharactersPerRequest ?? 1000,
      concurrentTtsJobs: plan.features.concurrentTtsJobs ?? 1,
      audioRetentionDays: plan.features.audioRetentionDays ?? 30,
    },
  };
}

function parseNumberInput(value: string, fallback: number) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed;
}

function validateFormValues(
  plan: AdminPlanSummary,
  allPlans: AdminPlanSummary[],
  values: PlanEditorFormValues,
) {
  if (values.price_pkr <= 0) {
    return 'Price must be positive.';
  }

  if (values.monthly_tokens < 1000 || values.monthly_tokens % 1000 !== 0) {
    return 'Monthly tokens must be at least 1,000 and use 1,000 increments.';
  }

  if (values.max_voice_profiles < 1) {
    return 'Voice profile limit must be at least 1.';
  }

  if (values.features.maxCharactersPerRequest < 500) {
    return 'Max characters per request must be at least 500.';
  }

  if (values.features.concurrentTtsJobs < 1) {
    return 'Concurrent TTS jobs must be at least 1.';
  }

  if (values.features.audioRetentionDays < 1) {
    return 'Audio retention days must be at least 1.';
  }

  if (values.features.exportFormats.length === 0) {
    return 'At least one export format must be enabled.';
  }

  const premium = allPlans.find((item) => item.slug === 'premium');
  const basic = allPlans.find((item) => item.slug === 'basic');

  if (plan.slug === 'basic' && premium) {
    if (values.monthly_tokens > premium.monthly_tokens) {
      return 'Basic monthly tokens must not exceed Premium monthly tokens.';
    }

    if (values.max_voice_profiles > premium.max_voice_profiles) {
      return 'Basic voice profile limit must not exceed Premium voice profile limit.';
    }

    if (
      values.features.maxCharactersPerRequest > (premium.features.maxCharactersPerRequest ?? 5000)
    ) {
      return 'Basic max characters must not exceed Premium max characters.';
    }

    if (values.features.concurrentTtsJobs > (premium.features.concurrentTtsJobs ?? 3)) {
      return 'Basic concurrent jobs must not exceed Premium concurrent jobs.';
    }

    if (values.features.audioRetentionDays > (premium.features.audioRetentionDays ?? 60)) {
      return 'Basic retention days must not exceed Premium retention days.';
    }
  }

  if (plan.slug === 'premium' && basic) {
    if (values.monthly_tokens < basic.monthly_tokens) {
      return 'Premium monthly tokens must be greater than or equal to Basic monthly tokens.';
    }

    if (values.max_voice_profiles < basic.max_voice_profiles) {
      return 'Premium voice profile limit must be greater than or equal to Basic voice profile limit.';
    }

    if (
      values.features.maxCharactersPerRequest < (basic.features.maxCharactersPerRequest ?? 1000)
    ) {
      return 'Premium max characters must be greater than or equal to Basic max characters.';
    }

    if (values.features.concurrentTtsJobs < (basic.features.concurrentTtsJobs ?? 1)) {
      return 'Premium concurrent jobs must be greater than or equal to Basic concurrent jobs.';
    }

    if (values.features.audioRetentionDays < (basic.features.audioRetentionDays ?? 30)) {
      return 'Premium retention days must be greater than or equal to Basic retention days.';
    }
  }

  return null;
}

export function PlanEditor({ plan, allPlans, isSaving, onCancel, onPreview }: PlanEditorProps) {
  const [values, setValues] = useState<PlanEditorFormValues>(() => toEditorValues(plan));
  const [error, setError] = useState<string | null>(null);

  const peerPlan = useMemo(() => {
    if (plan.slug === 'basic') return allPlans.find((item) => item.slug === 'premium') ?? null;
    if (plan.slug === 'premium') return allPlans.find((item) => item.slug === 'basic') ?? null;
    return null;
  }, [allPlans, plan.slug]);

  const submitForPreview = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const validationMessage = validateFormValues(plan, allPlans, values);
    if (validationMessage) {
      setError(validationMessage);
      return;
    }

    setError(null);
    onPreview(values);
  };

  return (
    <Card className="space-y-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-h3">Edit {plan.name} Plan</h3>
          <p className="text-body-sm text-foreground-muted mt-1">
            Plan slug: {plan.slug} · Active subscribers:{' '}
            {new Intl.NumberFormat('en-US').format(plan.active_subscribers)}
          </p>
        </div>
      </div>

      {peerPlan ? (
        <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">
            Invariant check target:{' '}
            {plan.slug === 'basic'
              ? 'Basic must remain <= Premium'
              : 'Premium must remain >= Basic'}
            .
          </p>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-md border border-red-500/30 bg-red-500/5 p-3">
          <p className="text-body-sm text-red-700">{error}</p>
        </div>
      ) : null}

      <form className="space-y-5" onSubmit={submitForPreview}>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Input
            label="Price (PKR)"
            type="number"
            min={1}
            value={values.price_pkr}
            onChange={(event) =>
              setValues((current) => ({
                ...current,
                price_pkr: parseNumberInput(event.target.value, current.price_pkr),
              }))
            }
          />

          <Input
            label="Token Allotment"
            type="number"
            min={1000}
            step={1000}
            value={values.monthly_tokens}
            onChange={(event) =>
              setValues((current) => ({
                ...current,
                monthly_tokens: parseNumberInput(event.target.value, current.monthly_tokens),
              }))
            }
          />

          <Input
            label="Voice Profile Limit"
            type="number"
            min={1}
            value={values.max_voice_profiles}
            onChange={(event) =>
              setValues((current) => ({
                ...current,
                max_voice_profiles: parseNumberInput(
                  event.target.value,
                  current.max_voice_profiles,
                ),
              }))
            }
          />

          <Input
            label="Max Characters / Request"
            type="number"
            min={500}
            value={values.features.maxCharactersPerRequest}
            onChange={(event) =>
              setValues((current) => ({
                ...current,
                features: {
                  ...current.features,
                  maxCharactersPerRequest: parseNumberInput(
                    event.target.value,
                    current.features.maxCharactersPerRequest,
                  ),
                },
              }))
            }
          />

          <Input
            label="Concurrent TTS Jobs"
            type="number"
            min={1}
            value={values.features.concurrentTtsJobs}
            onChange={(event) =>
              setValues((current) => ({
                ...current,
                features: {
                  ...current.features,
                  concurrentTtsJobs: parseNumberInput(
                    event.target.value,
                    current.features.concurrentTtsJobs,
                  ),
                },
              }))
            }
          />

          <Input
            label="Audio Retention Days"
            type="number"
            min={1}
            value={values.features.audioRetentionDays}
            onChange={(event) =>
              setValues((current) => ({
                ...current,
                features: {
                  ...current.features,
                  audioRetentionDays: parseNumberInput(
                    event.target.value,
                    current.features.audioRetentionDays,
                  ),
                },
              }))
            }
          />
        </div>

        <div className="space-y-3">
          <h4 className="text-body font-semibold">Feature Toggles</h4>
          <div className="grid gap-3 md:grid-cols-2">
            <FeatureToggle
              label="Voice Cloning"
              checked={values.features.voiceCloning}
              onChange={(nextValue) =>
                setValues((current) => ({
                  ...current,
                  features: { ...current.features, voiceCloning: nextValue },
                }))
              }
            />

            <FeatureToggle
              label="Style Presets"
              checked={values.features.stylePresets}
              onChange={(nextValue) =>
                setValues((current) => ({
                  ...current,
                  features: { ...current.features, stylePresets: nextValue },
                }))
              }
            />

            <FeatureToggle
              label="Custom Styles"
              checked={values.features.customStyles}
              onChange={(nextValue) =>
                setValues((current) => ({
                  ...current,
                  features: { ...current.features, customStyles: nextValue },
                }))
              }
            />

            <FeatureToggle
              label="TTS Priority Queue"
              checked={values.features.ttsPriorityQueue}
              onChange={(nextValue) =>
                setValues((current) => ({
                  ...current,
                  features: { ...current.features, ttsPriorityQueue: nextValue },
                }))
              }
            />

            <FeatureToggle
              label="Priority Queue"
              checked={values.features.priorityQueue}
              onChange={(nextValue) =>
                setValues((current) => ({
                  ...current,
                  features: { ...current.features, priorityQueue: nextValue },
                }))
              }
            />

            <FeatureToggle
              label="Share Links"
              checked={values.features.shareLinks}
              onChange={(nextValue) =>
                setValues((current) => ({
                  ...current,
                  features: { ...current.features, shareLinks: nextValue },
                }))
              }
            />
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-body font-semibold">Export Formats</h4>
          <div className="grid gap-2 sm:grid-cols-3">
            {EXPORT_FORMAT_OPTIONS.map((option) => {
              const isEnabled = values.features.exportFormats.includes(option.value);

              return (
                <label
                  key={option.value}
                  className="border-border bg-surface-elevated/30 flex items-center gap-2 rounded-md border px-3 py-2"
                >
                  <input
                    type="checkbox"
                    checked={isEnabled}
                    onChange={() => {
                      setValues((current) => {
                        const currentFormats = current.features.exportFormats;

                        if (currentFormats.includes(option.value)) {
                          if (currentFormats.length === 1) return current;
                          return {
                            ...current,
                            features: {
                              ...current.features,
                              exportFormats: currentFormats.filter((item) => item !== option.value),
                            },
                          };
                        }

                        return {
                          ...current,
                          features: {
                            ...current.features,
                            exportFormats: [...currentFormats, option.value],
                          },
                        };
                      });
                    }}
                    className="h-4 w-4"
                  />
                  <span className="text-body-sm font-medium">{option.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel} disabled={isSaving}>
            <XCircle className="h-4 w-4" />
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isSaving}>
            <Eye className="h-4 w-4" />
            Preview Changes
          </Button>
        </div>
      </form>
    </Card>
  );
}
