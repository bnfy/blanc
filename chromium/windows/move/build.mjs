// Builds the program that moves someone from Blanc 1 to Blanc 2 on Windows
// (blanc-2-move.nsi), with the NSIS that builds Blanc 1's own installer.
//
//   node chromium/windows/move/build.mjs --channel=release --version=161.0.8219.990 \
//     --setup=Blanc-Offline-Setup.exe --blanc1=Blanc-Setup-1.57.0.exe --output=Blanc-2-Move-2.0.0.exe
//
// --setup is offline-setup.ps1's output. --blanc1 is the last public Blanc 1
// installer: what is in it is what the move removes, so anything else someone
// keeps in that folder stays. --channel=beta is for the hosted check.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {channelNames} from '../candidate.mjs';
import {clientsKey, installTag, updaterNames} from '../updater-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const branding = path.join(here, '../../blanc/branding');

// `7z l -slt -ba` text -> [{path, folder}].
export function parseListing(text) {
  const entries = [];
  for (const block of text.split(/\r?\n\r?\n/)) {
    const name = /^Path = (.*)$/m.exec(block)?.[1];
    if (name) entries.push({path: name, folder: /^Attributes = \S*D/m.test(block)});
  }
  return entries;
}

// NSIS lines that delete exactly these files, then the folders they leave
// empty, deepest first. RMDir without /r keeps a folder with anything in it.
export function removalScript(entries) {
  for (const {path: name} of entries) {
    if (!name || /["`\r\n]/.test(name) || path.win32.isAbsolute(name) || name.split(/[\\/]/).some(part => part === '..' || part === '')) {
      throw new Error(`Blanc 1's installer holds a path that can't be removed safely: ${JSON.stringify(name)}`);
    }
  }
  const files = entries.filter(entry => !entry.folder).map(entry => entry.path.replaceAll('/', '\\'));
  if (!files.includes('Blanc.exe')) throw new Error('This is not Blanc 1\'s installer: it has no Blanc.exe.');
  const folders = new Set(entries.filter(entry => entry.folder).map(entry => entry.path.replaceAll('/', '\\')));
  for (const file of files) for (let up = path.win32.dirname(file); up !== '.'; up = path.win32.dirname(up)) folders.add(up);
  const depth = name => name.split('\\').length;
  const line = (command, name) => `${command} "$blanc1\\${name.replaceAll('$', '$$$$')}"`;
  return [...files.sort().map(name => line('Delete', name)),
    ...[...folders].sort((a, b) => depth(b) - depth(a) || (a < b ? -1 : 1)).map(name => line('RMDir', name))].join('\n') + '\n';
}

// The names one channel of Blanc 2 installs under (chromium/windows/identity.md).
// channelNames() knows only the channels with a candidate; release has none yet.
const RELEASE = {product: 'Blanc Browser', appName: 'Blanc'};
const APP_IDS = {preview: 'BlancPrototype', beta: 'BlancBeta', release: 'BlancBrowser'};
const RELEASE_PROG_ID = 'BlancHTM';

// Free space the move asks for before it starts: an estimate, from the sizes of
// the setup, its unpacked copies and the installed browser. Not yet measured.
const MEGABYTES_NEEDED = 2500;
export function moveNames(channel) {
  const {product, appName, progId = RELEASE_PROG_ID} = channel === 'release' ? RELEASE : channelNames(channel);
  const shared = fs.readFileSync(path.join(branding, 'win-beta/updater.gni'), 'utf8');
  const own = channel === 'release' ? fs.readFileSync(path.join(branding, 'win-release/updater.gni'), 'utf8') : '';
  const names = updaterNames(own + shared);
  return {folder: product, appName, appId: APP_IDS[channel], progId, names, clientKey: clientsKey(names).replace(/^HKEY_CURRENT_USER\\/, ''), tag: `${installTag(names, appName)}&installdataindex=move`}; // OfflineManifest.gup
}

async function main() {
  const options = Object.fromEntries(process.argv.slice(2).map(option => {
    const [, name, value] = /^--(channel|version|setup|blanc1|output)=(.+)$/.exec(option) ?? [];
    if (!name) throw new Error(`Unknown option: ${option}`);
    return [name, value];
  }));
  for (const name of ['channel', 'version', 'setup', 'blanc1', 'output']) if (!options[name]) throw new Error(`--${name} is required`);
  if (!/^\d+(\.\d+){3}$/.test(options.version)) throw new Error('--version is the browser\'s own four-part version');
  if (process.platform !== 'win32') throw new Error('The move installer is built on Windows');
  const {folder, appName, appId, progId, clientKey, tag} = moveNames(options.channel);
  const sevenZip = path.join(process.env.ProgramFiles, '7-Zip', '7z.exe');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-2-move-'));
  try {
    execFileSync(sevenZip, ['e', '-y', `-o${work}`, path.resolve(options.blanc1), '$PLUGINSDIR\\app-64.7z'], {stdio: 'ignore'});
    const listing = execFileSync(sevenZip, ['l', '-slt', '-ba', path.join(work, 'app-64.7z')], {encoding: 'utf8', maxBuffer: 64 << 20});
    const files = path.join(work, 'blanc-1-files.nsh');
    const removal = removalScript(parseListing(listing));
    fs.writeFileSync(files, removal);

    const toolset = createRequire(import.meta.url)('app-builder-lib/out/toolsets/windows.js');
    const {path: makensis, env} = await toolset.getMakeNsisPath(null);
    const defines = {VERSION: options.version, OUTPUT: path.resolve(options.output), SETUP: path.resolve(options.setup),
      ICON: path.join(branding, 'win/blanc.ico'), BLANC_1_FILES: files, FOLDER: folder, APP_NAME: appName, APP_ID: appId, PROG_ID: progId, CLIENT_KEY: clientKey, TAG: tag, MEGABYTES_NEEDED,
      ...(options.channel === 'release' ? {TAKES_TAB_HANDOFF: 1} : {})};
    execFileSync(makensis, ['-V2', '-WX', '-INPUTCHARSET', 'UTF8', ...Object.entries(defines).map(([name, value]) => `-D${name}=${value}`),
      `-X!addplugindir /x86-unicode "${path.join(await toolset.getNsisPluginsPath(null), 'x86-unicode')}"`,
      path.join(here, 'blanc-2-move.nsi')], {stdio: 'inherit', env: {...process.env, ...env}});
    console.log(`Built ${path.basename(options.output)} (${Math.round(fs.statSync(options.output).size / 1e6)} MB); it removes ${removal.split('\n').length - 1} of Blanc 1's files and folders.`);
  } finally {
    fs.rmSync(work, {recursive: true, force: true});
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
