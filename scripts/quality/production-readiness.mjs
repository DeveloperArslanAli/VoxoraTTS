#!/usr/bin/env node

import { spawnSync } from 'node:child_process';

const args = new Set(process.argv.slice(2));
const skipBuild = args.has('--skip-build');

const steps = [
  {
    name: 'Docs Link Integrity',
    command: 'npm run verify:docs',
  },
  {
    name: 'RBAC and Security Baseline',
    command: 'npm run verify:security',
  },
  {
    name: 'Workspace Organization',
    command: 'npm run verify:workspace',
  },
  {
    name: 'Type Check',
    command: 'npm run type-check',
  },
  {
    name: 'Lint',
    command: 'npm run lint',
  },
  {
    name: 'Unit Tests',
    command: 'npm run test:ci',
  },
];

if (!skipBuild) {
  steps.push({
    name: 'Production Build',
    command: 'npm run build',
  });

  steps.push({
    name: 'Route Runtime Verification',
    command: 'npm run verify:routes',
  });
}

const total = steps.length;
console.log('\n========================================');
console.log('VOXORA TTS Production Readiness Gate');
console.log('========================================\n');

for (let index = 0; index < steps.length; index += 1) {
  const step = steps[index];
  console.log(`[${index + 1}/${total}] ${step.name}`);

  const result = spawnSync(step.command, {
    stdio: 'inherit',
    shell: true,
  });

  if (result.status !== 0) {
    console.error(`\n[FAIL] ${step.name} failed with exit code ${result.status ?? 1}.`);
    process.exit(result.status ?? 1);
  }

  console.log(`[PASS] ${step.name}\n`);
}

console.log('========================================');
console.log('All production readiness checks passed.');
console.log('========================================\n');
