/**
 * Profile API Route
 *
 * GET  /api/profile — Fetch current user profile with subscription & plan data
 * PATCH /api/profile — Update display name
 *
 * All requests require authentication via requireAuth().
 * RLS enforces row-level access at the database level.
 *
 * Sprint: S1.09 — Profile Management
 * @see docs/08-API-SPECIFICATION.md — Profile Endpoints
 */

import { NextRequest, NextResponse } from 'next/server';

import { requireAuth } from '@/lib/auth/api-guard';
import { createClient } from '@/lib/supabase/server';
import { updateProfileSchema } from '@/lib/validators/profile';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

// ---------------------------------------------------------------------------
// GET /api/profile
// ---------------------------------------------------------------------------

export async function GET() {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    const { user } = authResult;
    const supabase = await createClient();

    // Fetch profile with subscription + plan data (joined)
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select(
        `
        *,
        subscriptions (
          id,
          plan_id,
          token_balance,
          tokens_used,
          billing_cycle_day,
          status,
          started_at,
          expires_at,
          plans (
            id,
            name,
            slug,
            monthly_tokens,
            price_pkr,
            max_voice_profiles,
            features
          )
        )
      `,
      )
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      console.error('[GET /api/profile] Profile fetch error:', profileError?.message);
      return jsonError('NOT_FOUND', 'Profile not found.', 404);
    }

    // Flatten subscription data for the response
    const subscription = Array.isArray(profile.subscriptions)
      ? (profile.subscriptions[0] ?? null)
      : profile.subscriptions;

    const plan = subscription?.plans
      ? Array.isArray(subscription.plans)
        ? subscription.plans[0]
        : subscription.plans
      : null;

    return jsonSuccess({
      id: profile.id,
      display_name: profile.display_name,
      avatar_url: profile.avatar_url,
      role: profile.role,
      status: profile.status,
      created_at: profile.created_at,
      updated_at: profile.updated_at,
      subscription: subscription
        ? {
            id: subscription.id,
            plan_name: plan?.name ?? 'Unknown',
            plan_slug: plan?.slug ?? 'unknown',
            monthly_tokens: plan?.monthly_tokens ?? 0,
            token_balance: subscription.token_balance,
            tokens_used: subscription.tokens_used,
            billing_cycle_day: subscription.billing_cycle_day,
            status: subscription.status,
            started_at: subscription.started_at,
            expires_at: subscription.expires_at,
          }
        : null,
    });
  } catch (error) {
    console.error('[GET /api/profile] Unexpected error:', error);
    return jsonError('INTERNAL_ERROR', 'An unexpected error occurred.', 500);
  }
}

// ---------------------------------------------------------------------------
// PATCH /api/profile
// ---------------------------------------------------------------------------

export async function PATCH(request: NextRequest) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    const { user } = authResult;

    // Parse request body
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError('BAD_REQUEST', 'Invalid JSON body.', 400);
    }

    // Validate with Zod
    const result = updateProfileSchema.safeParse(body);
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      return jsonError('VALIDATION_ERROR', firstIssue?.message ?? 'Validation failed.', 422);
    }

    const { display_name } = result.data;

    // Update profile — RLS ensures the user can only update their own row
    // and prevents changing role/status fields.
    const supabase = await createClient();
    const { data: updated, error: updateError } = await supabase
      .from('profiles')
      .update({
        display_name,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id)
      .select('*')
      .single();

    if (updateError || !updated) {
      console.error('[PATCH /api/profile] Update error:', updateError?.message);
      return jsonError('UPDATE_FAILED', 'Failed to update profile.', 500);
    }

    return jsonSuccess({
      id: updated.id,
      display_name: updated.display_name,
      avatar_url: updated.avatar_url,
      role: updated.role,
      status: updated.status,
      created_at: updated.created_at,
      updated_at: updated.updated_at,
    });
  } catch (error) {
    console.error('[PATCH /api/profile] Unexpected error:', error);
    return jsonError('INTERNAL_ERROR', 'An unexpected error occurred.', 500);
  }
}
