import { NextRequest, NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth/api-guard';
import {
  executeBucketCleanup,
  isValidStorageBucket,
  previewBucketCleanup,
} from '@/lib/services/storage-cleanup';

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

function parseEmergencyFromSearch(searchParams: URLSearchParams) {
  return (searchParams.get('emergency') ?? 'false').toLowerCase() === 'true';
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

  const emergency = parseEmergencyFromSearch(request.nextUrl.searchParams);
  if (emergency && rawBucket !== 'tmp') {
    return jsonError(
      'VALIDATION_ERROR',
      'Emergency cleanup mode is only supported for tmp bucket.',
      422,
    );
  }

  try {
    const preview = await previewBucketCleanup(rawBucket, { emergency });

    return jsonSuccess({
      ...preview,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error(
      `[GET /api/admin/storage/${rawBucket}/cleanup] Failed to preview cleanup:`,
      error,
    );
    return jsonError('INTERNAL_ERROR', 'Failed to preview cleanup.', 500);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ bucket: string }> },
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { bucket: rawBucket } = await params;
  if (!isValidStorageBucket(rawBucket)) {
    return jsonError('BAD_REQUEST', 'Invalid storage bucket.', 400);
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const emergency =
    typeof body === 'object' && body !== null && 'emergency' in body && body.emergency === true;

  if (emergency && rawBucket !== 'tmp') {
    return jsonError(
      'VALIDATION_ERROR',
      'Emergency cleanup mode is only supported for tmp bucket.',
      422,
    );
  }

  try {
    const result = await executeBucketCleanup(rawBucket, { emergency });

    return jsonSuccess({
      ...result,
      emergency,
    });
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error(
      `[POST /api/admin/storage/${rawBucket}/cleanup] Failed to execute cleanup:`,
      error,
    );
    return jsonError('INTERNAL_ERROR', 'Failed to execute cleanup.', 500);
  }
}
