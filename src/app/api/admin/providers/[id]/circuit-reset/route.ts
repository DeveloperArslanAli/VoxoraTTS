import { NextRequest } from 'next/server';

import { POST as overridePost } from '@/app/api/admin/circuit-breaker/[providerId]/override/route';
import { requireAdmin } from '@/lib/auth/api-guard';

// Compatibility alias for legacy endpoint: /api/admin/providers/:id/circuit-reset
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;

  const headers = new Headers(request.headers);
  headers.set('content-type', 'application/json');

  const forwarded = new NextRequest(request.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'reset' }),
  });

  return overridePost(forwarded, {
    params: Promise.resolve({ providerId: id }),
  });
}
