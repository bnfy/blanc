// Blanc Player's packaged checks (spec
// docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md): the
// checks release.sh and the hosted smoke run on Blanc's signed app, plus
// Player's own identity rules (its bundle ID, no profile, no keychain group,
// no URL or document types). Prints one JSON line per check and exits
// non-zero on any fail.
//   node scripts/verify-player-candidate.mjs --mac "dist-ecs/mac-arm64/Blanc Player.app"
//   node scripts/verify-player-candidate.mjs --windows dist/Blanc-Player-Setup-1.52.0.exe
//   node scripts/verify-player-candidate.mjs --linux dist/Blanc-Player-1.52.0.AppImage
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.join(import.meta.dirname, '..');

const PLAYER_BUNDLE_ID = 'me.bnfy.blanc.player';
// The Developer ID leaf release.sh and prerelease-smoke.yml pin for Blanc;
// Player is signed by the same identity (build.mac.identity).
const DEVELOPER_ID_LEAF_SHA1 = '55283A84D3706D5A22386D5F002A0CD4845ECFD4';

const result = (check, ok, detail) => ({ check, result: ok ? 'pass' : 'fail', detail: String(detail ?? '') });
const notApplicable = (check, detail) => ({ check, result: 'not-applicable', detail });
const tool = (check, outcome) => result(check, outcome?.ok === true, outcome?.detail ?? 'no answer');

// Checks that belong to Blanc's release and say nothing about this candidate.
// They are reported, never passed, so nobody reads them as covered.
const BLANC_ONLY = [
  notApplicable('whats-new-page', 'Blanc Player has no What\'s New page; it opens none after an update'),
  notApplicable('blanc-changelog', 'Blanc Player is not on Blanc\'s changelog'),
  notApplicable('update-from-previous-player', 'the first Player candidate has no earlier Player to update from'),
  // uBlock Origin stays packaged but Player never selects it (spec
  // 2026-11-30-blanc-player-reduced-role): Blanc Blocker only.
  notApplicable('installed-ublock-acceptance', 'Blanc Player always uses Blanc Blocker; uBlock Origin is never selected'),
];

export function judgeMac(facts) {
  const info = facts.info;
  const entitlements = typeof facts.entitlements === 'string' ? facts.entitlements : null;
  const archs = String(facts.archs ?? '').trim().split(/\s+/).filter(Boolean);
  return [
    tool('gatekeeper', facts.gatekeeper),
    tool('codesign-strict', facts.codesign),
    result('developer-id-leaf', facts.leafSha1 === DEVELOPER_ID_LEAF_SHA1, facts.leafSha1 || 'no leaf certificate'),
    tool('stapled-ticket', facts.stapled),
    result('apple-silicon-only', archs.length === 1 && archs[0] === 'arm64', archs.join(' ') || 'no architecture'),
    result('bundle-id', info?.CFBundleIdentifier === PLAYER_BUNDLE_ID, info?.CFBundleIdentifier ?? 'no Info.plist'),
    result('no-provisioning-profile', facts.hasProfile === false, facts.hasProfile ? 'embedded.provisionprofile present' : 'none'),
    result('no-keychain-entitlement', entitlements !== null && !entitlements.includes('keychain-access-groups'),
      entitlements === null ? 'no entitlements read' : entitlements.includes('keychain-access-groups') ? 'keychain-access-groups present' : 'none'),
    result('no-url-types', info != null && info.CFBundleURLTypes === undefined, info == null ? 'no Info.plist' : JSON.stringify(info.CFBundleURLTypes ?? 'none')),
    result('no-document-types', info != null && info.CFBundleDocumentTypes === undefined, info == null ? 'no Info.plist' : JSON.stringify(info.CFBundleDocumentTypes ?? 'none')),
    tool('electron-fuses', facts.fuses),
    tool('blocker-payload', facts.blocker),
    ...BLANC_ONLY,
  ];
}

export function judgeWindows(facts, expectedPublisher) {
  const ok = Boolean(expectedPublisher) && facts.status === 'Valid' && facts.subject === expectedPublisher && facts.timestamped === true;
  const detail = !expectedPublisher ? 'WINDOWS_EXPECTED_PUBLISHER is not set'
    : `${facts.status}; ${facts.subject || 'no signer'}; ${facts.timestamped ? 'timestamped' : 'no timestamp'}`;
  return [result('authenticode-publisher', ok, detail), ...BLANC_ONLY];
}

