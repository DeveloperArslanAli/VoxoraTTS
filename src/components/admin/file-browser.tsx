'use client';

import Link from 'next/link';
import { Download, Eye, RefreshCw, Search, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type {
  StorageBucket,
  StorageFileItem,
  StorageFilePagination,
} from '@/types/storage-management';

export interface StorageFileBrowserFilters {
  search: string;
  user: string;
  fileType: string;
  from: string;
  to: string;
  sort: 'name' | 'size' | 'created' | 'user';
  order: 'asc' | 'desc';
}

interface FileBrowserProps {
  bucket: StorageBucket;
  items: StorageFileItem[];
  pagination: StorageFilePagination | null;
  filters: StorageFileBrowserFilters;
  loading: boolean;
  error: string | null;
  deletingPath: string | null;
  onFiltersChange: (patch: Partial<StorageFileBrowserFilters>) => void;
  onApplyFilters: () => void;
  onPageChange: (page: number) => void;
  onRefresh: () => void;
  onDelete: (path: string) => void;
}

function formatSize(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function formatDate(value: string | null) {
  if (!value) return '--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--';
  return date.toLocaleString('en-US');
}

export function FileBrowser({
  bucket,
  items,
  pagination,
  filters,
  loading,
  error,
  deletingPath,
  onFiltersChange,
  onApplyFilters,
  onPageChange,
  onRefresh,
  onDelete,
}: FileBrowserProps) {
  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-h4">File Browser — /{bucket}/</h3>
          <p className="text-caption text-foreground-muted mt-1">
            Search, filter, preview, download, and delete files in this bucket.
          </p>
        </div>

        <Button size="sm" variant="ghost" onClick={onRefresh} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="relative md:col-span-2">
          <Search className="text-foreground-muted absolute top-2.5 left-2.5 h-4 w-4" />
          <input
            placeholder="Search filename"
            value={filters.search}
            onChange={(event) => onFiltersChange({ search: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onApplyFilters();
            }}
            className="border-border bg-surface-card h-10 w-full rounded-md border pr-3 pl-8 text-sm"
          />
        </label>

        <input
          placeholder="User ID"
          value={filters.user}
          onChange={(event) => onFiltersChange({ user: event.target.value })}
          className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
        />

        <input
          placeholder="File Type (e.g. mp3)"
          value={filters.fileType}
          onChange={(event) => onFiltersChange({ fileType: event.target.value })}
          className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
        />

        <input
          type="date"
          value={filters.from}
          onChange={(event) => onFiltersChange({ from: event.target.value })}
          className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
        />

        <input
          type="date"
          value={filters.to}
          onChange={(event) => onFiltersChange({ to: event.target.value })}
          className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
        />

        <select
          value={filters.sort}
          onChange={(event) =>
            onFiltersChange({ sort: event.target.value as StorageFileBrowserFilters['sort'] })
          }
          className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
        >
          <option value="created">Sort: Created</option>
          <option value="size">Sort: Size</option>
          <option value="user">Sort: User</option>
          <option value="name">Sort: Name</option>
        </select>

        <select
          value={filters.order}
          onChange={(event) =>
            onFiltersChange({ order: event.target.value as StorageFileBrowserFilters['order'] })
          }
          className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
        >
          <option value="desc">Order: Desc</option>
          <option value="asc">Order: Asc</option>
        </select>
      </div>

      <div className="flex items-center justify-end">
        <Button size="sm" variant="secondary" onClick={onApplyFilters}>
          Apply Filters
        </Button>
      </div>

      {error ? (
        <div className="border-error/30 bg-error/5 rounded-md border p-3">
          <p className="text-body-sm text-error">{error}</p>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] text-left text-sm">
          <thead>
            <tr className="border-border border-b">
              <th className="py-2 pr-3 font-semibold">Filename</th>
              <th className="py-2 pr-3 font-semibold">Size</th>
              <th className="py-2 pr-3 font-semibold">Owner</th>
              <th className="py-2 pr-3 font-semibold">Created</th>
              <th className="py-2 pr-3 font-semibold">Expires</th>
              <th className="py-2 pr-3 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="text-foreground-muted py-4" colSpan={6}>
                  Loading files...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td className="text-foreground-muted py-4" colSpan={6}>
                  No files found.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.path} className="border-border border-b align-top">
                  <td className="py-3 pr-3">
                    <p className="font-medium">{item.filename}</p>
                    <p className="text-foreground-muted text-caption mt-0.5">{item.path}</p>
                  </td>
                  <td className="py-3 pr-3">{formatSize(item.size_bytes)}</td>
                  <td className="py-3 pr-3">
                    {item.owner_user_id ? (
                      <Link
                        href={`/admin/users/${item.owner_user_id}`}
                        className="text-primary hover:underline"
                      >
                        {item.owner_display_name ?? item.owner_user_id.slice(0, 8)}
                      </Link>
                    ) : (
                      <span className="text-foreground-muted">System</span>
                    )}
                  </td>
                  <td className="py-3 pr-3">{formatDate(item.created_at)}</td>
                  <td className="py-3 pr-3">{formatDate(item.expires_at)}</td>
                  <td className="py-3 pr-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.can_preview && item.signed_url ? (
                        <a
                          href={item.signed_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary hover:bg-primary/10 inline-flex h-8 items-center gap-1 rounded px-2"
                        >
                          <Eye className="h-4 w-4" />
                          Preview
                        </a>
                      ) : null}

                      {item.signed_url ? (
                        <a
                          href={item.signed_url}
                          target="_blank"
                          rel="noreferrer"
                          download
                          className="text-foreground-secondary hover:bg-surface-elevated inline-flex h-8 items-center gap-1 rounded px-2"
                        >
                          <Download className="h-4 w-4" />
                          Download
                        </a>
                      ) : null}

                      <button
                        type="button"
                        disabled={deletingPath === item.path}
                        onClick={() => onDelete(item.path)}
                        className="text-error hover:bg-error/10 inline-flex h-8 items-center gap-1 rounded px-2 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                        {deletingPath === item.path ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-caption text-foreground-muted">
          {pagination
            ? `Page ${pagination.page} of ${pagination.total_pages} · ${pagination.total_items} files`
            : 'Pagination unavailable'}
        </p>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            disabled={!pagination || !pagination.has_prev || loading}
            onClick={() => pagination && onPageChange(pagination.page - 1)}
          >
            Previous
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!pagination || !pagination.has_next || loading}
            onClick={() => pagination && onPageChange(pagination.page + 1)}
          >
            Next
          </Button>
        </div>
      </div>
    </Card>
  );
}
