'use strict';

// /mail/keep and /mail/keep/done: the early opt-in for beta testers, checked
// against the Mail Worker's keep route (bnfy/blanc-mail services/mail-worker,
// src/beta-keep.js; spec docs/superpowers/specs/2026-12-09-early-opt-in-design.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const escapeRegExp = (text) => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');

function headerBlock(route) {
  const match = read('site/public/_headers').match(new RegExp(`^${escapeRegExp(route)}\\n((?:  .*\\n?)+)`, 'm'));
  assert.ok(match, `_headers has a ${route} block`);
  return match[1];
}

test('the keep pages are unlisted, send no referrer and carry no analytics', () => {
  for (const [file, route] of [['site/src/pages/mail/keep.astro', '/mail/keep'], ['site/src/pages/mail/keep/done.astro', '/mail/keep/done']]) {
    const page = read(file);
    assert.ok(page.includes(`path="${route}"`), file);
    assert.match(page, /analytics=\{false\}/, file);
    assert.match(page, /robots="noindex,nofollow"/, file);
    assert.doesNotMatch(page, /data-track|googletagmanager/, file);
    const block = headerBlock(route);
    assert.match(block, /Referrer-Policy: no-referrer/, route);
    assert.match(block, /connect-src 'self';/, route);
    assert.doesNotMatch(block, /google|cloudflareinsights/, route);
  }
});

test('the keep page reads its token from the hash and posts it only on Continue', () => {
  const page = read('site/src/pages/mail/keep.astro');
  assert.match(page, /location\.hash/);
  assert.doesNotMatch(page, /location\.search/, 'the token never goes in a query string');
  assert.match(page, /\/mail\/api\/v1\/mailbox\/beta\/keep/);
  assert.match(page, /addEventListener\('submit'/);
  assert.match(page, /<button class="mail-keep-button" type="submit"[^>]*\bdisabled>/, 'no press before the script is ready');
  assert.doesNotMatch(page, /@inbox\.day|@blnc\.page/, 'the page shows no address');
});

test('annual comes first, recommended and checked, with the prices the offer email gives', () => {
  const page = read('site/src/pages/mail/keep.astro');
  const annual = page.indexOf('value="annual"');
  const monthly = page.indexOf('value="monthly"');
  assert.ok(annual > 0 && monthly > annual, 'annual before monthly');
  assert.match(page, /value="annual" checked/);
  assert.ok(page.includes('Recommended'));
  assert.ok(page.includes('$34.99 for the first year once per Polar account, then $49.99 a year'));
  assert.ok(page.includes('$5.99 a month'));
});

test('each answer from the keep route has its own message, and busy retries once', () => {
  const page = read('site/src/pages/mail/keep.astro');
  for (const text of [
    'This link has expired or has already been used. Email support@blanc.day for a new one.',
    'The $34.99 first year isn’t available right now. Email support@blanc.day.',
    'One moment, your checkout is being prepared.',
    'Polar isn’t answering. Try again in a minute.',
  ]) assert.ok(page.includes(text), text);
  assert.ok(page.includes('You’ve already kept this address. Check your email for the confirmation.'));
  assert.match(page, /'already_kept'/);
  assert.match(page, /res\.status === 404/);
  assert.match(page, /'discount_unavailable'/);
  assert.match(page, /res\.status === 503/);
  assert.match(page, /sleep\(3000\); return start\(plan, true\)/);
  assert.match(page, /return start\(plan, true\); \}\n\s+status\.textContent = MESSAGES\.other;/, 'a second busy does not leave the page saying one moment');
});

test('the done page says what happens next', () => {
  const page = read('site/src/pages/mail/keep/done.astro');
  assert.ok(page.includes('You’re keeping your address.'));
  assert.ok(page.includes('We’ll email you to confirm in a few minutes. Nothing is charged until the beta ends.'));
});
