// Blanc and Blanc Player run side by side (spec
// docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md): two
// packaged apps launched together, each with its own window and its own
// single-instance lock, neither handing its launch to the other. macOS only.
//
// Each app runs on a temporary profile (--user-data-dir), never the person's
// real data folders, so this can run on a Mac whose Blanc is in daily use.
// The real folders' names come from each package's identity: Electron names
// userData after the packaged productName, "Blanc" and "Blanc Player".
//   node test/desktop/player-side-by-side-smoke.mjs --blanc /Applications/Blanc.app \
//     --player "dist/mac-arm64/Blanc Player.app" [--evidence out.json]
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { extractFile } = require('@electron/asar');
const { flavorOf } = require('../../src/main/flavor.js');

const option = (name) => { const at = process.argv.indexOf(name); return at === -1 ? null : process.argv[at + 1]; };
const blancApp = option('--blanc');
const playerApp = option('--player');
const evidencePath = option('--evidence');
if (process.platform !== 'darwin' || !blancApp || !playerApp) {
  console.error('usage (macOS): player-side-by-side-smoke.mjs --blanc <Blanc.app> --player <Blanc Player.app> [--evidence out.json]');
  process.exit(2);
}

function identity(app) {
  const metadata = JSON.parse(extractFile(path.join(app, 'Contents/Resources/app.asar'), 'package.json'));
  const info = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', path.join(app, 'Contents/Info.plist')], { encoding: 'utf8' }));
  return { productName: metadata.productName, flavor: flavorOf(metadata), bundleId: info.CFBundleIdentifier,
    executable: path.join(app, 'Contents/MacOS', info.CFBundleExecutable) };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function pages(port) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    return list.filter((target) => target.type === 'page');
  } catch { return null; }
}

function launch(app, port) {
  const who = identity(app);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), `side-by-side-${who.flavor}-`));
  const { ELECTRON_RUN_AS_NODE: ignored, ...env } = process.env; void ignored;
  const child = spawn(who.executable, [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1'],
    { env: { ...env, BLANC_UPDATE_CHANNEL: 'ecs-qualification-disabled' }, stdio: 'ignore' });
  let exited = null;
  child.on('exit', (code, signal) => { exited = { code, signal }; });
  return { who, profile, port, child, exitedState: () => exited };
}

async function stop(run) {
  if (run.exitedState() === null) {
    run.child.kill('SIGTERM');
    for (let i = 0; i < 100 && run.exitedState() === null; i++) await sleep(100);
    if (run.exitedState() === null) run.child.kill('SIGKILL');
  }
  fs.rmSync(run.profile, { recursive: true, force: true });
}

const evidence = { at: new Date().toISOString() };
const blanc = launch(blancApp, 55931);
const player = launch(playerApp, 55932);
try {
  assert.equal(blanc.who.flavor, 'blanc');
  assert.equal(blanc.who.productName, 'Blanc', 'Blanc\'s data folder is "Blanc"');
  assert.equal(player.who.flavor, 'player');
  assert.equal(player.who.productName, 'Blanc Player', 'Player\'s data folder is "Blanc Player"');
  assert.notEqual(blanc.who.bundleId, player.who.bundleId, 'two bundle IDs, so macOS never routes one app\'s launch to the other');

  let blancPages = null; let playerPages = null;
  for (let i = 0; i < 120 && !(blancPages?.length && playerPages?.length); i++) {
    await sleep(500);
    blancPages = await pages(blanc.port);
    playerPages = await pages(player.port);
  }
  assert.ok(blancPages?.length, 'Blanc opened a window');
  assert.ok(playerPages?.length, 'Player opened a window');
  await sleep(3000);
  // Both still running: neither took the other's single-instance lock or quit
  // to hand its launch over.
  assert.equal(blanc.exitedState(), null, 'Blanc is still running beside Player');
  assert.equal(player.exitedState(), null, 'Player is still running beside Blanc');
  Object.assign(evidence, {
    // Only names from the packages and booleans: nothing read from the apps'
    // debugging endpoints is written to the evidence file.
    blanc: { bundleId: blanc.who.bundleId, dataFolder: blanc.who.productName, window: true },
    player: { bundleId: player.who.bundleId, dataFolder: player.who.productName, window: true },
    result: 'pass',
  });
  console.log('player-side-by-side-smoke: Blanc and Blanc Player ran together, each with its own window and lock');
} catch (error) {
  evidence.result = 'fail';
  evidence.error = error.message;
  process.exitCode = 1;
  console.error(`player-side-by-side-smoke: ${error.message}`);
} finally {
  await stop(blanc);
  await stop(player);
  if (evidencePath) fs.writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`);
}
