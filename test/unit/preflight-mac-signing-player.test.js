'use strict';
// Blanc Player embeds no provisioning profile (spec 2026-11-29), so its
// preflight only needs the pinned signing identity to be installed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const pinned = require('../../package.json').build.mac.identity;

function preflight(identityLines) {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-preflight-player-'));
  try {
    fs.writeFileSync(path.join(bin, 'security'), `#!/bin/sh\ncat <<'OUT'\n${identityLines}\nOUT\n`);
    fs.chmodSync(path.join(bin, 'security'), 0o755);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
    delete env.CSC_LINK; delete env.CSC_NAME;
    return spawnSync(process.execPath, [path.join(__dirname, '../../scripts/preflight-mac-signing.mjs'), '--flavor', 'player'], { env, encoding: 'utf8' });
  } finally { fs.rmSync(bin, { recursive: true, force: true }); }
}

test('Player passes when the pinned identity is installed', { skip: process.platform !== 'darwin' }, () => {
  const result = preflight(`  1) ${pinned} "Developer ID Application: Bananify Creative (XYGUCY4498)"\n     1 valid identities found`);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Blanc Player/);
});

test('Player fails when the pinned identity is missing', { skip: process.platform !== 'darwin' }, () => {
  const result = preflight(`  1) ${'A'.repeat(40)} "Developer ID Application: Someone Else (TEAM000000)"\n     1 valid identities found`);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /pinned/);
});