export function formatResults(results) {
  return {
    lines: results.map(({ check, result: outcome, detail }) => JSON.stringify({ check, result: outcome, detail })),
    failed: results.some((r) => r.result === 'fail'),
  };
}

// --- collecting facts from the real tools ---------------------------------

function attempt(command, args) {
  const run = spawnSync(command, args, { encoding: 'utf8' });
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim();
  return { ok: run.status === 0, detail: output.split('\n').filter(Boolean).slice(-1)[0] ?? `exit ${run.status}` };
}

function macFacts(app) {
  const name = path.basename(app, '.app');
  const executable = path.join(app, 'Contents/MacOS', name);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'player-leaf-'));
  let leafSha1 = '';
  try {
    execFileSync('codesign', ['-d', `--extract-certificates=${path.join(temp, 'cert')}`, app], { stdio: 'ignore' });
    leafSha1 = createHash('sha1').update(fs.readFileSync(path.join(temp, 'cert0'))).digest('hex').toUpperCase();
  } catch { /* reported as no leaf certificate */ } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  const read = (fn) => { try { return fn(); } catch { return null; } };
  return {
    gatekeeper: attempt('spctl', ['--assess', '--type', 'execute', '-vv', app]),
    codesign: attempt('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app]),
    leafSha1,
    stapled: attempt('xcrun', ['stapler', 'validate', app]),
    archs: read(() => execFileSync('lipo', ['-archs', executable], { encoding: 'utf8' })) ?? '',
    info: read(() => JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', path.join(app, 'Contents/Info.plist')], { encoding: 'utf8' }))),
    entitlements: read(() => execFileSync('codesign', ['-d', '--entitlements', ':-', app], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })),
    hasProfile: fs.existsSync(path.join(app, 'Contents/embedded.provisionprofile')),
    fuses: attempt(process.execPath, [path.join(ROOT, 'scripts/verify-electron-fuses.mjs'), '--ecs', executable]),
    blocker: attempt(process.execPath, [path.join(ROOT, 'scripts/verify-packaged-adblock.js'), path.join(app, 'Contents/Resources/app.asar')]),
  };
}

function windowsFacts(installer) {
  const script = '$s = Get-AuthenticodeSignature -LiteralPath $args[0]; '
    + '[pscustomobject]@{ status = $s.Status.ToString(); subject = $s.SignerCertificate.Subject; timestamped = [bool]$s.TimeStamperCertificate } | ConvertTo-Json -Compress';
  try {
    return JSON.parse(execFileSync('pwsh', ['-NoProfile', '-Command', script, installer], { encoding: 'utf8' }));
  } catch (error) {
    return { status: `unreadable: ${error.message.split('\n')[0]}`, subject: '', timestamped: false };
  }
}

function linuxResults(appImage) {
  const { verifyPlayerDesktopEntry } = require('./verify-linux-desktop-entry.js');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'player-appimage-'));
  try {
    execFileSync(path.resolve(appImage), ['--appimage-extract'], { cwd: temp, stdio: 'ignore' });
    const entry = fs.readdirSync(path.join(temp, 'squashfs-root')).find((file) => file.endsWith('.desktop'));
    if (!entry) return [result('desktop-entry', false, 'no desktop entry'), ...BLANC_ONLY];
    try {
      verifyPlayerDesktopEntry(path.join(temp, 'squashfs-root', entry));
      return [result('desktop-entry', true, entry), ...BLANC_ONLY];
    } catch (error) {
      return [result('desktop-entry', false, error.message), ...BLANC_ONLY];
    }
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

function main(argv) {
  const [flag, target] = argv;
  if (!target || !['--mac', '--windows', '--linux'].includes(flag)) {
    console.error('usage: verify-player-candidate.mjs --mac <app> | --windows <exe> | --linux <AppImage>');
    return 2;
  }
  const results = flag === '--mac' ? judgeMac(macFacts(path.resolve(target)))
    : flag === '--windows' ? judgeWindows(windowsFacts(path.resolve(target)), process.env.WINDOWS_EXPECTED_PUBLISHER ?? '')
      : linuxResults(target);
  const { lines, failed } = formatResults(results);
  for (const line of lines) console.log(line);
  return failed ? 1 : 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
