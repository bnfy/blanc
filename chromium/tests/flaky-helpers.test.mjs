// The harness races behind cases that passed only on a second try
// (STATUS 2026-12-19). Each test holds the race open, so the old helper fails.
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createAppShim,Page} from './lib/page-shim.mjs';
import {waitFor} from './lib/cdp.mjs';
import {island} from './adapters/island.mjs';
import {core} from './adapters/core.mjs';
import {tabs} from './adapters/tabs.mjs';
import {pages} from './adapters/pages.mjs';
import {debugOnlyQuitStop} from './lib/quit-check.mjs';
import {WORKSPACE_LIFECYCLE_STEPS} from './fork-steps/workspace-lifecycle.mjs';

// waitFor's own bound is 20 s; these only need to see a second read.
const quick = (read, accepts, label) => waitFor(read, accepts, label, 1000);

test('the tab layout follows a toggle that lands between the model and the strip reads', async () => {
 let model = 'island', drawn = 'island';
 const w = {waitFor: quick,
  snapshot: async () => { const tabLayout = model; model = drawn = 'vertical'; return {tabLayout}; },
  frame: () => ({evaluate: async () => drawn})};
 assert.equal(await island.tabLayout(w), 'vertical');
});

test('a frame that moves to another process mid-lookup is looked up again', async () => {
 const refusals = ['No frame for given id found', 'Cannot find context with specified id'];
 let describes = 0;
 const cdp = {eval: async () => true, on() {}, send: async method => {
  if (method === 'Runtime.evaluate') return {result: {objectId: 'owner'}};
  if (method === 'DOM.describeNode') return {node: {frameId: 'frame-' + ++describes}};
  if (method === 'Page.createIsolatedWorld') return {executionContextId: describes};
  return {};
 }};
 const page = new Page({cdp, url: 'http://127.0.0.1/'});
 page.app = {frameConnection: async () => ({
  send: async method => { if (describes === 1) throw Error(JSON.stringify({code: -32602, message: refusals[0]})); return cdp.send(method); },
  eval: async (expression, context) => { if (context === 2) throw Error(JSON.stringify({code: -32000, message: refusals[1]})); return 'ran in ' + context; },
 })};
 assert.equal(await page.frameLocator('#sandboxed').evalExpression('1'), 'ran in 3');
 // A script that may already have run is never repeated.
 page.app = {frameConnection: async () => ({send: cdp.send, eval: async () => { throw Error('Execution context was destroyed.'); }})};
 describes = 0;
 await assert.rejects(page.frameLocator('#sandboxed').evalExpression('1'), /was destroyed/);
 assert.equal(describes, 1);
});

test('fronting the window leaves an open Island panel its focus', async () => {
 const world = (mode, snapshots) => { const calls = [];
  return {calls, snapshot: async () => snapshots.length > 1 ? snapshots.shift() : snapshots[0],
   hostEval: async () => mode,
   app: {refresh: async () => {}, windows: () => [{targetId: 'T', bringToFront: async () => { calls.push('page'); }}]},
   native: async () => ({1: 'T'}),
   fixture: {host: {send: async method => { calls.push(method); }}}}; };
 const islandKey = {islandWindow: true, windowActive: true, browserWindowActive: false, activeTabId: 1};
 const open = world('panel', [islandKey]);
 assert.equal(await core.focusWindow(open), true);
 assert.deepEqual(open.calls, ['Page.bringToFront']);
 // With nothing open, the page still comes forward (extension popups need it).
 const closed = world(null, [islandKey, islandKey, {...islandKey, browserWindowActive: true}]);
 assert.equal(await core.focusWindow(closed), true);
 assert.deepEqual(closed.calls, ['Page.bringToFront', 'page']);
});

test('every click on the closed Island waits for the strip to paint the current state before aiming', async () => {
 const calls = [];
 const w = {hostEval: async expression => { if (expression.includes('BlancPrototypeHost.refresh()')) calls.push('refresh'); },
  frame: () => ({evaluate: async () => false, locator: css => ({click: async () => { calls.push(css); }})})};
 assert.equal(await tabs.clickInsecureBadge(w), true);
 await tabs.clickPillSpace(w);
 assert.deepEqual(calls, ['refresh', '#pillInsecure', 'refresh', '#pillSpace']);
 for (const file of ['private', 'capture'])
  assert.doesNotMatch(fs.readFileSync(new URL(`./fork-steps/${file}.mjs`, import.meta.url), 'utf8'), /locator\('#pill\w+'\)\.click/);
});

test('saving a Space waits for the window to be in it, not only for its name', async () => {
 const reads = [{items: []}, {items: [{name: 'Weekend', active: false}]}, {items: [{name: 'Weekend', active: true}]}];
 let read = 0;
 const step = WORKSPACE_LIFECYCLE_STEPS.get('a space named {string} is saved and this window is in it');
 await step.call({waitFor: quick, call: async () => reads[Math.min(read++, 2)]}, 'Weekend');
 assert.equal(read, 3);
 read = 0;
 await assert.rejects(step.call({waitFor: quick, call: async () => { read++; return reads[1]; }}, 'Weekend'), /this window in the space Weekend/);
});

