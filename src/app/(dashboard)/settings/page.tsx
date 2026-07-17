'use client';

/**
 * Account Settings Page
 *
 * Displays the user's profile (editable name, read-only email/avatar),
 * subscription & plan info, and account metadata.
 *
 * Data flow:
 *   1. On mount, fetches GET /api/profile for full profile + subscription data
 *   2. ProfileForm handles inline editing → PATCH /api/profile
 *   3. PlanInfo shows current plan, token usage bar, renewal date
 *
 * Sprint: S1.09 — Profile Management
 * @see docs/09-UI-UX-SPECIFICATION.md Section 7.6
 */

import { useEffect, useState, useCallback } from 'react';
import { Settings, LogOut, Shield } from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';
import {
  ProfileForm,
  PlanInfo,
  type ProfileData,
  type SubscriptionData,
} from '@/components/features/profile';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ProfileApiResponse {
  success: boolean;
  data: ProfileData & {
    subscription: SubscriptionData | null;
  };
  error?: { code: string; message: string };
}

// ---------------------------------------------------------------------------
// Loading skeleton
// ---------------------------------------------------------------------------

function SettingsSkeleton() {
  return (
    <div className="space-y-6">
      {/* Profile card skeleton */}
      <Card className="p-6">
        <div className="flex items-start gap-5">
          <Skeleton className="h-12 w-12 rounded-full" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-56" />
          </div>
        </div>
      </Card>

      {/* Plan card skeleton */}
      <Card className="space-y-4 p-6">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-3 w-full rounded-full" />
        <Skeleton className="h-4 w-48" />
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function SettingsPage() {
  const { user, signOut } = useAuth();
  const { toast } = useToast();

  const [profileData, setProfileData] = useState<ProfileData | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // ------ Fetch profile data ------------------------------------------------
  const fetchProfile = useCallback(async () => {
    try {
      setIsLoading(true);
      setFetchError(null);

      const res = await fetch('/api/profile');
      const json: ProfileApiResponse = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error?.message ?? 'Failed to load profile.');
      }

      const { subscription: sub, ...profile } = json.data;
      setProfileData(profile);
      setSubscription(sub);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load profile.';
      setFetchError(message);
      console.error('[SettingsPage] Fetch error:', message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  // ------ Handle profile save (callback from ProfileForm) -------------------
  const handleProfileSaved = useCallback((updated: ProfileData) => {
    setProfileData(updated);
  }, []);

  // ------ Handle sign out ---------------------------------------------------
  const handleSignOut = useCallback(async () => {
    try {
      await signOut();
    } catch {
      toast({ title: 'Sign out failed', variant: 'error' });
    }
  }, [signOut, toast]);

  // ------ Render ------------------------------------------------------------

  return (
    <>
      <div className="mb-1 flex items-center gap-3">
        <Settings className="text-primary h-6 w-6" />
        <h1 className="text-h2">Account Settings</h1>
      </div>
      <p className="text-body-sm text-foreground-muted mb-8">
        Manage your profile, subscription, and account preferences.
      </p>

      {isLoading ? (
        <SettingsSkeleton />
      ) : fetchError ? (
        <Card className="flex flex-col items-center gap-4 py-12 text-center">
          <p className="text-body-sm text-error">{fetchError}</p>
          <Button variant="secondary" size="sm" onClick={fetchProfile}>
            Try Again
          </Button>
        </Card>
      ) : profileData ? (
        <div className="space-y-6">
          {/* Profile Section */}
          <ProfileForm
            profile={profileData}
            email={user?.email ?? ''}
            onSaved={handleProfileSaved}
          />

          {/* Subscription Section */}
          <PlanInfo subscription={subscription} />

          {/* Account Actions */}
          <Card className="overflow-hidden p-0">
            <div className="border-border border-b px-6 py-4">
              <h2 className="text-h4">Account</h2>
              <p className="text-caption text-foreground-muted mt-0.5">
                Security and account actions
              </p>
            </div>

            <div className="space-y-4 p-6">
              {/* Security info */}
              <div className="text-body-sm flex items-center gap-3">
                <Shield className="text-foreground-muted h-4 w-4" />
                <span className="text-foreground-muted">Signed in via Google OAuth</span>
                <Badge variant="success">Secure</Badge>
              </div>

              {/* Sign out button */}
              <div className="border-border border-t pt-4">
                <Button variant="danger" size="sm" onClick={handleSignOut}>
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign Out
                </Button>
              </div>
            </div>
          </Card>
        </div>
      ) : null}
    </>
  );
}
