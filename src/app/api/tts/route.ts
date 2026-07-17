import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/api-guard';

// POST /api/tts/generate — TTS generation placeholder (S2.05)
export async function POST() {
  const authResult = await requireAuth();
  if (authResult.error) {
    return authResult.error;
  }

  return NextResponse.json({ message: 'TTS API not yet implemented' }, { status: 501 });
}
