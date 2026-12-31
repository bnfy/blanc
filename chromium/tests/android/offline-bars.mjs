// Chrome's own bars stay away when the phone is offline, on the emulator: the page keeps the whole
// area under the status bar, less the "No internet connection" strip while it shows, with the
// Island at the bottom and at the top. A first launch offline, coming back online, going offline
// later, a second launch offline, and a long page scrolled back to its top while offline.
// (Patch 0140: the strip's own slide-in used to bring back the toolbar's 56 dp, and a debug build's
// first launch had Chrome's bottom bar.) Takes about a minute a side.
//
//   node chromium/tests/android/offline-bars.mjs --apk <path> --evidence <dir> [--side bottom|top]   (adb on PATH)
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {hostPort} from './support/host-ports.mjs';
import {finishPendingSave} from './support/prefs-file.mjs';

const PACKAGE = 'me.bnfy.blanc.dev';
const PREFS = `/data/data/${PACKAGE}/shared_prefs/${PACKAGE}_preferences.xml`;
const STRIP = /No internet connection/;
const LONG_PAGE = 'data:text/html,<meta name="viewport" content="width=device-width"><title>long</title>'
  + '<div style="height:6000px;background:linear-gradient(white,teal)">long</div>';
const PORT = hostPort(9334);
const adb = (...a) => execFileSync('adb', a, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20});
const pause = ms => new Promise(done => setTimeout(done, ms));

// Everything wrong with one settled reading, in device pixels. `strip` is the strip's height, 0 when
// it isn't there; the page's height can be off by a CSS pixel, since it's reported in whole ones.
// An Island at the top sits 10 dp below the strip, or the status bar without one, so the strip's words show.
export function problemsFor({offline, side, screen, statusBar, density, page, strip, bottomBar, pill}) {
  const problems = [];
  if (offline && !strip) problems.push('no "No internet connection" strip');
  if (!offline && strip) problems.push('the strip is still there');
  const whole = screen - statusBar - strip;
  if (!Number.isFinite(page)) problems.push('no page height');
  else if (Math.abs(page * density - whole) > density) {
    problems.push(`the page is ${page * density} px high, not ${whole} (${Math.round((whole - page * density) / density)} dp lost)`);
  }
  if (bottomBar) problems.push("Chrome's bottom bar is there");
  if (!pill) problems.push('no Island on screen');
  else if (side === 'top') {
    const place = statusBar + strip + 10 * density;
    if (Math.abs(pill.top - place) > density) problems.push(`the Island's top is at ${pill.top}, not ${place}`);
  } else if (pill.bottom < screen * 0.75) problems.push(`the Island isn't at the bottom (${pill.top} to ${pill.bottom})`);
  return problems;
}

async function cdp(method, params) {
  const list = await (await fetch(`http://localhost:${PORT}/json`)).json();
  const target = list.find(t => t.type === 'page');
  if (!target) throw Error('no page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, failed) => { ws.onopen = done; ws.onerror = failed; });
  const reply = await new Promise(done => { ws.onmessage = m => done(JSON.parse(m.data)); ws.send(JSON.stringify({id: 1, method, params})); });
  ws.close();
  return reply.result;
}
// The page's height, or null while Blanc starts and its DevTools socket doesn't answer yet.
async function pageHeight() {
  try { return (await cdp('Runtime.evaluate', {expression: 'innerHeight', returnByValue: true})).result?.value ?? null; } catch { return null; }
}

// Blanc's own views, from the activity's view hierarchy: whether the bottom bar is there at all
// (it can sit just off screen, waiting) and how high the strip is while it shows.
function views() {
  const lines = adb('shell', 'dumpsys', 'activity', 'top').split('\n');
  const box = id => {
    const line = lines.find(l => l.includes(`:id/${id}}`) || l.includes(`:id/${id} `));
    const m = line && /\{\S+ (V|I|G)\S* \S+ (-?\d+),(-?\d+)-(-?\d+),(-?\d+)/.exec(line);
    return m ? {shown: m[1] === 'V', height: Number(m[5]) - Number(m[3])} : null;
  };
  const strip = box('status_indicator');
  return {strip: strip?.shown ? strip.height : 0, bottomBar: !!box('bottom_bar_container')};
}

// What UI Automator sees, and where the first match sits.
function screenNodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml');
  return [...adb('shell', 'cat', '/sdcard/ui.xml').matchAll(/<node [^>]*>/g)].map(m => m[0]);
}
function boundsOf(nodes, mark) {
  const m = /bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"/.exec(nodes.find(n => n.includes(mark)) ?? '');
  return m ? {left: Number(m[1]), top: Number(m[2]), right: Number(m[3]), bottom: Number(m[4])} : null;
}

// The open Island hangs below the strip as well. At the top its buttons are its first row.
async function openPanel(geometry, shot) {
  const {strip} = views(), pill = boundsOf(screenNodes(), ':id/blanc_island_pill"');
  if (!strip || !pill) return {problems: [`no ${strip ? 'Island' : 'strip'} on screen`]};
  adb('shell', 'input', 'tap', String((pill.left + pill.right) / 2), String((pill.top + pill.bottom) / 2));
  await pause(1500);
  fs.writeFileSync(shot, execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 64 << 20}));
  const nodes = screenNodes(), field = boundsOf(nodes, 'class="android.widget.EditText"');
  const first = field && boundsOf(nodes, 'content-desc="New tab"');
  adb('shell', 'input', 'keyevent', 'BACK');
  await pause(700);
  if (boundsOf(screenNodes(), 'class="android.widget.EditText"')) adb('shell', 'input', 'keyevent', 'BACK');
  const clear = geometry.statusBar + strip;
  return {seen: {strip, field, first}, problems: !first ? ["the panel didn't open"]
    : first.top < clear ? [`the open panel (${first.top}) covers the strip (to ${clear})`] : []};
}

