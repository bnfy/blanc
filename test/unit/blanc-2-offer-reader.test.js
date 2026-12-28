'use strict';

// Reading the offer file from blanc.day: Node's own fetch against a real
// server, since Electron's session.fetch follows the same standard.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createOfferReader } = require('../../src/main/blanc-2-offer-reader');

async function serve(t, handler) {
  const requests = [];
  const server = http.createServer((request, response) => { requests.push(request); handler(request, response); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { url: `http://127.0.0.1:${server.address().port}/mac.json`, requests };
}
const reader = (url, options = {}) => createOfferReader({ url, getSession: () => ({ fetch }), ...options });

test('it returns the file as it is, and asks without cookies or anything about the person', async (t) => {
  const { url, requests } = await serve(t, (_request, response) => response.end('{"schema":1}'));
  assert.equal(await reader(url)(), '{"schema":1}');
  assert.equal(requests[0].url, '/mac.json', 'no query');
  for (const name of ['cookie', 'authorization', 'referer', 'x-user-staging-id']) assert.equal(requests[0].headers[name], undefined, name);
});

test('a missing file is no offer; any other answer is a failure', async (t) => {
  let status = 404;
  const { url } = await serve(t, (_request, response) => { response.statusCode = status; response.end('no'); });
  assert.equal(await reader(url)(), null);
  for (status of [500, 403, 204]) await assert.rejects(reader(url)(), String(status));
});

test('a redirect is not followed', async (t) => {
  const { url, requests } = await serve(t, (_request, response) => { response.writeHead(302, { Location: '/other' }); response.end(); });
  await assert.rejects(reader(url)());
  assert.equal(requests.length, 1);
});

test('a file that is too long, or never ends, is given up', async (t) => {
  const { url } = await serve(t, (_request, response) => response.end('x'.repeat(16 * 1024 + 1)));
  await assert.rejects(reader(url)(), /too long/);
  const slow = await serve(t, (_request, response) => response.write('{'));
  await assert.rejects(reader(slow.url, { timeoutMs: 100 })());
});

test('an unreachable server is a failure', async () => {
  await assert.rejects(reader('http://127.0.0.1:1/mac.json')());
});

test('Settings says that Blanc asks blanc.day about Blanc 2, in every language', () => {
  for (const locale of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) {
    const catalog = require(`../../copy/messages/${locale}.json`);
    const { message } = (catalog.messages ?? catalog)['settings.help.blancConnectsToWebsites'];
    assert.match(message, /GitHub.*blanc\.day.*Blanc 2/, locale);
  }
});
