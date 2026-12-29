const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../..');
const guide = fs.readFileSync(path.join(root, 'AGENTS.md'));

// Codex loads only this much of AGENTS.md (its project_doc_max_bytes default),
// and in December 2026 the branch rules sat past it.
const CODEX_READS = 32 * 1024;

test('Codex receives the working guide and the rules for anything public', () => {
  const loaded = guide.subarray(0, CODEX_READS).toString('utf8');
  for (const text of [
    '### 1. Choose the branch before you edit',
    '### 2. Releases',
    '### 3. Keep the repository tidy',
    '**Clean up as soon as work lands, without being asked.**',
    '### 4. How to write to the owner',
    '### 5. "Cleanup and archive"',
    '7. **Archive this chat**',
    '**Owner review before social publication',
    '**Marketing claims must be release-backed.**',
  ]) assert.ok(loaded.includes(text), `${text} must start within the first 32 KB of AGENTS.md`);
});

test('every file the working guide names exists', () => {
  const text = guide.toString('utf8');
  const section = text.slice(text.indexOf('## Start here'), text.indexOf('**Blancmail website'));
  const named = [...section.matchAll(/`((?:docs|site|chromium|ios|src|build|test|cloudflare|tokens|settings-schema|copy)\/[^`*<>\s]*)`/g)];
  assert.ok(named.length > 15);
  for (const [, file] of named.filter(([, name]) => name !== 'chromium/next')) assert.ok(fs.existsSync(path.join(root, file)), `${file} is missing`);
});
