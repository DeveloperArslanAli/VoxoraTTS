import { NextResponse } from 'next/server';

// POST /api/auth/callback — Auth callback placeholder (S1.05/S1.06)
export async function POST() {
  return NextResponse.json({ message: 'Auth callback not yet implemented' }, { status: 501 });
}