test('only the shortcuts database assertion excuses an unclean quit', () => {
 const locked = '[84112:14632370:1216/022206.635405:FATAL:components/omnibox/browser/shortcuts_database.cc:68] database is locked';
 const noise = '[1:2:1216/022206.6:ERROR:base/process/kill_posix.cc:33] waitpid(1): No child processes (10)';
 assert.equal(debugOnlyQuitStop([noise, locked, 'Received signal 6', '0 Blanc Prototype Framework 0x0'].join('\n')), locked);
 for (const log of ['', noise,
  locked.replace('database is locked', 'database disk image is malformed'),
  locked + '\n[1:2:1216/022207.0:FATAL:blanc/browser/ui/blanc_prototype_ui.cc:10] Check failed: owner.',
  locked + '\nReceived signal 11 SEGV_MAPERR 000000000010'])
  assert.equal(debugOnlyQuitStop(log), null, JSON.stringify(log.slice(-60)));
});

test('a refused quiet keeps the browser\'s reasons, and a later success clears them', async () => {
 const answers = [false, true], asked = [];
 const w = {app: {releasePages() {}}, api: async () => answers.shift(),
  native: async (method, args) => { asked.push([method, ...args]); return {loading: true}; }};
 assert.equal(await tabs.sleepTab(w, '17'), false);
 assert.deepEqual(w.quietRefusal, {loading: true});
 assert.deepEqual(asked, [['quietState', 17]]);
 assert.equal(await tabs.sleepTab(w, '17'), true);
 assert.equal(w.quietRefusal, null);
});

test('releasing pages waits until the browser itself has let go of them', async () => {
 const targets = ['a', 'b'].map(id => ({id, type: 'page', url: `http://127.0.0.1/site/${id}`}));
 const attached = {a: 0, b: 0}, closed = [];
 const fixture = {host: {}, targets: async () => targets,
  connectTarget: async t => { attached[t.id] = Infinity; return {eval: async () => true, close() { closed.push(t.id); attached[t.id] = 2; }}; },
  browser: {send: async () => ({targetInfos: targets.map(t => ({targetId: t.id, attached: attached[t.id]-- > 0}))})}};
 const app = createAppShim(fixture);
 await app.refresh();
 const [a, b] = app.windows().filter(page => page.targetId);
 await a.evalExpression('1'); await b.evalExpression('1');
 await app.releasePages(a);
 assert.deepEqual(closed, ['a']);
 assert.ok(attached.a < 0, 'the browser answered that it detached');
 assert.ok(b.cdp, 'the other page keeps its connection');
 await app.releasePages();
 assert.deepEqual(closed, ['a', 'b']);
 assert.ok(attached.b < 0);
});

test('every step that lets go of pages waits for it', () => {
 for (const file of ['tabs', 'core', 'quiet-process', 'quiet-native']) {
  const source = fs.readFileSync(new URL(`./adapters/${file}.mjs`, import.meta.url), 'utf8');
  assert.equal([...source.matchAll(/(?<!await )w\.app\.releasePages\(/g)].length, 0, file);
 }
});

test('a Start Page button is pressed once the page is on show, when it can take focus', async () => {
 // The page stays hidden until its first layout (onboarding.css). A press
 // before then clicks the button but leaves focus where it was.
 const startPage = () => {
  let shown = false;
  const presses = [], document = {activeElement: null, body: {classList: {contains: name => name === 'layout-ready' && shown}}};
  const button = {focus() { if (shown) document.activeElement = button; }, click() { presses.push(document.activeElement === button); }};
  const row = {dataset: {siteKey: 'cnet.com'}, querySelector: css => css === '.name' ? {textContent: 'Favorite 8'} : button};
  Object.assign(document, {querySelectorAll: () => [row], getElementById: () => ({querySelectorAll: () => [row]})});
  setTimeout(() => { shown = true; }, 80);
  const page = {targetId: 'start', evalExpression: expression => vm.runInNewContext(expression, {document, setTimeout, Promise})};
  const w = {snapshot: async () => ({activeTabId: '1', tabs: [{id: '1', url: 'blanc://newtab/', committedUrl: 'chrome://newtab/'}]}),
   native: async () => ({1: 'start'}), app: {refresh: async () => {}, windows: () => [page]}};
  return {w, presses};
 };
 for (const [helper, name] of [['toggleFavoritePin', 'Favorite 8'], ['toggleBillboardPin', 'cnet.com'], ['hideBillboardSite', 'cnet.com']]) {
  const {w, presses} = startPage();
  assert.equal(await pages[helper](w, name), true, helper);
  assert.deepEqual(presses, [true], helper);
 }
});

test('what the Start Page shows is read once the page is on show', async () => {
 let shown = false;
 setTimeout(() => { shown = true; }, 80);
 const count = {hidden: false, getBoundingClientRect: () => ({width: 200, height: 20})};
 const document = {body: {classList: {contains: () => shown}}, getElementById: () => count};
 const page = {targetId: 'start', evalExpression: expression => vm.runInNewContext(expression, {document, setTimeout, Promise,
  getComputedStyle: () => ({display: 'block', visibility: shown ? 'visible' : 'hidden'})})};
 const w = {snapshot: async () => ({activeTabId: '1', tabs: [{id: '1', url: 'blanc://newtab/', committedUrl: 'chrome://newtab/'}]}),
  native: async () => ({1: 'start'}), app: {refresh: async () => {}, windows: () => [page]}};
 assert.equal(await pages.readStartBlockedCard(w), true);
});
