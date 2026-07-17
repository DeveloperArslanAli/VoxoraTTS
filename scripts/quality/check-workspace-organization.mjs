#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');

const forbiddenPaths = [
  'scripts/pending-video-jobs-route.ts',
  'scripts/pending-video-jobs-id-route.ts',
  'scripts/pending-video-jobs-test.ts',
  'setup-s4.05.bat',
  'src/app/(dashboard)/voices',
  'src/app/api/voices',
  'src/app/api/styles',
  'src/app/api/video',
  'src/components/features/generate/voice-selector.tsx',
  'src/components/features/generate/style-preset-picker.tsx',
  'src/components/features/generate/style-preset-selector.tsx',
  'src/components/features/generate/style-preview.tsx',
  'src/components/features/generate/style-sliders.tsx',
  'src/lib/styles',
  'src/lib/video',
  'src/lib/validators/audio-validator.ts',
  'src/lib/validators/style-preset.ts',
  'src/lib/validators/voice-library.ts',
  'src/lib/validators/voice-profile.ts',
  'src/types/style-preset.ts',
  'src/types/voice.ts',
];

const requiredPaths = [
  'scripts/quality/check-doc-links.mjs',
  'scripts/quality/check-rbac-security.mjs',
  'scripts/quality/check-workspace-organization.mjs',
  'scripts/quality/production-readiness.mjs',
  'src/app/api/tts/generate/route.ts',
  'src/lib/auth/api-guard.ts',
  'docs/15-PRODUCTION-READINESS-GATE.md',
  'docs/sprints/phase-2-core-tts',
  'docs/sprints/phase-3-voice-cloning',
  'docs/sprints/phase-5-admin-operations',
];

const failures = [];

for (const relativePath of forbiddenPaths) {
  const fullPath = path.join(repoRoot, relativePath);
  if (fs.existsSync(fullPath)) {
    failures.push(`Forbidden legacy artifact still exists: ${relativePath}`);
  }
}

for (const relativePath of requiredPaths) {
  const fullPath = path.join(repoRoot, relativePath);
  if (!fs.existsSync(fullPath)) {
    failures.push(`Required production artifact is missing: ${relativePath}`);
  }
}

const readmePath = path.join(repoRoot, 'README.md');
if (fs.existsSync(readmePath)) {
  const readme = fs.readFileSync(readmePath, 'utf8');
  if (readme.includes('|   |-- voices/') || readme.includes('|   |-- styles/')) {
    failures.push('README.md still describes legacy voices/styles API folders as active.');
  }
}

if (failures.length > 0) {
  console.error('\n[FAIL] Workspace organization validation failed:');
  for (const failure of failures) {
    console.error(` - ${failure}`);
  }
  process.exit(1);
}

console.log('[PASS] Workspace organization validated for TTS-only production scope.');
