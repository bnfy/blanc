// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// Blanc for Android's Split View, on the emulator. Each test page has its own color and reports its size
// and the frames it draws. The color is read off the screen too: a blank page still takes taps and frames.
//
//   node chromium/tests/android/split-view.mjs --apk <ChromePublic.apk> --evidence <dir>
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {rawPixel} from './acceptance/support/parse.mjs';
import {gridSwipe, nodeBounds} from './island-menu.mjs';
import {hostPort} from './support/host-ports.mjs';
import {prepareEmulator} from './support/prepare-emulator.mjs';

const PORT = 8962;  // on the device
const PACKAGE = 'me.bnfy.blanc.dev';
const html = (id, color) => `<!doctype html><meta name="viewport" content="width=device-width"><title>Page ${id.toUpperCase()}</title>
<body style="margin:0;background:${color};font:24px sans-serif"><p id="t"></p><script>
let frames = 0;
(function draw() { frames++; t.textContent = document.title + ' ' + innerWidth + 'x' + innerHeight + ' ' + frames; requestAnimationFrame(draw); })();
setInterval(() => fetch('/report?' + new URLSearchParams({page: '${id}', width: innerWidth, height: innerHeight, frames, visible: Number(document.visibilityState === 'visible')})).catch(() => {}), 200);
</script>`;
// Built once, so nothing from a request reaches a page.
const COLORS = [['a', '#ffd7c2'], ['b', '#c9e4ff'], ['c', '#d3f0cc']];
const PAGES = new Map(COLORS.map(([id, color]) => [id, html(id, color)]));

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const adb = (...args) => execFileSync('adb', args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
const must = (value, problem) => { if (!value) throw Error(problem); return value; };
const center = b => [(b.left + b.right) >> 1, (b.top + b.bottom) >> 1].map(String);

// Bounds of the node whose spoken label starts with `start`.
export function labelled(xml, start) {
  const m = new RegExp(`<node[^>]*content-desc="${start.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`).exec(xml);
  return m ? {left: +m[1], top: +m[2], right: +m[3], bottom: +m[4]} : null;
}

// Bounds of the main page. With an accessibility service on, Android sees the page itself, a WebView;
// with none, only a view labelled Web View.
export function webPage(xml) {
  const m = /<node[^>]*class="android\.webkit\.WebView"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(xml);
  return m ? {left: +m[1], top: +m[2], right: +m[3], bottom: +m[4]} : labelled(xml, 'Web View');
}

// What Android says of the app's browser window: HAS_DRAWN once its first frame is up.
export function windowDrawState(dump, name) {
  const window = dump.split(/^  Window #\d+ /m).find(part => part.split('\n')[0].includes(` ${name}/`) && part.includes('ty=BASE_APPLICATION'));
  return /mDrawState=(\w+)/.exec(window ?? '')?.[1] ?? null;
}

async function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const apk = option('--apk'), evidence = option('--evidence');
  if (!apk || !evidence) throw Error('Usage: split-view.mjs --apk <path> --evidence <dir>');
  fs.mkdirSync(evidence, {recursive: true});
  const pages = hostPort(PORT), seen = new Map();
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost'), id = url.searchParams.get('page') ?? url.pathname.slice(1);
    const page = PAGES.get(id), number = name => Number(url.searchParams.get(name));
    if (page && url.pathname === '/report') seen.set(id, {width: number('width'), height: number('height'), frames: number('frames'), visible: number('visible') === 1});
    response.writeHead(page ? 200 : 404, {'content-type': 'text/html; charset=utf-8'});
    response.end(page && url.pathname !== '/report' ? page : '');
  });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(pages, '127.0.0.1', resolve); });

  // Every window, for the menus; only the app's own when gridSwipe() measures the screen.
  const dump = (...windows) => { adb('shell', 'uiautomator', 'dump', ...windows, '/sdcard/blanc-ui.xml'); return adb('shell', 'cat', '/sdcard/blanc-ui.xml'); };
  const all = () => dump('--windows');
  const shot = name => fs.writeFileSync(path.join(evidence, `${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 64 * 1024 * 1024}));
  const tap = async (bounds, problem, wait = 1500) => { adb('shell', 'input', 'tap', ...center(must(bounds, problem))); await sleep(wait); };
  const open = async id => { adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', `http://${id}.localhost:${PORT}/${id}`, '-p', PACKAGE); await sleep(1500); };
  const divider = () => labelled(all(), 'Resize panes');
  // adb blocks this process, so the pages' reports arrive only while it sleeps.
  const drawing = async id => {
    await sleep(600);
    const before = must(seen.get(id), `page ${id} never reported`);
    await sleep(1000);
    const now = seen.get(id);
    must(now.visible, `page ${id} is hidden`);
    must(now.frames - before.frames > 10, `page ${id} drew ${now.frames - before.frames} frames in a second`);
    return now;
  };
  // The page's own color is on the screen inside `pane`, clear of its text, the Island and the buttons.
  const painted = (id, pane) => {
    const raw = execFileSync('adb', ['exec-out', 'screencap'], {maxBuffer: 64 * 1024 * 1024});
    const [x, y] = [pane.left + ((pane.right - pane.left) >> 2), (pane.top + pane.bottom) >> 1];
    const seen = rawPixel(raw, x, y), color = new Map(COLORS).get(id), wanted = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    must(seen.every((value, i) => Math.abs(value - wanted[i]) < 8), `page ${id} isn't on screen: rgb(${seen}) at ${x},${y}, not rgb(${wanted})`);
  };
  // Both pages draw, and each one's size is its pane's.
  const both = async () => {
    const xml = all(), pane = must(webPage(xml), 'no main page'), other = must(/content-desc="([abc])\.localhost, Split View pane"/.exec(xml), 'the split is gone')[1];
    const second = labelled(xml, `${other}.localhost, Split View pane`), main = /text="([abc])\.localhost/.exec(xml.slice(xml.indexOf('blanc_island_domain') - 200))[1];
    for (const [id, b] of [[main, pane], [other, second]]) {
      const page = await drawing(id), width = (b.right - b.left) / density, height = (b.bottom - b.top) / density;
      must(Math.abs(page.width - width) < 3 && Math.abs(page.height - height) < 3, `page ${id} is ${page.width}x${page.height} in a ${Math.round(width)}x${Math.round(height)} pane`);
      painted(id, b);
    }
    return {main, other, panes: [pane, second]};
  };
  const split = async () => {
    adb('shell', 'pm', 'clear', PACKAGE);
    seen.clear();
    await open('a'); await sleep(1500); await open('b'); await open('c');
    adb('shell', 'input', 'swipe', ...must(gridSwipe(dump()), 'no Island'), '250'); await sleep(1500);
    const at = center(must(labelled(all(), 'Switch to Page C'), 'no card for page C'));
    adb('shell', 'input', 'swipe', ...at, ...at, '1500'); await sleep(1000);
    await tap(nodeBounds(all(), {text: 'Split with'}), 'the menu has no Split with');
    await tap(nodeBounds(all(), {text: 'Page A · a.localhost'}), 'no page A to split with', 2500);
  };
  // The panes are the same size across the split and share the screen along it, without overlapping.
  const arranged = (panes, across) => {
    const [from, to, near, far] = across ? ['left', 'right', 'top', 'bottom'] : ['top', 'bottom', 'left', 'right'];
    const [one, two] = [...panes].sort((a, b) => a[from] - b[from]), where = JSON.stringify([one, two]);
    must(one[to] <= two[from] && two[from] - one[to] < 16 * density, `the panes overlap or leave a gap: ${where}`);
    must(Math.abs(one[near] - two[near]) < 4 && Math.abs(one[far] - two[far]) < 4, `the panes aren't ${across ? 'side by side' : 'stacked'}: ${where}`);
    must(two[to] - one[from] > (across ? 1 : 0.8) * (one[far] - one[near]), `the panes don't fill the screen: ${where}`);
  };
  const turn = async sideways => {
    for (let ask = 0; ask < 3; ask++) {
      adb('shell', `settings put system user_rotation ${sideways ? 1 : 0}`); await sleep(2500);
      const raw = execFileSync('adb', ['exec-out', 'screencap'], {maxBuffer: 64 * 1024 * 1024});
      if (raw.readUInt32LE(0) > raw.readUInt32LE(4) === sideways) return;
    }
    throw Error(`the phone didn't turn ${sideways ? 'sideways' : 'upright'}`);
  };
  // Side by side, the Island sits over the main page. Otherwise it's in the middle of the screen. A system
  // bar at the side, or a page narrower than the Island, moves it a little.
  const overMain = pane => {
    const pill = must(nodeBounds(dump(), {id: 'blanc_island_pill'}), 'no Island');
    must(pill.left >= pane.left - 16 * density && pill.right <= pane.right + 16 * density
      && Math.abs(pill.left + pill.right - pane.left - pane.right) < (pane.right - pane.left) / 3,
      `the Island is at ${pill.left} to ${pill.right}, and the main page at ${pane.left} to ${pane.right}`);
  };
  const focusOther = async () => {
    const pane = must(labelled(all(), 'a.localhost, Split View pane') ?? labelled(all(), 'c.localhost, Split View pane'), 'the split is gone');
    adb('shell', 'input', 'tap', String(pane.left + 200), String(pane.top + 300));
    await sleep(1200);
  };

  const results = [];
  const check = async (name, run) => {
    let problem = null;
    try { await run(); } catch (error) { problem = error.message; }
    shot(`${problem ? 'FAIL-' : ''}${name.replace(/\W+/g, '-').slice(0, 50)}`);
    results.push({case: name, problems: problem ? [problem] : []});
    console.log(`${problem ? 'FAIL' : 'pass'} ${name}${problem ? ': ' + problem : ''}`);
  };

  let density = 1;
  try {
    adb('root');
    adb('wait-for-device');
    prepareEmulator(adb);
    adb('install', '-r', apk);
    adb('reverse', `tcp:${PORT}`, `tcp:${pages}`);
    adb('logcat', '-c');
    adb('shell', 'settings put system accelerometer_rotation 0; settings put system user_rotation 0');
    density = Number(/(\d+)\s*$/.exec(adb('shell', 'wm', 'density').trim())[1]) / 160;

    await check('two tabs show side by side, both drawing', async () => { await split(); await both(); });
    await check('tapping the other page switches to it, six times over', async () => {
      for (let turn = 0; turn < 6; turn++) {
        const {other} = await both();
        await focusOther();
        must((await both()).main === other, `tapping page ${other} didn't switch to it`);
      }
    });
    await check('dragging the divider resizes both, and a double tap evens them out', async () => {
      const at = center(must(divider(), 'no divider'));
      adb('shell', 'input', 'swipe', ...at, at[0], String(Number(at[1]) - 200), '500'); await sleep(1000);
      const {main} = await both(), uneven = seen.get(main).height, [x, y] = center(divider());
      adb('shell', `cmd input tap ${x} ${y}; sleep 0.1; cmd input tap ${x} ${y}`); await sleep(1000);
      await both();
      must(Math.abs(seen.get('a').height - seen.get('c').height) < 3 && seen.get(main).height !== uneven, 'the panes are still uneven');
    });
    await check('turning the phone and back keeps both the right size', async () => {
      try {
        await turn(true);
        const sideways = await both();
        arranged(sideways.panes, true); overMain(sideways.panes[0]);
        await focusOther();
        const other = await both();
        arranged(other.panes, true); overMain(other.panes[0]);
        must(other.main !== sideways.main, 'the pages did not trade places');
      } finally { await turn(false); }
      arranged((await both()).panes, false); overMain({left: 0, right: Number(/(\d+)x\d+\s*$/.exec(adb('shell', 'wm', 'size').trim())[1])});
      await focusOther(); await both();
    });
    await check('dark mode and back keeps the split, its sides and its divider', async () => {
      // The lower page is the main one and the divider is off the middle, so neither comes back by default.
      const start = (await both()).panes;
      if (start[0].top < start[1].top) await focusOther();
      const at = center(must(divider(), 'no divider'));
      adb('shell', 'input', 'swipe', ...at, at[0], String(Number(at[1]) + 150), '500'); await sleep(1000);
      const before = await both(), height = seen.get(before.main).height, top = before.panes[0].top;
      must(top > before.panes[1].top, 'the main page is not the lower one');
      must(seen.get(before.other).height - height > 40, 'the divider is still in the middle');
      try {
        for (const night of ['yes', 'no']) {
          adb('shell', 'cmd', 'uimode', 'night', night); await sleep(4000);
          const after = await both();
          must(after.main === before.main && after.panes[0].top === top, `the pages traded places with night ${night}`);
          must(Math.abs(seen.get(after.main).height - height) < 4, `the divider moved with night ${night}`);
        }
        // The window is rebuilt again before the split is back.
        for (const night of ['yes', 'no', 'yes', 'no']) { adb('shell', 'cmd', 'uimode', 'night', night); await sleep(500); }
        await sleep(4000);
        must((await both()).main === before.main, 'the pages traded places after quick changes');
      } finally { adb('shell', 'cmd', 'uimode', 'night', 'no'); }
      await focusOther(); await both();
    });
    await check('going home and back keeps both drawing', async () => {
      adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await sleep(1500);
      adb('shell', 'am', 'start', '-p', PACKAGE, '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER'); await sleep(2000);
      await both();
    });
    await check('leaving the split keeps the page that stays drawing, full size', async () => {
      const {main, other} = await both();
      const half = seen.get(other).height;
      await tap(labelled(all(), `Remove from Split, ${main}.`), 'no way to leave the split', 2000);
      must(!divider(), 'the split is still there');
      must((await drawing(other)).height > half * 1.5, 'the page kept its pane\'s height');
      painted(other, must(webPage(all()), 'no page'));
    });
    // With no split: a window rebuilt before its last rebuild has drawn must still draw (patch 0142).
    // Without the patch about half of these rounds left it blank for good.
    await check('quick dark mode changes never leave the window blank', async () => {
      await open('a');
      // Read once: uiautomator itself can crash while a window is being rebuilt.
      const pane = must(webPage(all()), 'no page');
      try {
        for (let round = 1; round <= 6; round++) {
          for (const night of ['yes', 'no', 'yes', 'no']) { adb('shell', 'cmd', 'uimode', 'night', night); await sleep(500); }
          await sleep(4000);
          const state = windowDrawState(adb('shell', 'dumpsys', 'window', 'windows'), PACKAGE);
          must(state === 'HAS_DRAWN', `round ${round}: the window's state is ${state}`);
          painted('a', pane);
        }
      } finally { adb('shell', 'cmd', 'uimode', 'night', 'no'); }
    });
    const crashes = adb('logcat', '-d').split('\n').filter(line => /F DEBUG|F chromium|FATAL EXCEPTION/.test(line));
    results.push({case: 'no crash', problems: crashes.slice(0, 5)});
    console.log(`${crashes.length ? 'FAIL' : 'pass'} no crash${crashes.length ? ': ' + crashes[0] : ''}`);
  } finally { server.close(); }
  fs.writeFileSync(path.join(evidence, 'split-view.json'), JSON.stringify({cases: results}, null, 2) + '\n');
  if (results.some(r => r.problems.length)) process.exitCode = 1;
}

if (import.meta.filename === process.argv[1]) main(process.argv.slice(2)).catch(error => { console.error(error); process.exit(1); });