function network(on) {
  adb('shell', on ? 'svc wifi enable; svc data enable' : 'svc wifi disable; svc data disable');
}

// Waits for the strip to come or go (Chromium takes about ten seconds to decide the phone is
// offline), then for the page's height to hold still for two seconds, and reads everything once.
async function settled(offline, side, geometry, shot) {
  for (let i = 0; i < 50 && !!views().strip !== offline; i++) await pause(500);
  let page = await pageHeight();
  for (let still = 0, i = 0; still < 8 && i < 60; i++) {
    await pause(250);
    const now = await pageHeight();
    still = now !== null && now === page ? still + 1 : 0;
    page = now;
  }
  fs.writeFileSync(shot, execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 64 << 20}));
  const nodes = screenNodes();
  const bounds = boundsOf(nodes, ':id/blanc_island_pill"');
  const seen = {offline, side, ...geometry, page, ...views(), pill: bounds};
  const problems = problemsFor(seen);
  if (offline && seen.strip && !nodes.some(n => STRIP.test(n))) problems.push("the strip doesn't say there is no internet connection");
  return {seen, problems};
}

function launch() {
  adb('shell', 'monkey', '-p', PACKAGE, '-c', 'android.intent.category.LAUNCHER', '1');
  adb('forward', `tcp:${PORT}`, 'localabstract:chrome_devtools_remote');
}

// A fresh install whose only saved setting is where the Island sits.
function freshInstall(side) {
  adb('shell', 'pm', 'clear', PACKAGE);
  finishPendingSave(command => adb('shell', command), PREFS, PACKAGE);
  adb('shell', `run-as ${PACKAGE} sh -c 'mkdir -p ${PREFS.slice(0, PREFS.lastIndexOf('/'))} && cat > ${PREFS}' <<'EOF'\n`
    + `<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n    <string name="blanc.island_position">${side}</string>\n</map>\nEOF`);
}

async function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const apk = option('--apk'), evidence = option('--evidence'), only = option('--side');
  if (!apk || !evidence || (only && !['bottom', 'top'].includes(only))) {
    throw Error('Usage: offline-bars.mjs --apk <path> --evidence <dir> [--side bottom|top]');
  }
  fs.mkdirSync(evidence, {recursive: true});
  adb('install', '-r', apk);
  // The walkthrough's card would cover the page; debug builds skip it while this file exists.
  adb('shell', 'touch /data/local/tmp/blanc-walkthrough-off; chmod 644 /data/local/tmp/blanc-walkthrough-off');
  const screen = Math.max(.../(\d+)x(\d+)/.exec(adb('shell', 'wm', 'size')).slice(1).map(Number));
  const density = Number(/(\d+)\s*$/.exec(adb('shell', 'wm', 'density').trim())[1]) / 160;
  const statusBar = Number(/type=statusBars frame=\[0,0\]\[\d+,(\d+)\]/.exec(adb('shell', 'dumpsys', 'window'))[1]);
  const geometry = {screen, density, statusBar};
  const results = [];
  try {
    for (const side of only ? [only] : ['bottom', 'top']) {
      const step = async (name, offline, act) => {
        const file = `${evidence}/${side}-${name.replaceAll(' ', '-')}.png`;
        let outcome;
        try { await act(); outcome = await settled(offline, side, geometry, file); } catch (error) { outcome = {problems: [error.message]}; }
        results.push({case: `Island at the ${side}: ${name}`, ...outcome});
      };
      network(false);
      freshInstall(side);
      await step('first launch offline', true, launch);
      await step('back online', false, () => network(true));
      await step('offline later', true, () => network(false));
      if (side === 'top') {
        results.push({case: 'Island at the top: the open panel offline', ...await openPanel(geometry, `${evidence}/top-open-panel.png`)});
      }
      await step('second launch offline', true, () => { adb('shell', 'am', 'force-stop', PACKAGE); launch(); });
      await step('a long page scrolled back to its top offline', true, async () => {
        await cdp('Page.navigate', {url: LONG_PAGE});
        await pause(1500);
        const scrollY = async () => (await cdp('Runtime.evaluate', {expression: 'scrollY', returnByValue: true})).result?.value;
        adb('shell', 'input', 'swipe', '540', '1300', '540', '600', '400');
        await pause(800);
        if (!(await scrollY() > 0)) throw Error("the page didn't scroll");
        for (let i = 0; i < 4; i++) adb('shell', 'input', 'swipe', '540', '700', '540', '1300', '300');
        await pause(800);
        if (await scrollY() !== 0) throw Error("the page didn't scroll back to its top");
      });
    }
  } finally {
    network(true);
    try { adb('forward', '--remove', `tcp:${PORT}`); } catch { /* not forwarded */ }
  }
  fs.writeFileSync(`${evidence}/offline-bars.json`, JSON.stringify({results, checkedAt: new Date().toISOString()}, null, 2) + '\n');
  for (const r of results) console.log(`${r.problems.length ? 'FAIL' : 'pass'} ${r.case}${r.problems.length ? ': ' + r.problems.join('; ') : ''}`);
  console.log(`Chrome's bars while offline: ${results.filter(r => !r.problems.length).length} of ${results.length} pass`);
  if (results.some(r => r.problems.length)) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(`offline-bars: ${error.message}`); process.exitCode = 1; });
}
