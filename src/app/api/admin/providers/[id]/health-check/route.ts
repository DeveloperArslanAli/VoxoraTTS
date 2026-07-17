import { NextRequest } from 'next/server';

import { GET as healthGet, POST as healthPost } from '@/app/api/admin/providers/[id]/health/route';
import { requireAdmin } from '@/lib/auth/api-guard';

// Compatibility alias for legacy endpoint: /api/admin/providers/:id/health-check
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  return healthGet(request, { params });
}

// Compatibility alias for legacy endpoint: /api/admin/providers/:id/health-check
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  return healthPost(request, { params });
}
