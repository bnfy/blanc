// The offline setup (chromium/windows/offline-setup.ps1), on a clean hosted
// runner: with the network off it installs the browser and Blanc's updater,
// opens nothing, and the updater knows the browser. With the network back the
// updater moves the browser to the version blanc.day offers.
//
// Two controls run first, also with the network off, and must fail: the
// browser's bare installer leaves no updater, and the updater's own setup
// can't fetch a browser.
//
//   node chromium/tests/windows-offline-setup.mjs CANDIDATE_FOLDER RESULTS_FOLDER OFFLINE_SETUP --update=VERSION
//
// It changes the machine's firewall and removes browsers: hosted runners only.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {updaterNames, clientsKey, updaterFolder, registeredApps, installTag} from '../windows/updater-check.mjs';
import {isRunning, pause, regValues, updaterProgram, withoutNetwork} from './lib/windows-state.mjs';

const [candidateFolder, resultsFolder, offlineSetup, option] = process.argv.slice(2);
const update = /^--update=(\d+(?:\.\d+){3})$/.exec(option ?? '')?.[1];
if (!candidateFolder || !resultsFolder || !offlineSetup || !update) throw Error('Usage: windows-offline-setup.mjs CANDIDATE_FOLDER RESULTS_FOLDER OFFLINE_SETUP --update=VERSION');
if (process.platform !== 'win32' || process.env.GITHUB_ACTIONS !== 'true') throw Error('This check runs only on a hosted Windows runner');
const directory = path.resolve(candidateFolder), out = path.resolve(resultsFolder);
if (fs.existsSync(out)) throw Error('Refusing to overwrite earlier results');
fs.mkdirSync(out, {recursive: true});
const candidate = JSON.parse(fs.readFileSync(path.join(directory, 'candidate.json'), 'utf8'));
if (candidate.channel !== 'beta') throw Error('The offline setup check is for a beta candidate');
const names = updaterNames(fs.readFileSync(fileURLToPath(new URL('../blanc/branding/win-beta/updater.gni', import.meta.url)), 'utf8'));
const folder = updaterFolder(process.env.LOCALAPPDATA, names);
const application = path.join(process.env.LOCALAPPDATA, 'Blanc Beta', 'Application');
const record = {candidate: candidate.id, version: candidate.version, update, controls: {}, checks: {}, details: {}};

const state = () => {
  const prefs = path.join(folder, 'prefs.json');
  const version = regValues(clientsKey(names))?.pv ?? null;
  return {
    version,
    browser: version !== null && fs.existsSync(path.join(application, version, 'chrome.dll')),
    updater: updaterProgram(folder) !== null,
    known: fs.existsSync(prefs) && registeredApps(fs.readFileSync(prefs, 'utf8')).includes(names.browserAppId.toLowerCase()),
  };
};
const run = (file, args) => {
  const started = Date.now();
  const {status} = spawnSync(file, args, {timeout: 600000});
  return {exit: status, seconds: Math.round((Date.now() - started) / 1000)};
};
async function clear() {
  spawnSync('taskkill.exe', ['/F', '/T', '/IM', 'chrome.exe'], {stdio: 'ignore'});
  for (const version of fs.existsSync(application) ? fs.readdirSync(application).filter(name => /^\d/.test(name)) : []) {
    const setup = path.join(application, version, 'Installer', 'setup.exe');
    if (fs.existsSync(setup)) spawnSync(setup, ['--uninstall', '--force-uninstall'], {timeout: 300000});
  }
  const updater = updaterProgram(folder);
  if (updater) spawnSync(updater, ['--uninstall'], {timeout: 300000});
  for (let i = 0; i < 60 && (state().browser || state().updater); i++) await pause(1000);
}
const absent = {version: null, browser: false, updater: false, known: false};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let failure = null;
try {
  record.checks.cleanStart = same(state(), absent);
  // A fresh runner profile may lack this key; the updater's setup needs it.
  spawnSync('reg.exe', ['add', 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/f'], {stdio: 'ignore'});
  const install = [`--install=${installTag(names)}`, '--silent', '--enable-logging'];
  await withoutNetwork('https://blanc.day/', async () => {
    const bare = run(path.join(directory, 'mini_installer.exe'), ['--do-not-launch-chrome']);
    record.controls.bareInstaller = {...bare, ...state()};
    await clear();
    const online = run(path.join(directory, 'UpdaterSetup.exe'), install);
    record.controls.onlineSetup = {...online, ...state()};
    await clear();
    record.checks.clearedAfterControls = !state().browser && !state().updater;
    const offline = run(path.resolve(offlineSetup), install);
    record.details.offline = {...offline, ...state()};
    record.checks.opensNothing = !isRunning('chrome.exe');
  });
  const {bareInstaller, onlineSetup} = record.controls;
  record.checks.bareInstallerLeavesNoUpdater = bareInstaller.exit === 0 && bareInstaller.browser && !bareInstaller.updater;
  record.checks.onlineSetupInstallsNoBrowser = !onlineSetup.browser;
  const {offline} = record.details;
  record.checks.offlineExit = offline.exit === 0;
  record.checks.browserInstalled = offline.browser && offline.version === candidate.version;
  record.checks.updaterInstalled = offline.updater;
  record.checks.updaterKnowsTheBrowser = offline.known;

  // The network is back: the updater does the rest by itself.
  spawnSync(updaterProgram(folder), ['--wake', '--enable-logging'], {timeout: 300000});
  for (const end = Date.now() + 10 * 60000; Date.now() < end && state().version !== update;) await pause(5000);
  record.details.updated = state();
  record.checks.updatesItself = record.details.updated.browser && record.details.updated.version === update;
} catch (error) {
  failure = error;
  record.error = String(error.stack || error);
} finally {
  const log = path.join(folder, 'updater.log');
  if (fs.existsSync(log)) fs.copyFileSync(log, path.join(out, 'updater.log'));
  await clear();
}
const checks = Object.values(record.checks);
record.pass = !failure && checks.length === 10 && checks.every(Boolean);
fs.writeFileSync(path.join(out, 'offline-setup.json'), JSON.stringify(record, null, 2) + '\n');
console.log(JSON.stringify(record, null, 2));
if (!record.pass) process.exitCode = 1;
