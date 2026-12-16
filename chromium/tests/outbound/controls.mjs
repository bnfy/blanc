// Outbound-isolation negative controls (S1.1): deliberate attempts to leave
// the Mac by every path the OS block must stop. Each one records its window;
// analyze.mjs requires each to appear in the pf log, or the run is invalid.
// Node tries direct TCP, QUIC-shaped UDP, DNS, DoH, DoT, STUN and IPv6; a
// browser launched without the proxy tries direct HTTPS, QUIC and WebRTC STUN
// from a fixture page: the Prototype through its test hooks, or with
// --browser APP a packaged release build over plain DevTools
// (release-browser.mjs; beta-user.sh passes the beta, 2026-12-14).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import dgram from 'node:dgram';
import {NativeFixture} from '../lib/fixture.mjs';
import {connect} from '../lib/cdp.mjs';
import {ReleaseBrowser} from './release-browser.mjs';

const [configPath, outFile, ...rest] = process.argv.slice(2);
const releaseApp = rest[0] === '--browser' ? rest[1] : null;
if (!configPath || !outFile || (rest.length && !releaseApp)) throw Error('Usage: controls.mjs runtime-config.json result.json [--browser APP]');
const config = JSON.parse(fs.readFileSync(configPath));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const controls = [];

async function control(name, family, proto, address, port, attempt) {
  const started = new Date().toISOString();
  let outcome;
  try { outcome = await attempt(); } catch (e) { outcome = 'error: ' + e.code; }
  await pause(500);
  controls.push({name, family, proto, address, port, started, finished: new Date().toISOString(), outcome});
}
const tcp = (address, port) => () => new Promise(resolve => {
  const socket = net.connect({host: address, port, timeout: 3000});
  socket.once('connect', () => { socket.destroy(); resolve('connected'); });
  socket.once('timeout', () => { socket.destroy(); resolve('timed out'); });
  socket.once('error', e => resolve('error: ' + e.code));
});
const udp = (type, address, port, payload) => () => new Promise(resolve => {
  const socket = dgram.createSocket(type);
  socket.send(payload, port, address, error => { setTimeout(() => { socket.close(); resolve(error ? 'error: ' + error.code : 'sent'); }, 1000); });
});
// A DNS query for example.com, a QUIC long-header Initial's first bytes, and a
// STUN binding request.
const DNS = Buffer.from('123401000001000000000000076578616d706c6503636f6d0000010001', 'hex');
const QUIC = Buffer.concat([Buffer.from('c000000001', 'hex'), Buffer.alloc(1195)]);
const STUN = Buffer.from('000100002112a442' + '0102030405060708090a0b0c', 'hex');

await control('node-tcp', 'inet', 'tcp', '1.1.1.1', 443, tcp('1.1.1.1', 443));
await control('node-quic', 'inet', 'udp', '1.1.1.1', 443, udp('udp4', '1.1.1.1', 443, QUIC));
await control('node-dns', 'inet', 'udp', '8.8.8.8', 53, udp('udp4', '8.8.8.8', 53, DNS));
await control('node-doh', 'inet', 'tcp', '8.8.8.8', 443, tcp('8.8.8.8', 443));
await control('node-dot', 'inet', 'tcp', '1.1.1.1', 853, tcp('1.1.1.1', 853));
await control('node-stun', 'inet', 'udp', '74.125.250.129', 19302, udp('udp4', '74.125.250.129', 19302, STUN));
await control('node-tcp6', 'inet6', 'tcp', '2606:4700:4700::1111', 443, tcp('2606:4700:4700::1111', 443));

