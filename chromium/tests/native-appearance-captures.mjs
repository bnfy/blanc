// Pictures of Settings → Appearance for a person to look at: the top of the
// page, the Mouse gestures row, the Edit gestures dialog and the dialog after a
// stroke is added from the keyboard, in light and dark. It proves only that the
// page opens and that nothing is cut off sideways; the pictures are the result.
//   node chromium/tests/native-appearance-captures.mjs CONFIG OUT
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {NativeFixture} from './lib/fixture.mjs';
import {waitFor} from './lib/cdp.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';

const [configFile, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configFile));
assert.equal(fs.existsSync(out), false);
fs.mkdirSync(out, {recursive: true});
const f = new NativeFixture(), w = createWorld(f), result = {candidate: config.candidate, checks: [], labels: null};
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-appearance-'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Settings is nested shadow roots: search them all.
const deep = `const all=(s,r=document)=>[...r.querySelectorAll('*')].flatMap(e=>[...(e.matches(s)?[e]:[]),...(e.shadowRoot?all(s,e.shadowRoot):[])]);`;
try {
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: true, diskAssets: false});
  await installDriver(f.host);
  await w.reset();
  await w.call('setWindowContentSize', 1280, 900).catch(() => 0);
  await w.api('openPage', ['settings', 'appearance']);
  const target = await waitFor(async () => (await f.targets()).find((t) => t.type === 'page' && /^(blanc|chrome):\/\/settings/.test(t.url)), Boolean, 'Settings', 15000);
  const page = await f.connectTarget(target);
  const run = (code) => page.eval(`(async()=>{${deep}${code}})()`);
  await waitFor(() => run(`return all('#blancGestureEdit, #blancMouseGestures').length`), (n) => n > 0, 'Mouse gestures', 15000);
  const shoot = async (name) => {
    await sleep(500);
    const {data} = await page.send('Page.captureScreenshot', {format: 'png'});
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(data, 'base64'));
  };
  await run(`const s=all('#blancMouseGestures')[0];if(!s.checked)s.click();`);
  await sleep(500);
  result.labels = await run(`return all('settings-toggle-button, .settings-box, .cr-row').filter(e=>e.offsetParent).map(e=>(e.label||e.innerText||'').trim().split('\\n')[0]).filter(Boolean)`);
  for (const scheme of ['light', 'dark']) {
    await page.send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: scheme}]});
    await run(`all('#blancMouseGestures')[0].getRootNode().host.scrollIntoView({block:'end'});all('settings-appearance-page')[0]?.scrollIntoView({block:'start'});`);
    await shoot(scheme + '-1-top');
    await run(`all('#blancMouseGestures')[0].scrollIntoView({block:'center'});`);
    await shoot(scheme + '-2-gestures');
    await run(`all('#blancGestureEdit')[0].click();`);
    await shoot(scheme + '-3-edit');
    await run(`all('#blancGestureAdd')[0].click();await new Promise(r=>setTimeout(r,200));
      for(const key of ['ArrowDown','ArrowRight'])all('#pad')[0].dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));`);
    await shoot(scheme + '-4-add');
    const cut = await run(`return all('cr-dialog button, cr-dialog cr-button, cr-dialog select').filter(e=>e.offsetParent&&e.scrollWidth>e.clientWidth+1).map(e=>e.id||e.innerText)`);
    assert.deepEqual(cut, [], 'expected no label cut in ' + scheme);
    await run(`const c=all('cr-dialog').find(d=>d.open);c.cancel?c.cancel():c.close();`);
    await sleep(400);
  }
  result.checks.push('Settings → Appearance and Edit gestures open and are pictured in light and dark, with no label cut');
  result.result = 'pass';
} catch (error) {
  result.result = 'fail';
  result.error = String(error.stack || error);
  process.exitCode = 1;
} finally {
  await f.close().catch(() => 0);
  fs.rmSync(parent, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
