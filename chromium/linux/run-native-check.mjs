// Runs the fork's native and smoke checks (chromium/tests/native-*.mjs and
// *-smoke.mjs) against an unpacked Linux candidate, for the Linux row
// tracker (readiness plan G2). Like run-suite.mjs it starts one disposable
// D-Bus session with an unlocked Secret Service keyring, where Chromium keeps
// its cookie key, and runs every check in it, each into results/native/<name>.
// Every check runs even if an earlier one fails; the exit status fails if any
// did.
//
//   xvfb-run -a node chromium/linux/run-native-check.mjs CANDIDATE_DIR native-about.mjs,network-privacy-smoke.mjs RESULTS_DIR
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runtimeConfig } from './candidate.mjs';
import { unlockSuiteKeyring } from './run-suite.mjs';
import { sessionEnvironment } from '../tests/lib/linux-seed.mjs';
import { nativeCheckPath, checkOutput } from '../windows/run-native-check.mjs';

export function nativeCheckList(text) {
  const checks = String(text).split(',');
  for (const check of checks) nativeCheckPath('/', check);
  if (new Set(checks).size !== checks.length) throw Error('A check is named twice');
  return checks;
}
export function checkFolder(results, check) {
  return path.join(results, 'native', path.basename(check, '.mjs'));
}

function main([candidateFolder, list, resultsFolder]) {
  const checks = nativeCheckList(list);
  const directory = path.resolve(candidateFolder);
  const config = runtimeConfig(directory, JSON.parse(fs.readFileSync(path.join(directory, 'candidate.json'), 'utf8')));
  const configFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-native-')), 'runtime-config.json');
  fs.writeFileSync(configFile, JSON.stringify(config, null, 2) + '\n');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const failed = [];
  for (const check of checks) {
    const folder = checkFolder(path.resolve(resultsFolder), check);
    const output = checkOutput(check, folder);
    if (output !== folder) fs.mkdirSync(folder, { recursive: true });
    else fs.mkdirSync(path.dirname(folder), { recursive: true });
    console.log(`== ${check}`);
    const run = spawnSync(process.execPath, [nativeCheckPath(root, check), configFile, output], { stdio: 'inherit' });
    if (run.status !== 0) failed.push(check);
  }
  if (failed.length) throw Error(`Native checks failed: ${failed.join(', ')}`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const args = process.argv.slice(2);
    if (args[0] === '--private-session') {
      const { HOME, DBUS_SESSION_BUS_ADDRESS } = process.env;
      if (!DBUS_SESSION_BUS_ADDRESS || !HOME) throw Error('Expected the disposable check session');
      unlockSuiteKeyring();
      main(args.slice(1));
    } else {
      if (args.length !== 3) throw Error('Usage: run-native-check.mjs CANDIDATE_DIR CHECK[,CHECK…] RESULTS_DIR');
      nativeCheckList(args[1]);
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-native-session-'));
      try {
        const env = sessionEnvironment(path.join(scratch, 'home'), process.env);
        if (env.DISPLAY && !env.XAUTHORITY && process.env.HOME) env.XAUTHORITY = path.join(process.env.HOME, '.Xauthority');
        execFileSync('dbus-run-session', ['--', process.execPath, fileURLToPath(import.meta.url), '--private-session', ...args], { env, stdio: 'inherit' });
      } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
    }
  } catch (error) { console.error('run-native-check: ' + error.message); process.exitCode = 1; }
}
