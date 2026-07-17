'use client';

import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export interface AdminUserDetailData {
  user: {
    id: string;
    display_name: string | null;
    avatar_url: string | null;
    email: string | null;
    role: 'user' | 'admin';
    status: 'active' | 'disabled';
    created_at: string;
    updated_at: string;
  };
  subscription: {
    id: string;
    status: string;
    started_at: string;
    expires_at: string | null;
    billing_cycle_day: number;
    token_balance: number;
    tokens_used: number;
    plan: {
      id: string;
      name: string;
      slug: string;
      monthly_tokens: number;
      price_pkr: number;
    } | null;
  } | null;
  token_summary: {
    current_balance: number;
    total_consumed: number;
    monthly_usage: number;
  };
  usage_history: Array<{
    id: string;
    type: string;
    status: string;
    tokens_consumed: number;
    input_chars: number;
    provider_used: string | null;
    error_message: string | null;
    created_at: string;
  }>;
  voice_profiles: {
    count: number;
    items: Array<{
      id: string;
      name: string;
      status: string;
      created_at: string;
      last_used_at: string | null;
    }>;
  };
  tts_jobs: {
    count: number;
    recent: Array<{
      id: string;
      status: string;
      tokens_charged: number;
      created_at: string;
      completed_at: string | null;
      error_message: string | null;
    }>;
  };
  is_self: boolean;
}

export interface UserDetailCardProps {
  detail: AdminUserDetailData;
  isUpdating?: boolean;
  onChangeRole: (role: 'user' | 'admin') => void;
  onChangeStatus: (status: 'active' | 'disabled') => void;
}

function formatDate(iso: string | null) {
  if (!iso) return 'N/A';
  return new Date(iso).toLocaleString();
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US').format(value);
}

export function UserDetailCard({
  detail,
  isUpdating = false,
  onChangeRole,
  onChangeStatus,
}: UserDetailCardProps) {
  const displayName = detail.user.display_name ?? 'Unnamed User';
  const nextRole = detail.user.role === 'admin' ? 'user' : 'admin';
  const nextStatus = detail.user.status === 'active' ? 'disabled' : 'active';

  const roleActionDisabled = detail.is_self && nextRole === 'user';
  const statusActionDisabled = detail.is_self && nextStatus === 'disabled';

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <Avatar src={detail.user.avatar_url} name={displayName} size="lg" />
            <div>
              <h2 className="text-h3">{displayName}</h2>
              <p className="text-body-sm text-foreground-muted">
                {detail.user.email ?? 'No email available'}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <Badge variant={detail.user.role === 'admin' ? 'info' : 'default'}>
                  {detail.user.role}
                </Badge>
                <Badge variant={detail.user.status === 'active' ? 'success' : 'error'}>
                  {detail.user.status}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={isUpdating || roleActionDisabled}
              onClick={() => onChangeRole(nextRole)}
            >
              {nextRole === 'admin' ? 'Promote to Admin' : 'Demote to User'}
            </Button>
            <Button
              variant={nextStatus === 'disabled' ? 'danger' : 'secondary'}
              size="sm"
              disabled={isUpdating || statusActionDisabled}
              onClick={() => onChangeStatus(nextStatus)}
            >
              {nextStatus === 'disabled' ? 'Disable Account' : 'Enable Account'}
            </Button>
          </div>
        </div>

        <div className="text-caption text-foreground-muted mt-4 grid gap-2 md:grid-cols-3">
          <p>Joined: {formatDate(detail.user.created_at)}</p>
          <p>Updated: {formatDate(detail.user.updated_at)}</p>
          <p>User ID: {detail.user.id}</p>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <h3 className="text-h4 mb-2">Subscription</h3>
          {detail.subscription ? (
            <div className="space-y-1">
              <p className="text-body-sm">
                Plan: <strong>{detail.subscription.plan?.name ?? 'Unknown'}</strong>
              </p>
              <p className="text-body-sm text-foreground-muted">
                Status: {detail.subscription.status}
              </p>
              <p className="text-body-sm text-foreground-muted">
                Started: {formatDate(detail.subscription.started_at)}
              </p>
              <p className="text-body-sm text-foreground-muted">
                Billing day: {detail.subscription.billing_cycle_day}
              </p>
            </div>
          ) : (
            <p className="text-body-sm text-foreground-muted">No active subscription.</p>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="text-h4 mb-2">Token Summary</h3>
          <p className="text-body-sm">
            Current Balance: {formatNumber(detail.token_summary.current_balance)}
          </p>
          <p className="text-body-sm text-foreground-muted">
            Total Consumed: {formatNumber(detail.token_summary.total_consumed)}
          </p>
          <p className="text-body-sm text-foreground-muted">
            Monthly Usage: {formatNumber(detail.token_summary.monthly_usage)}
          </p>
        </Card>

        <Card className="p-5">
          <h3 className="text-h4 mb-2">Voice Profiles</h3>
          <p className="text-body-sm mb-2">Total: {detail.voice_profiles.count}</p>
          {detail.voice_profiles.items.length === 0 ? (
            <p className="text-body-sm text-foreground-muted">No voice profiles created.</p>
          ) : (
            <div className="space-y-1">
              {detail.voice_profiles.items.slice(0, 6).map((voice) => (
                <p key={voice.id} className="text-body-sm text-foreground-muted truncate">
                  {voice.name} ({voice.status})
                </p>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="text-h4 mb-3">Recent Usage (Last 20)</h3>
          {detail.usage_history.length === 0 ? (
            <p className="text-body-sm text-foreground-muted">No usage events found.</p>
          ) : (
            <div className="space-y-2">
              {detail.usage_history.map((entry) => (
                <div key={entry.id} className="border-border rounded-md border p-2">
                  <p className="text-body-sm font-medium">
                    {entry.type} · {entry.status} · {entry.tokens_consumed} tokens
                  </p>
                  <p className="text-caption text-foreground-muted">
                    {formatDate(entry.created_at)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="text-h4 mb-3">TTS Jobs ({detail.tts_jobs.count})</h3>
          {detail.tts_jobs.recent.length === 0 ? (
            <p className="text-body-sm text-foreground-muted">No TTS jobs found.</p>
          ) : (
            <div className="space-y-2">
              {detail.tts_jobs.recent.map((job) => (
                <div key={job.id} className="border-border rounded-md border p-2">
                  <p className="text-body-sm font-medium">
                    {job.status} · {job.tokens_charged} tokens
                  </p>
                  <p className="text-caption text-foreground-muted">{formatDate(job.created_at)}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
