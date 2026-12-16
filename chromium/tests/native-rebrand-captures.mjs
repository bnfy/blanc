// The Blanc 2.0 rebrand's before-and-after captures on a hosted Windows or
// Linux runner, as a native check (run-native-check.mjs passes a run config
// and a results folder). It assembles two Island folders, the published
// beta's ("before", BLANC_CAPTURES_BEFORE, default the beta.18 tag) and this
// checkout's ("after"), and runs rebrand-captures.mjs for each in Light and
// Dark, one launch per set, into <out>/<before|after>-<light|dark>/.
//   node chromium/tests/native-rebrand-captures.mjs <runtime-config.json> <out>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const [configFile, out] = process.argv.slice(2);
assert.ok(configFile && out, 'usage: native-rebrand-captures.mjs <runtime-config.json> <out>');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const before = process.env.BLANC_CAPTURES_BEFORE || 'chromium-beta-2.0.0-beta.18';
assert.match(before, /^chromium-beta-[0-9A-Za-z.-]+$/, 'BLANC_CAPTURES_BEFORE names a Blanc Beta tag');
const git = (...args) => execFileSync('git', ['-C', root, ...args], {encoding: 'utf8'}).trim();
const assemble = (tree, dir) => execFileSync(process.execPath, [path.join(tree, 'chromium/tools/assets.mjs'), `--out=${dir}`], {cwd: tree, stdio: 'inherit'});

fs.mkdirSync(out, {recursive: true});
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-rebrand-'));
const tree = path.join(work, 'before-tree');
const afterTree = path.join(work, 'after-tree');
// assets.mjs hashes each file and reads served.txt by line; a Windows
// runner's default core.autocrlf would hand it CRLF copies of both trees.
const summary = {platform: process.platform, before, after: git('rev-parse', 'HEAD'), sets: []};
try {
  git('fetch', '--depth=1', '--no-tags', 'origin', `refs/tags/${before}:refs/tags/${before}`);
  git('-c', 'core.autocrlf=false', 'worktree', 'add', '--detach', tree, before);
  git('-c', 'core.autocrlf=false', 'worktree', 'add', '--detach', afterTree, 'HEAD');
  const assets = {before: path.join(work, 'before'), after: path.join(work, 'after')};
  assemble(tree, assets.before);
  assemble(afterTree, assets.after);
  for (const variant of ['before', 'after']) {
    for (const mode of ['light', 'dark']) {
      const folder = path.join(out, `${variant}-${mode}`);
      console.log(`== ${variant} ${mode}`);
      // Blanc Canvas is new in 2.0: beta.18's host has no page to open.
      const leaveOut = variant === 'before' ? ['-canvas'] : [];
      const run = spawnSync(process.execPath, [path.join(root, 'chromium/tests/rebrand-captures.mjs'), configFile, assets[variant], mode, folder, ...leaveOut],
        {stdio: 'inherit', timeout: 20 * 60 * 1000});
      const files = fs.existsSync(folder) ? fs.readdirSync(folder).filter(name => name.endsWith('.png')).sort() : [];
      summary.sets.push({variant, mode, status: run.status ?? null, files});
      if (run.status !== 0) process.exitCode = 1;
    }
  }
} finally {
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  for (const dir of [tree, afterTree]) {
    try { git('worktree', 'remove', '--force', dir); } catch { /* the folder goes below */ }
  }
  fs.rmSync(work, {recursive: true, force: true});
}
