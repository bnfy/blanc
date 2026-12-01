// Sets each tracker row's Windows or Linux stage from that platform's suite
// baseline, as the macOS rows were set from the Mac nightly (owner, Dec 1,
// 2026: "start on the Windows and Linux row tracker"; readiness plan G2):
//
//   node chromium/tools/platform-rows.mjs --platform=windows --label="night 20261201-0400 (run 46614469543)" \
//     --baseline=x64:scenarios/baseline-windows-x64-<id>.json
//   node chromium/tools/platform-rows.mjs --platform=linux --label="..." \
//     --baseline=x64:scenarios/baseline-linux-x64-<id>.json --baseline=arm64:scenarios/baseline-linux-arm64-<id>.json
//
// then node chromium/tools/progress.mjs to regenerate STATUS's counts.
//
// The rules:
// - A row with applicable cases is Integrated when all of them pass (on every
//   architecture given) and Implemented when any does not.
// - A row is never staged above its macOS stage: the Mac rows also hold
//   evidence beyond the suite (waived gates, hand checks), which a passing
//   case on another platform doesn't replace.
// - A row macOS leaves not started or in research by an owner decision is the
//   same on every platform.
// - A row with no applicable case is Not started, with the reason: its native
//   checks are reviewed row by row, as the Mac's were.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { trackerText } from './progress.mjs';

const ORDER = ['not-started', 'research', 'drafted', 'implemented', 'legacy-built-isolated',
  'legacy-integrated-partial', 'integrated', 'needs-recheck', 'verified', 'release-ready'];
const NAMES = { windows: 'Windows', linux: 'Linux' };
const CHECKLIST = 'manual accessibility/visual checklist pending for Verified';

export function platformRows(tracker, platform, baselines, label) {
  if (!NAMES[platform]) throw Error(`Unknown platform ${platform}`);
  const arches = Object.keys(baselines);
  if (!arches.length) throw Error('No baseline');
  const known = new Set(tracker.rows.map(r => r.id));
  const byRow = new Map();
  for (const arch of arches) {
    const b = baselines[arch];
    if (b.platform !== platform || !b.candidate?.startsWith(`${platform}-`)) throw Error(`The ${arch} baseline's platform is ${b.platform}, not ${platform}`);
    for (const s of b.scenarios) for (const rowId of s.featureRows ?? []) {
      if (!known.has(rowId)) throw Error(`Baseline names unknown row ${rowId}`);
      for (const c of s.cases) {
        if (!byRow.has(rowId)) byRow.set(rowId, []);
        byRow.get(rowId).push({ arch, id: c.id, result: c.result });
      }
    }
  }
  const multi = arches.length > 1;
  const candidates = arches.map(a => multi ? `${a} ${baselines[a].candidate}` : baselines[a].candidate).join(' and ');
  for (const row of tracker.rows) {
    const mac = row.platformProgress.macos;
    let next;
    if (['not-started', 'research'].includes(mac.stage)) {
      next = { stage: mac.stage, basis: `As on macOS: ${mac.basis}` };
    } else {
      const cases = byRow.get(row.id) ?? [];
      const applicable = cases.filter(c => c.result !== 'excluded');
      const excluded = cases.length - applicable.length;
      const note = excluded ? `; ${excluded} excluded by approved divergence or platform` : '';
      if (!applicable.length) {
        next = { stage: 'not-started', basis: `No applicable shipping case covers this row on ${NAMES[platform]} in ${label}${note}; its native checks are not yet reviewed on ${NAMES[platform]}` };
      } else {
        // Count a case once per architecture it ran on.
        const passing = applicable.filter(c => c.result === 'pass');
        const failing = applicable.filter(c => c.result !== 'pass');
        let stage = failing.length ? 'implemented' : 'integrated';
        let held = '';
        if (ORDER.indexOf(stage) > ORDER.indexOf(mac.stage)) { stage = mac.stage; held = `; held at ${stage}, as on macOS (see the macOS basis)`; }
        const unit = multi ? ' (counted per architecture)' : '';
        const notPassing = failing.length ? `; not passing: ${failing.map(c => `${c.id} ${c.result}${multi ? ` on ${c.arch}` : ''}`).join(', ')}` : '';
        next = { stage, candidate: multi ? undefined : baselines[arches[0]].candidate,
          basis: `${passing.length} of ${applicable.length} applicable cases${unit} pass in ${label} on ${candidates}${note}${notPassing}${held}; ${CHECKLIST}` };
        if (multi) next.candidates = Object.fromEntries(arches.map(a => [a, baselines[a].candidate]));
      }
    }
    row.platformProgress[platform] = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined));
  }
  return tracker;
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const args = process.argv.slice(2);
  const value = name => args.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const platform = value('platform'), label = value('label');
  if (!platform || !label) throw Error('Usage: platform-rows.mjs --platform=windows|linux --label=TEXT --baseline=ARCH:PATH [--baseline=ARCH:PATH]');
  const refs = Object.fromEntries(args.filter(a => a.startsWith('--baseline=')).map(a => {
    const [arch, ref] = a.slice('--baseline='.length).split(/:(.*)/s);
    if (!['x64', 'arm64'].includes(arch) || !ref) throw Error(`Bad --baseline ${a}`);
    return [arch, ref];
  }));
  const trackerFile = path.join(root, 'tracker.json');
  const tracker = JSON.parse(fs.readFileSync(trackerFile));
  const baselines = Object.fromEntries(Object.entries(refs).map(([arch, ref]) => [arch, JSON.parse(fs.readFileSync(path.resolve(root, ref)))]));
  platformRows(tracker, platform, baselines, label);
  tracker.baselines = { ...tracker.baselines, [platform]: platform === 'linux' ? refs : refs.x64 };
  fs.writeFileSync(trackerFile, trackerText(tracker));
  const counts = {};
  for (const r of tracker.rows) counts[r.platformProgress[platform].stage] = (counts[r.platformProgress[platform].stage] ?? 0) + 1;
  console.log(JSON.stringify({ platform, counts }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