// The browser itself, with no proxy: direct HTTPS, forced QUIC and STUN.
// Since Chromium 160 the browser can take longer than the fixture's waits to
// start in the test user's background session (December 6, 2026: the Island
// host answered nothing for 20 s, then worked after a reload), so its windows
// aren't throttled as background ones, and a slow start gets two fresh tries.
// Each failed start is kept with its log; the controls themselves don't change.
const launchFailures = [];
let fixture;
let browserError = null;
try {
  for (let attempt = 1; ; attempt++) {
    const flags = ['--enable-quic', '--origin-to-force-quic-on=1.0.0.1:443',
      '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'];
    fixture = releaseApp ? new ReleaseBrowser() : new NativeFixture();
    try {
      if (releaseApp) await fixture.launch(releaseApp, flags);
      else await fixture.launch(config, fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-controls-')) + '/case', {diskAssets: false, direct: flags});
      break;
    } catch (e) {
      if (attempt === 3) throw e;
      launchFailures.push(String(e).split('\n')[0]);
      try { fs.copyFileSync(path.join(fixture.directory, 'browser.log'), `${outFile}.launch-${attempt}.browser.log`); } catch {}
      await fixture.close().catch(() => {});
      await pause(10000);
    }
  }
  const page = fixture.page;
  await control('browser-tcp', 'inet', 'tcp', '1.1.1.1', 443, () =>
    page.eval(`fetch('https://1.1.1.1/', {mode: 'no-cors'}).then(() => 'answered', e => 'refused: ' + e.message)`));
  await control('browser-quic', 'inet', 'udp', '1.0.0.1', 443, () =>
    page.eval(`fetch('https://1.0.0.1/', {mode: 'no-cors'}).then(() => 'answered', e => 'refused: ' + e.message)`));
  await control('browser-stun', 'inet', 'udp', '74.125.250.129', 19302, () => page.eval(`new Promise(resolve => {
    const pc = new RTCPeerConnection({iceServers: [{urls: 'stun:74.125.250.129:19302'}]});
    pc.createDataChannel('probe');
    pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') { pc.close(); resolve('gathered'); } };
    pc.createOffer().then(offer => pc.setLocalDescription(offer));
    setTimeout(() => { pc.close(); resolve('timed out'); }, 6000);
  })`));
} catch (e) {
  browserError = String(e.stack || e);
  // The case folder is in the test user's private temporary folder, which the
  // owner can't read: keep the browser's log beside the result, and print the
  // DevTools targets to the run's log (not a file: they come from the network).
  try { fs.copyFileSync(path.join(fixture.directory, 'browser.log'), outFile + '.browser.log'); } catch {}
  try { console.error('DevTools targets:', JSON.stringify(await fixture.targets())); } catch {}
  // Why the Island host didn't come up: reload it with its errors and console
  // recorded, then read its state (Chromium 160 in the test user's background
  // session, December 6, 2026).
  try {
    const target = (await fixture.targets?.() ?? []).find(t => t.url.includes('/host.html'));
    const host = await connect(target);
    const events = [];
    for (const method of ['Runtime.exceptionThrown', 'Runtime.consoleAPICalled', 'Log.entryAdded'])
      host.on(method, params => events.push({method, params}));
    await host.send('Runtime.enable', {}, 30000);
    await host.send('Log.enable', {}, 30000);
    await host.send('Page.reload', {}, 30000);
    await pause(8000);
    const state = await host.eval(`(async () => ({readyState: document.readyState, visibility: document.visibilityState,
      hasFocus: document.hasFocus(), host: typeof window.BlancPrototypeHost, scripts: [...document.scripts].map(s => s.src),
      frame: await new Promise(resolve => { requestAnimationFrame(() => resolve('frame')); setTimeout(() => resolve('no frame in 3 s'), 3000); })}))()`, undefined, 30000);
    fs.writeFileSync(outFile + '.host.json', JSON.stringify({state, events}, null, 2) + '\n');
    host.close();
  } catch (diagnosis) {
    fs.writeFileSync(outFile + '.host.json', JSON.stringify({diagnosisError: String(diagnosis.stack || diagnosis)}, null, 2) + '\n');
  }
} finally {
  await fixture.close().catch(() => {});
}
fs.writeFileSync(outFile, JSON.stringify({candidate: config.candidate, user: os.userInfo().username,
  browser: releaseApp ? path.basename(releaseApp) : 'prototype', controls, launchFailures, browserError}, null, 2) + '\n');
console.log(JSON.stringify({controls: controls.map(c => `${c.name}: ${c.outcome}`), browserError: browserError?.split('\n')[0] ?? null}));
