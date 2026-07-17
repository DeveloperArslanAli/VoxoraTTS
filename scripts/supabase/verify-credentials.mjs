#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const cwd = process.cwd();
const envLocalPath = path.join(cwd, '.env.local');

if (!fs.existsSync(envLocalPath)) {
  console.error('[FAIL] .env.local not found. Copy .env.example to .env.local first.');
  process.exit(1);
}

const envText = fs.readFileSync(envLocalPath, 'utf8');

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

const fileEnv = parseEnv(envText);
const env = { ...process.env, ...fileEnv };

const requiredVars = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
];

const placeholderSnippets = [
  'your-project',
  'your-supabase',
  'your-',
  'example',
  'replace-me',
  'change-me',
  '<',
  '>',
];

function isPlaceholder(value) {
  const normalized = String(value ?? '')
    .trim()
    .toLowerCase();

  if (!normalized) return true;
  return placeholderSnippets.some((snippet) => normalized.includes(snippet));
}

function formatSnippet(value) {
  const text = String(value ?? '');
  if (text.length <= 12) return '***';
  return `${text.slice(0, 4)}...${text.slice(-4)}`;
}

const failures = [];
const warnings = [];

for (const key of requiredVars) {
  if (!env[key] || !String(env[key]).trim()) {
    failures.push(`Missing required Supabase variable: ${key}`);
    continue;
  }

  if (isPlaceholder(env[key])) {
    failures.push(`${key} appears to be a placeholder value. Use real Supabase credentials.`);
  }
}

const supabaseUrl = String(env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
let parsedUrl = null;

if (supabaseUrl) {
  try {
    parsedUrl = new URL(supabaseUrl);
  } catch {
    failures.push('NEXT_PUBLIC_SUPABASE_URL is not a valid URL.');
  }
}

if (parsedUrl && !['http:', 'https:'].includes(parsedUrl.protocol)) {
  failures.push('NEXT_PUBLIC_SUPABASE_URL must start with http:// or https://.');
}

if (
  env.SUPABASE_PUBLISHABLE_KEY &&
  String(env.SUPABASE_PUBLISHABLE_KEY).trim() &&
  isPlaceholder(env.SUPABASE_PUBLISHABLE_KEY)
) {
  warnings.push('SUPABASE_PUBLISHABLE_KEY is set but looks like a placeholder value.');
}

if (failures.length > 0) {
  console.error('\n[FAIL] Supabase credential verification failed:');
  for (const failure of failures) {
    console.error(` - ${failure}`);
  }

  if (warnings.length > 0) {
    console.error('\nWarnings:');
    for (const warning of warnings) {
      console.error(` - ${warning}`);
    }
  }

  process.exit(1);
}

async function verifyRestAccess(name, key) {
  const baseUrl = supabaseUrl.replace(/\/+$/, '');
  const endpoint = `${baseUrl}/rest/v1/plans?select=id&limit=1`;

  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    const bodyText = await response.text();
    const snippet = bodyText.slice(0, 240).replace(/\s+/g, ' ').trim();
    throw new Error(
      `${name} credential rejected (HTTP ${response.status}). Response: ${snippet || 'empty body'}`,
    );
  }
}

try {
  await verifyRestAccess('Anon key', env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await verifyRestAccess('Service role key', env.SUPABASE_SERVICE_ROLE_KEY);
} catch (error) {
  console.error('\n[FAIL] Supabase connectivity verification failed:');
  console.error(` - ${error instanceof Error ? error.message : String(error)}`);
  console.error(
    ` - URL: ${supabaseUrl}`,
  );
  console.error(
    ` - Anon key: ${formatSnippet(env.NEXT_PUBLIC_SUPABASE_ANON_KEY)}`,
  );
  console.error(
    ` - Service key: ${formatSnippet(env.SUPABASE_SERVICE_ROLE_KEY)}`,
  );
  process.exit(1);
}

console.log('[PASS] Supabase credential verification succeeded.');

if (warnings.length > 0) {
  console.log('\nWarnings:');
  for (const warning of warnings) {
    console.log(` - ${warning}`);
  }
}
