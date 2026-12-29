'use strict';

// Blanc Player's recent sites (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md): the
// sites Player has opened, newest first, at most 20, with no page addresses.
const test = require('node:test');
const assert = require('node:assert/strict');

const { recordSite, removeSite, normalizeSites, MAX_SITES } = require('../../src/main/player-recent-sites');

const entry = (site, at, extra = {}) => ({ site, host: `www.${site}`, title: site, at, ...extra });

test('recording keeps at most 20 sites, newest first', () => {
  let list = [];
  for (let i = 0; i < 21; i += 1) list = recordSite(list, entry(`site${i}.com`, i));
  assert.equal(MAX_SITES, 20);
  assert.equal(list.length, 20);
  assert.equal(list[0].site, 'site20.com');
  assert.equal(list.at(-1).site, 'site1.com');
});

test('recording a site again moves it to the front with its new host and title', () => {
  let list = [entry('netflix.com', 1), entry('spotify.com', 2)];
  list = recordSite(list, { site: 'netflix.com', host: 'help.netflix.com', title: 'Help', at: 3 });
  assert.deepEqual(list.map((item) => item.site), ['netflix.com', 'spotify.com']);
  assert.equal(list[0].host, 'help.netflix.com');
  assert.equal(list[0].title, 'Help');
});

test('removing a site drops only that row', () => {
  assert.deepEqual(removeSite([entry('a.com', 2), entry('b.com', 1)], 'a.com').map((item) => item.site), ['b.com']);
});

test('normalizing keeps only well-formed rows and never a path', () => {
  const list = normalizeSites([
    { site: 'netflix.com', host: 'www.netflix.com', title: 'Netflix', at: 5, path: '/watch/1', url: 'https://www.netflix.com/watch/1' },
    { site: 'bad.com', host: 42, at: 1 },
    { site: '', host: 'x', at: 1 },
    { site: 'evil.com', host: 'evil.com/../x', at: 1 },
    'junk',
  ]);
  assert.deepEqual(list, [{ site: 'netflix.com', host: 'www.netflix.com', scheme: 'https', title: 'Netflix', at: 5 }]);
  assert.deepEqual(normalizeSites(null), []);
});

test('a row without a title is named by its site; titles are capped', () => {
  const [row] = normalizeSites([{ site: 'spotify.com', host: 'open.spotify.com', at: 1 }]);
  assert.equal(row.title, 'spotify.com');
  const [long] = normalizeSites([{ site: 'a.com', host: 'a.com', title: 'x'.repeat(300), at: 1 }]);
  assert.equal(long.title.length, 120);
});

test('a row keeps whether its site was http or https, https by default', () => {
  const [http, https, unknown] = normalizeSites([
    { site: 'a.test', host: 'a.test:8080', scheme: 'http', at: 3 },
    { site: 'b.com', host: 'b.com', scheme: 'https', at: 2 },
    { site: 'c.com', host: 'c.com', scheme: 'ftp', at: 1 },
  ]);
  assert.equal(http.scheme, 'http');
  assert.equal(https.scheme, 'https');
  assert.equal(unknown.scheme, 'https');
});

test("a row is named after the site, never after what's playing", () => {
  const { siteNameFromTitle } = require('../../src/main/player-recent-sites');
  assert.equal(siteNameFromTitle('Stranger Things | Netflix', 'netflix.com'), 'Netflix');
  assert.equal(siteNameFromTitle('Netflix', 'netflix.com'), 'Netflix');
  assert.equal(siteNameFromTitle('Bohemian Rhapsody - song and lyrics by Queen | Spotify', 'spotify.com'), 'Spotify');
  assert.equal(siteNameFromTitle('Watch Movies & TV Shows Online – Prime Video', 'primevideo.com'), 'Prime Video');
  // No part of the title names the site: the domain.
  assert.equal(siteNameFromTitle('Bohemian Rhapsody', 'spotify.com'), 'spotify.com');
  assert.equal(siteNameFromTitle('', 'disneyplus.com'), 'disneyplus.com');
  assert.equal(siteNameFromTitle(null, '127.0.0.1'), '127.0.0.1');
});
