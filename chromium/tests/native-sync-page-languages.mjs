// Settings → Sync in another interface language, on a real build.
// The page was English in every language (the December 24, 2026 audit): its
// strings were English AddString lines and literals in the page. This opens
// the page in LANGUAGE (de by default), walks it through Sync off, the code
// and passphrase forms, Sync on, More options, the recovery-code question, the
// pairing sheet, Choose Spaces and a move to another sync, and at each stop requires every piece
// of text in the page, shown or not, to be made of that language's entries in
// blanc/common/settings_strings.h. It saves a picture of each stop.
//   node chromium/tests/native-sync-page-languages.mjs CONFIG OUT [LANGUAGE]
// Run it with LANGUAGE en-XX-control to see it fail: the page is then English
// and is held to the German table.
// Local Worker; no production endpoint.
import fs from 'node:fs';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {assertRendering, assertNodeRuntime} from './lib/render-guard.mjs';
import {NativeFixture} from './lib/fixture.mjs';
import {waitFor} from './lib/cdp.mjs';
import {osLanguageFlags} from './lib/platform.mjs';
import {installDriver, nativeCall} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';

const require = createRequire(import.meta.url);
const {createSyncFixture} = require('../../test/desktop/support/sync-fixture.js');
const {peer} = require('./android/support/sync-peer.cjs');
const [configFile, out, asked = 'de'] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();
assert.equal(fs.existsSync(out), false);
fs.mkdirSync(out, {recursive: true});
// The control launches in English and checks against German.
const control = asked === 'en-XX-control';
const launchLanguage = control ? 'en' : asked;
const language = control ? 'de' : asked;
const header = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../blanc/common/settings_strings.h'), 'utf8');
const table = (code) => new Map([...(header.split(`kStrings_${code.replace('-', '_')} = {{`)[1] ?? '').split('}};')[0]
  .matchAll(/\{"(blancSync\w+)", u("(?:[^"\\\n]|\\.)*")\}/g)].map((m) => [m[1], JSON.parse(m[2])]));
const words = table(language), english = table('en');
assert.ok(words.size >= 110 && language !== 'en', `the ${language} table has ${words.size} Sync entries`);

// A piece of text is the page's own if it is an entry, an entry with its
// {placeholders} filled, or entries joined by spaces and punctuation. Text
// with no letters (a time, a count, a dash) needs no entry.
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Entries lose the same outer punctuation as the page's text, so a sentence that
// ends in a colon, or in a time that is still empty, compares equal.
const bare = (text) => text.replace(/\s+/g, ' ').replace(/^[\s—:()·,]+|[\s—:()·,]+$/g, '');
const exact = new Set([...words.values()].flatMap((value) => [bare(value), bare(value.replace(/\{\w+\}/g, ''))]));
const patterns = [...words.values()].filter((value) => /\{\w+\}/.test(value)).map(bare)
  .map((value) => new RegExp('^' + value.split(/\{\w+\}/).map(escape).join('[^]*') + '$', 'u'));
const memo = new Map();
function own(text) {
  const s = bare(text);
  if (!/\p{L}/u.test(s) || exact.has(s)) return true;
  if (memo.has(s)) return memo.get(s);
  memo.set(s, false);
  let result = patterns.some((pattern) => pattern.test(s));
  for (let i = s.indexOf(' '); !result && i !== -1; i = s.indexOf(' ', i + 1))
    result = own(s.slice(0, i)) && own(s.slice(i + 1));
  memo.set(s, result);
  return result;
}
assert.ok(own(`${words.get('blancSyncOn')} ${words.get('blancSyncNotSynced')}`) && own('9:58') && !own('Turn on Sync'), 'the text check accepts the table and refuses English');

const result = {candidate: config.candidate, language, launched: launchLanguage, checks: [], stops: {}, foreign: {}};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const deep = `const all=(s,r=document)=>[...r.querySelectorAll('*')].flatMap(e=>[...(e.matches(s)?[e]:[]),...(e.shadowRoot?all(s,e.shadowRoot):[])]);
 const host=all('settings-blanc-sync-page')[0],root=host?.shadowRoot,el=id=>root.getElementById(id);
 const visible=id=>{const e=el(id);return !!e&&!e.hidden&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0;};`;
let fixture, worker, page, other;
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-sync-language-'));
const run = (code) => page.eval(`(async()=>{${deep}${code}})()`);
const until = (code, label, timeout = 120000) => waitFor(() => run(code), Boolean, label, timeout);
const click = async (id) => assert.equal(await run(`const b=el(${JSON.stringify(id)});const d=b?.closest('details');if(d&&!d.open)d.open=true;
  if(!b||b.disabled||!b.getBoundingClientRect().width)return false;b.focus();b.click();return true;`), true, `click ${id}`);
// Every piece of text the page holds, shown or hidden: its text nodes, the
// labels read aloud, the section's title and the menu's label.
const read = () => run(`const texts=[];
  const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  for(let n;(n=walk.nextNode());){const t=n.textContent.replace(/\\s+/g,' ').trim();if(t&&n.parentElement?.tagName!=='STYLE')texts.push(t);}
  for(const e of root.querySelectorAll('[aria-label],[placeholder],[title]'))for(const a of ['aria-label','placeholder','title'])if(e.getAttribute(a)&&!(a==='placeholder'&&e.id==='syncDeviceName'&&e.getAttribute(a)===${JSON.stringify(computerName)}))texts.push(e.getAttribute(a));
  texts.push(root.querySelector('settings-section')?.pageTitle??'(no section title)');
  texts.push(all('a#blancSync .menu-label')[0]?.textContent.trim()??'(no menu label)');
  return texts;`);
const shoot = async (name) => {
  await sleep(600);
  const {data} = await page.send('Page.captureScreenshot', {format: 'png'});
  fs.writeFileSync(path.join(out, `${language}-${name}.png`), Buffer.from(data, 'base64'));
};
// The device name field's placeholder is this computer's own name, which must be
// the one the system reports; that placeholder is the only place it is excused.
const computerName = process.platform === 'darwin'
  ? execFileSync('/usr/sbin/scutil', ['--get', 'ComputerName'], {encoding: 'utf8'}).trim() : os.hostname();
// Names a person typed, and codes, are theirs. Nothing else is excused.
const theirs = (text, names) => names.includes(text) || /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(text);
async function stop(name, names = []) {
  const texts = await read();
  const foreign = [...new Set(texts.filter((text) => !theirs(text, names) && !own(text)))];
  // The same check from the other side: no English sentence anywhere.
  const joined = texts.join('\n');
  for (const [key, value] of english) {
    const sentence = value.split(/\{\w+\}/).sort((a, b) => b.length - a.length)[0].trim();
    if (/\s/.test(sentence) && sentence.length >= 12 && words.get(key) !== value && joined.includes(sentence)) foreign.push(`English ${key}: ${sentence}`);
  }
  result.stops[name] = texts.length;
  if (foreign.length) result.foreign[name] = foreign;
  await shoot(name);
}
try {
  worker = await createSyncFixture();
  assert.equal(new URL(worker.url).hostname, '127.0.0.1');
  fixture = new NativeFixture();
  fixture.extraArgs = [`--blanc-sync-endpoint=${worker.url}`, ...osLanguageFlags(launchLanguage)];
  await fixture.launch(config, path.join(parent, 'browser'), {testHooks: true, diskAssets: false});
  await assertRendering((e) => fixture.host.eval(e));
  await installDriver(fixture.host);
  const w = createWorld(fixture);
  await w.reset();
  await w.call('setWindowContentSize', 1280, 900).catch(() => 0);
  await w.api('openPage', ['settings', 'sync']);
  const target = await waitFor(async () => (await fixture.targets()).find((t) => t.type === 'page' && /^(blanc|chrome):\/\/settings/.test(t.url)), Boolean, 'Settings', 20000);
  page = await fixture.connectTarget(target);
  await until(`return location.pathname==='/sync'&&host?.hasAttribute('blanc-ready')&&visible('syncTurnOn')`, 'the Sync page, off');
  result.interfaceLanguage = await run(`return document.documentElement.lang`);

  // 1. Sync off, with Other ways open.
  await run(`el('syncOtherWays').open=true;`);
  await stop('1-off');
  assert.equal(await run(`return el('syncStatus').textContent.trim()`), words.get('blancSyncOff'), 'the status line says Sync is off');
  assert.equal(await run(`return el('syncTurnOn').textContent.trim()`), words.get('blancSyncTurnOn'));

  // 2. Add this device with a code, and a code that isn't one.
  await click('syncPathCode');
  await until(`return visible('syncCodeForm')`, 'the code form');
  await until(`return root.activeElement===el('syncCode')`, 'focus in the code field', 10000);
  await run(`const f=el('syncCode');f.value='k7mr4px';f.dispatchEvent(new InputEvent('input',{inputType:'insertText',bubbles:true,composed:true}));await host.updateComplete;`);
  assert.ok(await run(`return el('syncCode').value==='k7mr-4px'&&el('syncCodeConnect').disabled&&!visible('syncError')`), 'group a partial code without warning while typing');
  await run(`el('syncCode').blur()`);
  await until(`return visible('syncError')`, 'the notice for a bad code', 10000);
  assert.equal(await run(`return el('syncError').textContent.trim()`), words.get('blancSyncPairInvalid'), 'a notice the page writes itself');
  await stop('2-code');
  await run(`const data=new DataTransfer();data.setData('text/plain',' k7mr 4px2 ');
    el('syncCode').dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));await host.updateComplete;`);
  assert.ok(await run(`return el('syncCode').value==='k7mr-4px2'&&!el('syncCodeConnect').disabled&&!visible('syncError')`), 'a full paste replaces a partial code without submitting');
  await click('syncBack');

  // 3. A sync name and passphrase.
  await click('syncPathJoin');
  await until(`return visible('syncNameForm')`, 'the passphrase form');
  await stop('3-passphrase');
  await click('syncBack');

  // 4. Sync on. The account is named by the table's own default name.
  await nativeCall(fixture.host, 'desktopSyncCall', ['sync.resetRequestWindowForTest'], null, 270000);
  await click('syncTurnOn');
  await until(`return visible('syncOn')&&!visible('syncBusy')`, 'Sync on', 200000);
  assert.equal(await run(`return el('syncAccount').textContent.trim()`), words.get('blancSyncDefaultName'));
  assert.ok((await run(`return el('syncStatus').textContent.trim()`)).startsWith(words.get('blancSyncOn')), 'the status line says Sync is on');
  await run(`host.scrollIntoView({block:'start'});`);
  await stop('4-on');

  // 5. More options: the recovery code row and Turn off sync.
  await run(`el('syncMore').open=true;el('syncMore').scrollIntoView({block:'center'});`);
  await stop('5-more');

  // 5b. Connect to a different sync with a code: the form, wide and narrow, a
  // code that isn't one, and one nobody holds.
  const filled = (key, name) => words.get(key).replace('{name}', name);
  const typed = (code) => run(`const f=el('syncSwitchCode');f.value=${JSON.stringify(code)};f.dispatchEvent(new Event('input',{bubbles:true,composed:true}));`);
  const text = (id) => run(`return el(${JSON.stringify(id)}).textContent.trim()`);
  const unknown = async () => {
    await typed('ABCD-EFGH');
    await nativeCall(fixture.host, 'desktopSyncCall', ['sync.resetRequestWindowForTest'], null, 270000);
    await click('syncSwitchConnect');
    await until(`return visible('syncError')&&!visible('syncBusy')`, 'the refusal', 60000);
  };
  const mine = words.get('blancSyncDefaultName');
  assert.equal(await text('syncSwitchLabel'), words.get('blancSyncSwitchOpen'));
  assert.equal(await text('syncSwitchOpen'), words.get('blancSyncSwitchEnterCode'));
  await click('syncSwitchOpen');
  await until(`return visible('syncSwitchForm')`, 'the form for another sync', 10000);
  assert.equal(await text('syncSwitchTitle'), filled('blancSyncSwitchTitle', mine), 'the sync that would be left');
  assert.equal(await text('syncSwitchBody'), words.get('blancSyncSwitchBody').replaceAll('{name}', mine));
  assert.equal(await text('syncSwitchConnect'), words.get('blancSyncConnect'));
  assert.equal(await text('syncSwitchCancel'), words.get('blancSyncCancel'));
  await typed('K7MR-4PX');
  assert.equal(await text('syncError'), words.get('blancSyncPairInvalid'), 'a code that is not one');
  for (const [size, width] of [['wide', 1280], ['narrow', 640]]) {
    await w.call('setWindowContentSize', width, 900);
    await until(`el('syncSwitchForm').scrollIntoView({block:'center'});return Math.abs(outerWidth-${width})<40`, `the ${size} window`, 10000);
    await sleep(300);
    // Every line and button of the row and the form inside the page, none over another; and the
    // Devices row, whose button is long in most languages.
    const layout = await run(`const ids=['syncDevicesTitle','syncAddDevice','syncSwitchLabel','syncSwitchHint','syncSwitchTitle','syncSwitchBody','syncSwitchCode','syncSwitchCodeHint','syncSwitchConnect','syncSwitchCancel'];
      const boxes=ids.map(id=>{const e=el(id),r=e.getBoundingClientRect();return {id,x:r.x,y:r.y,right:r.right,bottom:r.bottom,cut:e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline'};});
      const right=root.querySelector('.sync-content').getBoundingClientRect().right,wrong=[];
      for(const b of boxes){if(b.x<0||b.right>right+1)wrong.push(b.id+' leaves the page');if(b.cut)wrong.push(b.id+' is cut off');}
      for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];if(a.x<b.right-1&&b.x<a.right-1&&a.y<b.bottom-1&&b.y<a.bottom-1)wrong.push(a.id+' over '+b.id);}
      return wrong;`);
    if (layout.length) result.layout = {...result.layout, [size]: layout};
    await stop(`5b-switch-${size}`);
  }
  await w.call('setWindowContentSize', 1280, 900);
  assert.equal(result.layout, undefined, JSON.stringify(result.layout));
  await unknown();
  assert.equal(await text('syncError'), words.get('blancSyncPairNotFound'), 'a code nobody holds');
  await stop('5b-switch-refused');
  await click('syncSwitchCancel');
  await until(`return !visible('syncSwitchForm')`, 'the form closed', 10000);

  // 6. The question before the recovery code is copied.
  await click('syncRecoveryRowCopy');
  await until(`return el('syncRecoveryDialog').open`, 'the recovery question', 10000);
  await stop('6-recovery');
  await click('syncRecoveryCancel');

  // 7. Add device: the pairing sheet with its code.
  await click('syncAddDevice');
  // The wrapper uses display: contents so Copy and Cancel can share a row.
  await until(`return !el('syncPairing').hidden && ['syncPairingQr','syncPairingCode','syncPairingRemaining','syncPairingCopy','syncPairingCancel'].every(visible)`, 'the pairing code and actions', 60000);
  await stop('7-pairing');
  assert.ok((await run(`return el('syncPairingRemaining').textContent.trim()`)).startsWith(words.get('blancSyncExpiresIn').split('{')[0].trim()), 'the countdown is in the language');
  await click('syncPairingCancel');
  await until(`return !el('syncPairingDialog').open`, 'the sheet closed', 10000);

  // 8. Choose Spaces to sync. A fresh profile may have no Space to offer; the
  // sheet or the notice that replaces it is checked either way.
  await click('syncSpacesChoose');
  await until(`return el('syncSpacesDialog').open||visible('syncError')`, 'Choose Spaces, or its notice', 60000);
  await sleep(2500);
  const spaces = await run(`return {open:el('syncSpacesDialog').open,names:host.choices_.map(c=>c.name)}`);
  await stop('8-spaces', spaces.names);
  if (spaces.open) await run(`[...el('syncSpacesDialog').querySelectorAll('cr-button')].at(-1).click();`);

  // 9. A real move, and the sentence that names the sync it joined.
  other = peer('Studio peer', worker.url);
  assert.equal((await other.sync.startNew({handle: 'Studio'})).ok, true);
  const {code} = await other.sync.beginPairing();
  assert.ok(code, 'the other sync shows a code');
  await until(`return !el('syncSpacesDialog').open`, 'the sheet closed', 10000);
  await nativeCall(fixture.host, 'desktopSyncCall', ['sync.resetRequestWindowForTest'], null, 270000);
  await click('syncSwitchOpen');
  await until(`return visible('syncSwitchForm')`, 'the form again', 10000);
  await typed(code);
  await click('syncSwitchConnect');
  await until(`return el('syncAccount').textContent.trim()==='Studio'&&!visible('syncBusy')`, 'the other sync', 270000);
  assert.equal(await text('syncJoined'), filled('blancSyncConnectedTo', 'Studio'), 'the sentence that names it');
  assert.equal(await run(`return visible('syncError')`), false, 'no error');
  await run(`el('syncJoined').scrollIntoView({block:'center'});`);
  await stop('9-switched', ['Studio', ...spaces.names]);

  assert.deepEqual(result.foreign, {}, `text that is not in the ${language} table`);
  result.checks.push(`the Sync page's text is all from the ${language} table at ${Object.keys(result.stops).length} stops (${Object.values(result.stops).reduce((a, b) => a + b, 0)} pieces of text)`);
  result.result = 'pass';
} catch (error) {
  result.result = error.code === 'BLANC_ENVIRONMENT_STOP' ? 'blocked-environment' : 'fail';
  result.error = String(error.stack || error);
  process.exitCode = 1;
  try { await shoot('failed'); } catch {}
} finally {
  try { await other?.sync.disable(); } catch {}
  const exit = fixture ? await fixture.close().catch(() => null) : null;
  if (exit && exit.code !== 0) result.exit = exit;
  try { await worker?.close?.(); } catch {}
  fs.rmSync(parent, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
  process.exit(process.exitCode ?? 0);
}
