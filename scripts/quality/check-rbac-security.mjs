#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');

const fileChecks = [
  {
    file: 'src/config/routes.ts',
    patterns: [
      'ADMIN_ROUTES',
      'ADMIN_API_PREFIXES',
      'TTS_ONLY_DISABLED_API_PREFIXES',
      'TTS_ONLY_DISABLED_PAGE_PREFIXES',
      "'/admin'",
      "'/api/admin'",
      "'/api/video'",
      "'/api/voices'",
      "'/api/styles'",
      "'/api/media'",
      "'/api/templates'",
      "'/voices'",
    ],
  },
  {
    file: 'src/proxy.ts',
    patterns: [
      'isPublicRoute',
      'isAdminRoute',
      'isDisabledInTtsOnlyMode',
      'FEATURE_DISABLED',
      'FORBIDDEN',
      'checkRateLimit',
      'getRateLimitConfig',
    ],
  },
  {
    file: 'src/lib/auth/api-guard.ts',
    patterns: ['export async function requireAuth', 'export async function requireAdmin'],
  },
  {
    file: 'src/app/api/admin/route.ts',
    patterns: ['requireAdmin', 'authResult.error'],
  },
  {
    file: 'next.config.ts',
    patterns: [
      'Content-Security-Policy',
      'script-src',
      'script-src-elem',
      'https://apis.google.com',
      'https://www.gstatic.com',
      'https://www.googleapis.com',
      'frame-src',
      'https://accounts.google.com',
      'https://*.firebaseapp.com',
      'https://*.web.app',
      'X-Frame-Options',
      'Strict-Transport-Security',
      'Permissions-Policy',
      'poweredByHeader: false',
      'reactStrictMode: true',
    ],
  },
];

const requiredEnvVars = [
  'NEXT_PUBLIC_APP_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'NEXT_PUBLIC_FIREBASE_API_KEY',
  'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  'NEXT_PUBLIC_FIREBASE_APP_ID',
  'TTS_PRIMARY_API_KEY',
  'TTS_BACKUP_API_KEY',
  'TTS_GCP_CLIENT_EMAIL',
  'TTS_GCP_PRIVATE_KEY',
  'CRON_SECRET',
];

const failures = [];

for (const check of fileChecks) {
  const filePath = path.join(repoRoot, check.file);
  if (!fs.existsSync(filePath)) {
    failures.push(`${check.file} is missing.`);
    continue;
  }

  const content = fs.readFileSync(filePath, 'utf8');
  for (const pattern of check.patterns) {
    if (!content.includes(pattern)) {
      failures.push(`${check.file} does not include required security marker: ${pattern}`);
    }
  }
}

const envFilePath = path.join(repoRoot, '.env.example');
if (!fs.existsSync(envFilePath)) {
  failures.push('.env.example is missing.');
} else {
  const envContent = fs.readFileSync(envFilePath, 'utf8');
  const presentKeys = new Set();

  for (const line of envContent.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const keyMatch = trimmed.match(/^([A-Z0-9_]+)=/);
    if (keyMatch?.[1]) {
      presentKeys.add(keyMatch[1]);
    }
  }

  for (const key of requiredEnvVars) {
    if (!presentKeys.has(key)) {
      failures.push(`.env.example is missing required variable: ${key}`);
    }
  }
}

if (failures.length > 0) {
  console.error('\n[FAIL] RBAC/security validation failed:');
  for (const failure of failures) {
    console.error(` - ${failure}`);
  }
  process.exit(1);
}

console.log('[PASS] RBAC/security baseline validated.');
