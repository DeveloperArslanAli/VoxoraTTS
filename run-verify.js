#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Backward-compatible verification entrypoint.
 * Execute with: node run-verify.js
 */

const { spawnSync } = require('child_process');

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npmCommand, ['run', 'verify:prod'], {
  stdio: 'inherit',
  shell: false,
});

process.exit(result.status ?? 1);
