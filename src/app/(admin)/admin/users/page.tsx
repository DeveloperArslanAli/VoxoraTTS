'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';

import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UserTable, type AdminUserTableItem } from '@/components/admin/user-table';
import { useAdminRealtimeRefresh } from '@/hooks/use-admin-realtime-refresh';

type RoleFilter = 'all' | 'user' | 'admin';
type StatusFilter = 'all' | 'active' | 'disabled';
type PlanFilter = 'all' | 'basic' | 'premium' | 'none';
type SortField = 'name' | 'joined' | 'last_active' | 'token_balance';
type SortOrder = 'asc' | 'desc';

interface Pagination {
  page: number;
  limit: number;
  total_items: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

/* -----------------------------------------------------------------
 * User Management Page
 * Sprint: S5.02 — User Management
 * ----------------------------------------------------------------- */

export default function AdminUsersPage() {
  const [items, setItems] = useState<AdminUserTableItem[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [planFilter, setPlanFilter] = useState<PlanFilter>('all');
  const [sortField, setSortField] = useState<SortField>('joined');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);

    return () => clearTimeout(timeout);
  }, [searchInput]);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);

    try {
      const query = new URLSearchParams({
        page: String(page),
        limit: '20',
        sort: sortField,
        order: sortOrder,
      });

      if (search) query.set('search', search);
      if (roleFilter !== 'all') query.set('role', roleFilter);
      if (statusFilter !== 'all') query.set('status', statusFilter);
      if (planFilter !== 'all') query.set('plan', planFilter);

      const response = await fetch(`/api/admin/users?${query.toString()}`, {
        method: 'GET',
        cache: 'no-store',
      });
      const body = await response.json();

      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to load users.');
      }

      setItems(body.data.items ?? []);
      setPagination(body.data.pagination ?? null);
      setError(null);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'Failed to load users.');
    } finally {
      setIsLoading(false);
    }
  }, [page, planFilter, roleFilter, search, sortField, sortOrder, statusFilter]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  useAdminRealtimeRefresh({
    tables: ['profiles', 'subscriptions', 'usage_logs', 'credit_transactions'],
    onChange: fetchUsers,
    debounceMs: 700,
  });

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 mb-1">User Management</h1>
          <p className="text-body-sm text-foreground-muted">
            Search, filter, and manage user roles and account status.
          </p>
        </div>

        <Button variant="ghost" size="sm" onClick={() => void fetchUsers()} disabled={isLoading}>
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <Card className="mb-4 p-4">
        <div className="grid gap-3 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <Input
              placeholder="Search by name or email"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>

          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={roleFilter}
            onChange={(event) => {
              setRoleFilter(event.target.value as RoleFilter);
              setPage(1);
            }}
          >
            <option value="all">All Roles</option>
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>

          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as StatusFilter);
              setPage(1);
            }}
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select>

          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={planFilter}
            onChange={(event) => {
              setPlanFilter(event.target.value as PlanFilter);
              setPage(1);
            }}
          >
            <option value="all">All Plans</option>
            <option value="basic">Basic</option>
            <option value="premium">Premium</option>
            <option value="none">None</option>
          </select>
        </div>

        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={sortField}
            onChange={(event) => {
              setSortField(event.target.value as SortField);
              setPage(1);
            }}
          >
            <option value="joined">Sort: Joined Date</option>
            <option value="name">Sort: Name</option>
            <option value="last_active">Sort: Last Active</option>
            <option value="token_balance">Sort: Token Balance</option>
          </select>

          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={sortOrder}
            onChange={(event) => {
              setSortOrder(event.target.value as SortOrder);
              setPage(1);
            }}
          >
            <option value="desc">Order: Descending</option>
            <option value="asc">Order: Ascending</option>
          </select>

          <div className="text-caption text-foreground-muted inline-flex items-center gap-1.5">
            <Search className="h-3.5 w-3.5" />
            {pagination ? `${pagination.total_items} users found` : 'Loading users...'}
          </div>
        </div>
      </Card>

      {error ? (
        <Card className="mb-4 border-red-500/30 bg-red-500/5 p-4">
          <p className="text-body-sm text-red-700">{error}</p>
        </Card>
      ) : null}

      <UserTable items={items} isLoading={isLoading} />

      {!isLoading && pagination && pagination.total_pages > 1 ? (
        <div className="mt-4 flex items-center justify-between">
          <p className="text-caption text-foreground-muted">
            Page {pagination.page} of {pagination.total_pages}
          </p>

          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={!pagination.has_prev}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              Previous
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!pagination.has_next}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
