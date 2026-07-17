'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { useParams } from 'next/navigation';

import { useAuth } from '@/hooks/use-auth';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { UserDetailCard, type AdminUserDetailData } from '@/components/admin/user-detail-card';

/* -----------------------------------------------------------------
 * User Detail Page
 * Sprint: S5.02 — User Management
 * ----------------------------------------------------------------- */

export default function AdminUserDetailPage() {
  const params = useParams<{ id: string }>();
  const { user: viewer } = useAuth();

  const userId = typeof params.id === 'string' ? params.id : '';

  const [detail, setDetail] = useState<AdminUserDetailData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchDetail = useCallback(async () => {
    if (!userId) return;

    setIsLoading(true);

    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: 'GET',
        cache: 'no-store',
      });
      const body = await response.json();

      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to load user detail.');
      }

      setDetail(body.data as AdminUserDetailData);
      setError(null);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'Failed to load user detail.');
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void fetchDetail();
  }, [fetchDetail]);

  const patchUser = useCallback(
    async (payload: { role?: 'user' | 'admin'; status?: 'active' | 'disabled' }) => {
      if (!userId) return;

      setIsUpdating(true);
      try {
        const response = await fetch(`/api/admin/users/${userId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        const body = await response.json();
        if (!response.ok || !body.success) {
          throw new Error(body?.error?.message ?? 'Failed to update user.');
        }

        await fetchDetail();
      } catch (patchError) {
        setError(patchError instanceof Error ? patchError.message : 'Failed to update user.');
      } finally {
        setIsUpdating(false);
      }
    },
    [fetchDetail, userId],
  );

  const handleChangeRole = useCallback(
    async (nextRole: 'user' | 'admin') => {
      const confirmMessage =
        nextRole === 'admin'
          ? 'Promote this user to admin role?'
          : 'Demote this admin to regular user?';

      if (!window.confirm(confirmMessage)) return;

      await patchUser({ role: nextRole });
    },
    [patchUser],
  );

  const handleChangeStatus = useCallback(
    async (nextStatus: 'active' | 'disabled') => {
      const confirmMessage =
        nextStatus === 'disabled'
          ? 'Disable this account? The user will lose access immediately.'
          : 'Enable this account and restore platform access?';

      if (!window.confirm(confirmMessage)) return;

      await patchUser({ status: nextStatus });
    },
    [patchUser],
  );

  return (
    <>
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 mb-1">User Detail</h1>
          <p className="text-body-sm text-foreground-muted">
            Review account data and manage role or status.
          </p>
        </div>

        <Link
          href="/admin/users"
          className="text-body-sm text-foreground-muted hover:text-foreground inline-flex items-center gap-1.5 font-medium"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Users
        </Link>
      </div>

      {error ? (
        <Card className="mb-4 border-red-500/30 bg-red-500/5 p-4">
          <p className="text-body-sm text-red-700">{error}</p>
        </Card>
      ) : null}

      {isLoading ? (
        <Card className="p-6">
          <div className="text-foreground-muted inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading user details...
          </div>
        </Card>
      ) : detail ? (
        <UserDetailCard
          detail={{
            ...detail,
            is_self: detail.user.id === viewer?.id,
          }}
          isUpdating={isUpdating}
          onChangeRole={handleChangeRole}
          onChangeStatus={handleChangeStatus}
        />
      ) : (
        <Card className="p-6 text-center">
          <p className="text-body-sm text-foreground-muted">User not found.</p>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => void fetchDetail()}>
            Retry
          </Button>
        </Card>
      )}
    </>
  );
}
