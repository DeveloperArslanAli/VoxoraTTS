/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');

const dir = path.join('d:', 'Projects', 'TTS', 'src', 'app', 'api', 'video', 'jobs', '[id]');
fs.mkdirSync(dir, { recursive: true });
console.log('Created:', dir);
