#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');
const docsRoot = path.join(repoRoot, 'docs');

const markdownFiles = new Set();
if (fs.existsSync(docsRoot)) {
  walkDirectory(docsRoot, (filePath) => {
    if (filePath.endsWith('.md')) {
      markdownFiles.add(filePath);
    }
  });
}

for (const rootFile of ['README.md', 'PENDING_FILES.md']) {
  const filePath = path.join(repoRoot, rootFile);
  if (fs.existsSync(filePath)) {
    markdownFiles.add(filePath);
  }
}

const sortedFiles = Array.from(markdownFiles).sort((a, b) => a.localeCompare(b));
const anchorCache = new Map();
const missingFileLinks = [];
const missingAnchors = [];
let totalLinksChecked = 0;

for (const markdownPath of sortedFiles) {
  const fileContent = fs.readFileSync(markdownPath, 'utf8');
  const lines = fileContent.split(/\r?\n/);
  let inFence = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      continue;
    }

    if (inFence) {
      continue;
    }

    const linkRegex = /\[[^\]]*\]\(([^)]+)\)/g;
    let match = linkRegex.exec(line);

    while (match) {
      const rawTarget = sanitizeLinkTarget(match[1]);

      if (!rawTarget || isExternalLink(rawTarget)) {
        match = linkRegex.exec(line);
        continue;
      }

      totalLinksChecked += 1;

      const [rawRelative, rawAnchor] = splitAnchor(rawTarget);
      const targetPath = rawRelative
        ? path.resolve(path.dirname(markdownPath), decodeURIComponent(rawRelative))
        : markdownPath;

      const fileExists = fs.existsSync(targetPath);
      if (!fileExists) {
        missingFileLinks.push({
          source: toRelativeRepoPath(markdownPath),
          line: index + 1,
          target: rawTarget,
        });
        match = linkRegex.exec(line);
        continue;
      }

      if (rawAnchor) {
        const expectedAnchor = decodeURIComponent(rawAnchor).toLowerCase();
        const availableAnchors = getAnchors(targetPath, anchorCache);

        if (!availableAnchors.has(expectedAnchor)) {
          missingAnchors.push({
            source: toRelativeRepoPath(markdownPath),
            line: index + 1,
            target: `${toRelativeRepoPath(targetPath)}#${expectedAnchor}`,
          });
        }
      }

      match = linkRegex.exec(line);
    }
  }
}

if (missingFileLinks.length > 0 || missingAnchors.length > 0) {
  console.error('\n[FAIL] Documentation link validation failed.');

  if (missingFileLinks.length > 0) {
    console.error('\nMissing file targets:');
    for (const item of missingFileLinks) {
      console.error(` - ${item.source}:${item.line} -> ${item.target}`);
    }
  }

  if (missingAnchors.length > 0) {
    console.error('\nMissing anchors:');
    for (const item of missingAnchors) {
      console.error(` - ${item.source}:${item.line} -> ${item.target}`);
    }
  }

  process.exit(1);
}

console.log(
  `[PASS] Documentation links verified: ${sortedFiles.length} files, ${totalLinksChecked} links checked.`,
);

function walkDirectory(directoryPath, onFile) {
  const entries = fs.readdirSync(directoryPath, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) {
      walkDirectory(fullPath, onFile);
      continue;
    }
    onFile(fullPath);
  }
}

function sanitizeLinkTarget(rawTarget) {
  const trimmed = rawTarget.trim();
  if (!trimmed) return '';

  const unwrapped =
    trimmed.startsWith('<') && trimmed.endsWith('>') ? trimmed.slice(1, trimmed.length - 1) : trimmed;

  const [firstToken] = unwrapped.split(/\s+/);
  return firstToken ?? '';
}

function splitAnchor(linkTarget) {
  const hashIndex = linkTarget.indexOf('#');
  if (hashIndex === -1) {
    return [linkTarget, ''];
  }
  return [linkTarget.slice(0, hashIndex), linkTarget.slice(hashIndex + 1)];
}

function isExternalLink(linkTarget) {
  return /^(https?:|mailto:|tel:|data:|javascript:)/i.test(linkTarget);
}

function toRelativeRepoPath(absolutePath) {
  return path.relative(repoRoot, absolutePath).split(path.sep).join('/');
}

function getAnchors(filePath, cache) {
  const cacheKey = path.resolve(filePath);
  const cached = cache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const fileContent = fs.readFileSync(cacheKey, 'utf8');
  const lines = fileContent.split(/\r?\n/);
  const anchors = new Set();
  const duplicateCounts = new Map();
  let inFence = false;

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      continue;
    }

    if (inFence) {
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (!headingMatch) {
      continue;
    }

    const slugBase = slugifyHeading(headingMatch[1]);
    if (!slugBase) {
      continue;
    }

    const count = duplicateCounts.get(slugBase) ?? 0;
    const slug = count === 0 ? slugBase : `${slugBase}-${count}`;
    duplicateCounts.set(slugBase, count + 1);
    anchors.add(slug);
  }

  cache.set(cacheKey, anchors);
  return anchors;
}

function slugifyHeading(text) {
  return text
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{Letter}\p{Number}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}
