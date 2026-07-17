'use client';

/**
 * Profile Edit Form
 *
 * Inline-edit form for the user's display name.
 * Shows current profile info (avatar, email — read-only) and
 * an editable display name field with save/cancel.
 *
 * Uses optimistic update: shows the new value immediately,
 * reverts on error with a toast notification.
 *
 * Sprint: S1.09 — Profile Management
 * @see docs/09-UI-UX-SPECIFICATION.md Section 7.6
 */

import { useState, useCallback, type FormEvent } from 'react';
import { Pencil, Check, X, Mail, Calendar } from 'lucide-react';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';
import { updateProfileSchema } from '@/lib/validators/profile';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ProfileData {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  role: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ProfileFormProps {
  profile: ProfileData;
  email: string;
  /** Called after a successful save so the parent can refresh data */
  onSaved?: (updated: ProfileData) => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ProfileForm({ profile, email, onSaved }: ProfileFormProps) {
  const { toast } = useToast();

  // Edit mode state
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [displayName, setDisplayName] = useState(profile.display_name ?? '');
  const [error, setError] = useState<string | null>(null);

  // Format dates
  const memberSince = new Date(profile.created_at).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const lastUpdated = new Date(profile.updated_at).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  // ------ Handlers ----------------------------------------------------------

  const startEditing = useCallback(() => {
    setDisplayName(profile.display_name ?? '');
    setError(null);
    setIsEditing(true);
  }, [profile.display_name]);

  const cancelEditing = useCallback(() => {
    setDisplayName(profile.display_name ?? '');
    setError(null);
    setIsEditing(false);
  }, [profile.display_name]);

  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setError(null);

      // Client-side validation
      const result = updateProfileSchema.safeParse({ display_name: displayName });
      if (!result.success) {
        setError(result.error.issues[0]?.message ?? 'Invalid name.');
        return;
      }

      setIsSaving(true);

      // Optimistic update
      const previousName = profile.display_name;

      try {
        const res = await fetch('/api/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ display_name: result.data.display_name }),
        });

        const json = await res.json();

        if (!res.ok || !json.success) {
          throw new Error(json.error?.message ?? 'Failed to update profile.');
        }

        toast({ title: 'Profile updated!', variant: 'success' });
        setIsEditing(false);
        onSaved?.(json.data);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to save. Please try again.';
        setError(message);
        setDisplayName(previousName ?? '');
        toast({ title: 'Save failed', description: message, variant: 'error' });
      } finally {
        setIsSaving(false);
      }
    },
    [displayName, profile.display_name, onSaved, toast],
  );

  // ------ Render ------------------------------------------------------------

  return (
    <Card className="overflow-hidden p-0">
      {/* Header */}
      <div className="border-border border-b px-6 py-4">
        <h2 className="text-h4">Profile</h2>
        <p className="text-caption text-foreground-muted mt-0.5">Your personal information</p>
      </div>

      <div className="p-6">
        {/* Avatar + Identity */}
        <div className="flex items-start gap-5">
          <Avatar
            src={profile.avatar_url}
            name={profile.display_name}
            size="lg"
            className="shrink-0"
          />

          <div className="min-w-0 flex-1 space-y-4">
            {/* Display Name */}
            {isEditing ? (
              <form onSubmit={handleSubmit} className="space-y-3">
                <Input
                  label="Display Name"
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    setError(null);
                  }}
                  error={error ?? undefined}
                  maxLength={50}
                  autoFocus
                  disabled={isSaving}
                  aria-label="Edit display name"
                />
                <div className="flex gap-2">
                  <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
                    <Check className="mr-1 h-4 w-4" />
                    {isSaving ? 'Saving…' : 'Save'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={cancelEditing}
                    disabled={isSaving}
                  >
                    <X className="mr-1 h-4 w-4" />
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-h4 truncate">{profile.display_name || 'No name set'}</p>
                  <button
                    type="button"
                    onClick={startEditing}
                    className="text-foreground-muted hover:text-foreground hover:bg-surface-elevated shrink-0 rounded-md p-1.5 transition-colors"
                    aria-label="Edit display name"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <Badge variant={profile.role === 'admin' ? 'info' : 'default'}>
                    {profile.role}
                  </Badge>
                  <Badge variant={profile.status === 'active' ? 'success' : 'error'}>
                    {profile.status}
                  </Badge>
                </div>
              </div>
            )}

            {/* Email (read-only) */}
            <div className="text-body-sm text-foreground-muted flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0" />
              <span className="truncate">{email}</span>
            </div>

            {/* Account dates */}
            <div className="text-caption text-foreground-muted flex flex-wrap gap-x-6 gap-y-2">
              <span className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Member since {memberSince}
              </span>
              <span className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Updated {lastUpdated}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
