#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Backward-compatible build verification entrypoint.
 */

const { spawnSync } = require('child_process');
const path = require('path');

const projectDir = path.resolve(__dirname, '..');
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const result = spawnSync(npmCommand, ['run', 'verify:prod'], {
  cwd: projectDir,
  stdio: 'inherit',
  shell: false,
});

process.exit(result.status ?? 1);
