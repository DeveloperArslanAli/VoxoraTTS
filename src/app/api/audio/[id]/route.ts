/**
 * GET /api/audio/:id — Secure Audio Download Endpoint
 *
 * Authenticates the user, verifies file ownership, and returns a
 * fresh signed URL for downloading/streaming the audio file.
 *
 * Responses:
 *   200 — Signed URL with metadata
 *   401 — Not authenticated
 *   404 — File not found or not owned by user
 *   410 — File expired (past retention period)
 *
 * @see docs/sprints/phase-2-core-tts/S2.08-audio-storage-delivery.md §3.5
 * Sprint: S2.08 — Audio Storage & Delivery
 */

import { NextResponse } from 'next/server';

import { requireAuth } from '@/lib/auth/api-guard';
import { getAudioFileForUser } from '@/lib/services/audio-storage';
import { getSignedAudioUrl } from '@/lib/services/url-signer';

export const dynamic = 'force-dynamic';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function jsonSuccess(data: Record<string, unknown>, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    // 1. Authenticate
    const { user, error: authError } = await requireAuth();
    if (authError) return authError;

    const { id: fileId } = await params;

    // 2. Look up file — scoped to the authenticated user
    const file = await getAudioFileForUser(fileId, user!.id);

    if (!file) {
      return jsonError('NOT_FOUND', 'Audio file not found.', 404);
    }

    // 3. Check expiry
    const now = new Date();
    const expiresAt = new Date(file.expires_at);
    if (expiresAt < now) {
      return jsonError('EXPIRED', 'This audio file has expired and is no longer available.', 410);
    }

    // 4. Generate fresh signed URL
    const { signedUrl, expiresAt: urlExpiresAt } = await getSignedAudioUrl(file.storage_path);

    // 5. Return metadata + signed URL
    return jsonSuccess({
      id: file.id,
      format: file.format,
      duration_sec: file.duration_sec,
      file_size_bytes: file.file_size_bytes,
      signed_url: signedUrl,
      url_expires_at: urlExpiresAt,
      file_expires_at: file.expires_at,
      created_at: file.created_at,
    });
  } catch (err) {
    console.error('[GET /api/audio/:id] Error:', err);
    return jsonError('INTERNAL_ERROR', 'Failed to retrieve audio file.', 500);
  }
}
