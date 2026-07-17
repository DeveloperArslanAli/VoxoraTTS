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

    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    values[key] = value;
  }

  return values;
}

const env = parseEnv(envText);

const requiredClientVars = [
  'NEXT_PUBLIC_FIREBASE_API_KEY',
  'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  'NEXT_PUBLIC_FIREBASE_APP_ID',
];

const adminVars = ['FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY'];

const missingClientVars = requiredClientVars.filter((key) => !env[key]);
const providedAdminVars = adminVars.filter((key) => Boolean(env[key]));
const missingAdminVars = adminVars.filter((key) => !env[key]);

const failures = [];
const warnings = [];

function verifyFirebaseAuthCsp(filePath) {
  if (!fs.existsSync(filePath)) {
    failures.push('next.config.ts not found. Cannot validate CSP compatibility for Firebase Google auth.');
    return;
  }

  const cspSource = fs.readFileSync(filePath, 'utf8');
  const requiredMarkers = [
    'script-src',
    'script-src-elem',
    'https://apis.google.com',
    'https://www.gstatic.com',
    'https://www.googleapis.com',
    'frame-src',
    'https://accounts.google.com',
  ];

  const missing = requiredMarkers.filter((marker) => !cspSource.includes(marker));
  if (missing.length > 0) {
    failures.push(
      `next.config.ts CSP is missing Firebase/Google auth directives: ${missing.join(', ')}`,
    );
  }
}

if (missingClientVars.length > 0) {
  failures.push(`Missing client Firebase vars: ${missingClientVars.join(', ')}`);
}

if (providedAdminVars.length > 0 && missingAdminVars.length > 0) {
  failures.push(
    `Firebase Admin vars must be provided as a full set. Missing: ${missingAdminVars.join(', ')}`,
  );
}

if (
  env.FIREBASE_PROJECT_ID &&
  env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
  env.FIREBASE_PROJECT_ID !== env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
) {
  failures.push(
    'FIREBASE_PROJECT_ID and NEXT_PUBLIC_FIREBASE_PROJECT_ID must match the same Firebase project.',
  );
}

if (env.FIREBASE_PRIVATE_KEY && !env.FIREBASE_PRIVATE_KEY.includes('\\n')) {
  warnings.push(
    'FIREBASE_PRIVATE_KEY does not include escaped newlines. Use a quoted value with \\n sequences.',
  );
}

if (env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN && !env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN.includes('.')) {
  warnings.push('NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN looks unusual. Expected a domain-like value.');
}

verifyFirebaseAuthCsp(path.join(cwd, 'next.config.ts'));

if (failures.length > 0) {
  console.error('\n[FAIL] Firebase credential verification failed:');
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

console.log('[PASS] Firebase credential verification succeeded.');

if (warnings.length > 0) {
  console.log('\nWarnings:');
  for (const warning of warnings) {
    console.log(` - ${warning}`);
  }
}
