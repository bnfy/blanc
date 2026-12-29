// A page that can't load must not make the browser ask Google anything (patch
// 0174). Chromium's own default looked up google.com when an address couldn't
// be found, and asked connectivitycheck.gstatic.com after a certificate error.
// Nothing leaves the machine: every name but loopback resolves to nothing, and
// the fixture's proxy records and refuses each request.
//   node chromium/tests/native-no-google-probe.mjs runtime-config.json result.json
import assert from 'node:assert/strict';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import {fixtureCertificate, NativeFixture} from './lib/fixture.mjs';

const [configPath, outFile] = process.argv.slice(2);
if (!configPath || !outFile) throw Error('Usage: native-no-google-probe.mjs runtime-config.json result.json');
const config = JSON.parse(fs.readFileSync(configPath));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const result = {candidate: config.candidate, checks: {}, status: 'started'};
const fixture = new NativeFixture();
// The missing address skips the proxy, so the browser itself fails to find it.
fixture.extraArgs = ['--proxy-bypass-list=127.0.0.1;localhost;no-such-site.example'];
const {key, cert} = fixtureCertificate('badcert.test');
const server = https.createServer({key, cert}, (_, response) => response.end('never shown'));
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

async function failedPage(url) {
  const reply = await fixture.page.send('Page.navigate', {url});
  await pause(6000); // The probe answers within its own five-second limit.
  return {errorText: reply.errorText, code: await fixture.page.eval(
    "document.querySelector('.error-code, #error-code')?.textContent.trim() ?? ''")};
}

try {
  await fixture.launch(config, fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-no-google-probe-')) + '/case', {diskAssets: false});
  const missing = result.checks.missing = await failedPage('https://no-such-site.example/');
  // The page's code changes to DNS_PROBE_… as soon as Chromium starts asking.
  assert.equal(missing.errorText, 'net::ERR_NAME_NOT_RESOLVED');
  assert.equal(missing.code, 'ERR_NAME_NOT_RESOLVED');
  const certificate = result.checks.certificate = await failedPage(`https://localhost:${server.address().port}/`);
  assert.match(certificate.errorText, /^net::ERR_CERT_/);
  result.checks.google = fixture.egress.map(({target}) => target).filter(target => /google|gstatic/i.test(target));
  assert.deepEqual(result.checks.google, []);
  result.status = 'passed';
} catch (error) {
  result.status = 'failed';
  result.error = String(error.stack || error);
} finally {
  result.browserExit = await fixture.close();
  server.closeAllConnections();
  server.close();
  if (result.status === 'passed' && result.browserExit?.code !== 0) result.status = 'failed';
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({status: result.status, checks: result.checks, error: result.error?.split('\n')[0]}));
}
if (result.status !== 'passed') process.exitCode = 1;
