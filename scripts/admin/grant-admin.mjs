#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

import { createClient } from '@supabase/supabase-js';

const cwd = process.cwd();
const args = process.argv.slice(2);

function usage() {
  console.log('Usage: npm run admin:grant -- --email <google-account-email>');
  console.log('   or: npm run admin:grant -- <google-account-email>');
  console.log('   or: npm run admin:grant -- --user-id <supabase-user-uuid> [--display-name "Name"]');
  console.log('   or: node scripts/admin/grant-admin.mjs --email <google-account-email>');
}

function getArg(flag) {
  const inline = args.find((arg) => arg.startsWith(`${flag}=`));
  if (inline) return inline.slice(flag.length + 1);

  const index = args.indexOf(flag);
  if (index === -1) return undefined;
  return args[index + 1];
}

function parseEnv(content) {
  const values = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eq = line.indexOf('=');
    if (eq <= 0) continue;

    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    values[key] = value;
  }

  return values;
}

function loadEnv() {
  const envLocalPath = path.join(cwd, '.env.local');
  if (!fs.existsSync(envLocalPath)) {
    return { ...process.env };
  }

  const fileEnv = parseEnv(fs.readFileSync(envLocalPath, 'utf8'));
  return { ...fileEnv, ...process.env };
}

function validateUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validateEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function findUserByEmail(supabase, email) {
  const target = email.toLowerCase();

  let page = 1;
  const perPage = 200;

  while (page <= 50) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });

    if (error) {
      throw new Error(`Failed to list users: ${error.message}`);
    }

    const users = data?.users ?? [];
    const match = users.find((user) => user.email?.toLowerCase() === target);
    if (match) return match;

    if (users.length < perPage) break;
    page += 1;
  }

  return null;
}

async function getUserById(supabase, userId) {
  const { data, error } = await supabase.auth.admin.getUserById(userId);

  if (error) {
    throw new Error(`Failed to fetch user by id: ${error.message}`);
  }

  return data?.user ?? null;
}

async function main() {
  if (args.includes('--help') || args.includes('-h')) {
    usage();
    process.exit(0);
  }

  // npm can consume known flags (e.g. --email) and only forward values.
  // Accept npm_config fallbacks and a single positional identifier.
  const emailFromArg = (getArg('--email') ?? '').trim();
  const emailFromNpmConfig = String(process.env.npm_config_email ?? '').trim();

  let emailArg = emailFromArg.toLowerCase();
  if (!emailArg && emailFromNpmConfig && emailFromNpmConfig !== 'true') {
    emailArg = emailFromNpmConfig.toLowerCase();
  }

  const userIdFromArg = (getArg('--user-id') ?? '').trim();
  const userIdFromNpmConfig = String(
    process.env.npm_config_user_id ?? process.env.npm_config_userid ?? '',
  ).trim();

  let userIdArg = userIdFromArg;
  if (!userIdArg && userIdFromNpmConfig && userIdFromNpmConfig !== 'true') {
    userIdArg = userIdFromNpmConfig;
  }

  const displayNameFromArg = (getArg('--display-name') ?? '').trim();
  const displayNameFromNpmConfig = String(
    process.env.npm_config_display_name ?? process.env.npm_config_displayname ?? '',
  ).trim();

  const displayNameArg =
    displayNameFromArg ||
    (displayNameFromNpmConfig && displayNameFromNpmConfig !== 'true'
      ? displayNameFromNpmConfig
      : '');

  if (!emailArg && !userIdArg) {
    const positionalIdentifier = (args.find((arg) => !arg.startsWith('-')) ?? '').trim();

    if (positionalIdentifier) {
      if (validateEmail(positionalIdentifier)) {
        emailArg = positionalIdentifier.toLowerCase();
      } else if (validateUuid(positionalIdentifier)) {
        userIdArg = positionalIdentifier;
      } else {
        console.error(`[FAIL] Invalid identifier: ${positionalIdentifier}`);
        console.error('Provide a valid email or Supabase user id.');
        usage();
        process.exit(1);
      }
    }
  }

  if (!emailArg && !userIdArg) {
    console.error('[FAIL] Provide either --email or --user-id.');
    usage();
    process.exit(1);
  }

  if (emailArg && !validateEmail(emailArg)) {
    console.error(`[FAIL] Invalid email: ${emailArg}`);
    process.exit(1);
  }

  if (userIdArg && !validateUuid(userIdArg)) {
    console.error(`[FAIL] Invalid user id: ${userIdArg}`);
    process.exit(1);
  }

  const env = loadEnv();
  const supabaseUrl = String(env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
  const serviceRoleKey = String(env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();

  if (!supabaseUrl || !serviceRoleKey) {
    console.error('[FAIL] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment/.env.local.');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const user = userIdArg
    ? await getUserById(supabase, userIdArg)
    : await findUserByEmail(supabase, emailArg);

  if (!user) {
    if (emailArg) {
      console.error(`[FAIL] No auth user found for email: ${emailArg}`);
      console.error('Sign in once via /login with that Google account, then run this command again.');
    } else {
      console.error(`[FAIL] No auth user found for id: ${userIdArg}`);
    }
    process.exit(1);
  }

  const { data: existingProfile, error: existingProfileError } = await supabase
    .from('profiles')
    .select('id, display_name, role, status')
    .eq('id', user.id)
    .maybeSingle();

  if (existingProfileError) {
    throw new Error(`Failed to read profile: ${existingProfileError.message}`);
  }

  const defaultDisplayName =
    displayNameArg ||
    existingProfile?.display_name ||
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email?.split('@')[0] ||
    'Admin';

  const { error: upsertError } = await supabase.from('profiles').upsert(
    {
      id: user.id,
      display_name: defaultDisplayName,
      role: 'admin',
      status: 'active',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  );

  if (upsertError) {
    throw new Error(`Failed to grant admin role: ${upsertError.message}`);
  }

  const { data: finalProfile, error: finalProfileError } = await supabase
    .from('profiles')
    .select('id, role, status, display_name')
    .eq('id', user.id)
    .single();

  if (finalProfileError) {
    throw new Error(`Failed to verify admin grant: ${finalProfileError.message}`);
  }

  console.log('[PASS] Admin role granted.');
  console.log(`- user_id: ${finalProfile.id}`);
  console.log(`- email: ${user.email ?? '(unknown)'}`);
  console.log(`- role: ${finalProfile.role}`);
  console.log(`- status: ${finalProfile.status}`);
  console.log(`- display_name: ${finalProfile.display_name ?? '(null)'}`);
  console.log('');
  console.log('Admin credentials for this project:');
  console.log(`- Login method: Google OAuth (/login)`);
  console.log(`- Email: ${user.email ?? '(your Google email)'}`);
  console.log('- Password: N/A (Google-managed, not stored in this app)');
}

main().catch((error) => {
  console.error('[FAIL] admin:grant failed.');
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
