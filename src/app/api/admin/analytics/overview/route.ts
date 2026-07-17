import { GET as overviewGet } from '@/app/api/admin/overview/route';
import { requireAdmin } from '@/lib/auth/api-guard';

// Compatibility alias for legacy endpoint: /api/admin/analytics/overview
export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  return overviewGet();
}
