import { NextRequest, NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth/api-guard';
import {
  deleteStorageFile,
  getBucketFilePage,
  isValidStorageBucket,
} from '@/lib/services/storage-cleanup';

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 50;

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function isSchemaDependencyError(error: unknown): error is { code: string; message: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'SCHEMA_DEPENDENCY_MISSING'
  );
}

function parseIntParam(raw: string | null, fallback: number) {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parseSort(raw: string | null) {
  if (raw === 'name' || raw === 'size' || raw === 'created' || raw === 'user') {
    return raw;
  }

  return 'created' as const;
}

function parseOrder(raw: string | null) {
  return raw === 'asc' ? ('asc' as const) : ('desc' as const);
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ bucket: string }> },
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { bucket: rawBucket } = await params;
  if (!isValidStorageBucket(rawBucket)) {
    return jsonError('BAD_REQUEST', 'Invalid storage bucket.', 400);
  }

  const { searchParams } = request.nextUrl;

  const page = parseIntParam(searchParams.get('page'), 1);
  const limit = Math.min(MAX_LIMIT, parseIntParam(searchParams.get('limit'), DEFAULT_LIMIT));
  const sort = parseSort(searchParams.get('sort'));
  const order = parseOrder(searchParams.get('order'));

  const search = (searchParams.get('search') ?? '').trim();
  const user = (searchParams.get('user') ?? '').trim() || null;
  const fileType = (searchParams.get('file_type') ?? '').trim().toLowerCase() || null;
  const from = (searchParams.get('from') ?? '').trim() || null;
  const to = (searchParams.get('to') ?? '').trim() || null;

  try {
    const listing = await getBucketFilePage(rawBucket, {
      page,
      limit,
      search,
      sort,
      order,
      user,
      fileType,
      from,
      to,
    });

    return jsonSuccess({
      bucket: rawBucket,
      items: listing.items,
      pagination: listing.pagination,
      filters: {
        page: listing.pagination.page,
        limit: listing.pagination.limit,
        search,
        sort,
        order,
        user,
        file_type: fileType,
        from,
        to,
      },
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error(`[GET /api/admin/storage/${rawBucket}] Failed to list files:`, error);
    return jsonError('INTERNAL_ERROR', 'Failed to load bucket files.', 500);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ bucket: string }> },
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { bucket: rawBucket } = await params;
  if (!isValidStorageBucket(rawBucket)) {
    return jsonError('BAD_REQUEST', 'Invalid storage bucket.', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('BAD_REQUEST', 'Invalid JSON payload.', 400);
  }

  const path =
    typeof body === 'object' && body !== null && 'path' in body && typeof body.path === 'string'
      ? body.path.trim()
      : '';

  if (!path) {
    return jsonError('VALIDATION_ERROR', 'File path is required.', 422);
  }

  try {
    const result = await deleteStorageFile(rawBucket, path);

    if (!result.deleted) {
      return jsonError('PROTECTED_FILE', result.reason ?? 'File cannot be deleted.', 409);
    }

    return jsonSuccess({
      bucket: rawBucket,
      path,
      deleted: true,
      deleted_at: new Date().toISOString(),
    });
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error(`[DELETE /api/admin/storage/${rawBucket}] Failed to delete file:`, error);
    return jsonError('INTERNAL_ERROR', 'Failed to delete file.', 500);
  }
}
