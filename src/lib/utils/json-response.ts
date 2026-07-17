/**
 * JSON Response Helpers
 *
 * Standardized JSON response utilities for API routes.
 *
 * Sprint: S2.02 — Token Engine
 */

import { NextResponse } from 'next/server';

/**
 * Create a successful JSON response.
 */
export function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

/**
 * Create an error JSON response.
 */
export function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    {
      success: false,
      error: code ? { code, message } : message,
    },
    { status },
  );
}
