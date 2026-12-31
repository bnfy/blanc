'use strict';

// Offering Blanc 2 and starting the move (spec 2026-12-28): nothing installs
// without a click, and a click is checked against the offer once more.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBlanc2Move } = require('../../src/main/blanc-2-move');
const { ASK_AGAIN_MS } = require('../../src/main/blanc-2-offer');
const { englishT } = require('../support/english-t');

const SHA = `${'A'.repeat(86)}==`;
const OTHER_SHA = `${'B'.repeat(86)}==`;
const release = (version = '2.0.0', sha512 = SHA) => ({
  url: `https://github.com/bnfy/blanc/releases/download/v${version}/Blanc-${version}-mac-arm64.zip`, size: 9, sha512,
});
const offer = (o = {}) => JSON.stringify({ schema: 1, version: '2.0.0', share: 10, signIns: true, passkeys: true, file: release(), ...o });
const NOW = 1e12;
const UPDATE = 0;
const NOT_NOW = 1;
const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise(setImmediate); };

function setup({ serve = offer(), answer = NOT_NOW, data = {}, place = 50, context = {}, platform = 'darwin', ...options } = {}) {
  const state = {
    serve, answer, now: NOW, dialogs: [], updaters: [], data: { place, declinedAt: 0, ...data }, installs: 0, discards: 0, canStart: true, ownUpdates: 0,
  };
  const move = createBlanc2Move({
    readOffer: async () => {
      if (state.serve instanceof Error) throw state.serve;
      return state.serve;
    },
    store: { get data() { return state.data; }, update: (fn) => fn(state.data) },
    makeUpdater: (made) => {
      const updater = {
        offer: made, ready: false, downloads: 0, finish: null,
        download() { this.downloads += 1; return new Promise((resolve, reject) => { this.finish = (error) => { if (error) reject(error); else { this.ready = true; resolve(); } }; }); },
        async install() { state.installs += 1; if (state.installError) throw state.installError; },
        async discard() { state.discards += 1; this.ready = false; },
        isReady() { return this.ready; },
      };
      state.updaters.push(updater);
      return updater;
    },
    showDialog: async (dialog) => { state.dialogs.push(dialog); return { response: await (typeof state.answer === 'function' ? state.answer(dialog) : state.answer) }; },
    t: englishT,
    context: () => ({ usesUblock: false, hasPasskeys: false, ...context }),
    canStart: () => state.canStart,
    tellOwnUpdate: async () => { state.ownUpdates += 1; },
    platform, arch: 'arm64', translated: false, now: () => state.now,
    logger: { info() {}, warn() {}, error() {} },
    ...options,
  });
  return { move, state };
}

async function downloaded(options) {
  const all = setup(options);
  assert.equal(await all.move.check({ asked: true }), 'downloading');
  await settle();
  all.state.updaters[0].finish();
  await settle();
  return all;
}

test('someone who asks gets it whatever the share, and a click installs it', async () => {
  const { state } = await downloaded({ place: 99, answer: UPDATE });
  assert.equal(state.updaters.length, 1);
  assert.equal(state.dialogs.length, 1);
  const [dialog] = state.dialogs;
  assert.equal(dialog.message, 'Blanc 2 is ready for you');
  assert.deepEqual(dialog.buttons, ['Update to Blanc 2', 'Not Now']);
  assert.equal(dialog.cancelId, NOT_NOW, 'Esc is not a yes');
  assert.equal(state.installs, 1);
});

test('someone who does not ask waits for their turn', async () => {
  const waiting = setup({ place: 10 });
  assert.equal(await waiting.move.check({ asked: false }), 'none');
  assert.equal(waiting.state.updaters.length, 0);
  const turn = setup({ place: 9 });
  assert.equal(await turn.move.check({ asked: false }), 'downloading');
});

test('Not Now installs nothing and asks again after a week, or when asked', async () => {
  const { move, state } = await downloaded({ place: 0, answer: NOT_NOW });
  assert.equal(state.installs, 0);
  assert.equal(state.data.declinedAt, NOW);
  state.now += ASK_AGAIN_MS - 1;
  assert.equal(await move.check({ asked: false }), 'none');
  assert.equal(state.dialogs.length, 1);
  assert.equal(await move.check({ asked: true }), 'asked-person');
  assert.equal(state.dialogs.length, 2);
  state.now += ASK_AGAIN_MS;
  assert.equal(await move.check({ asked: false }), 'asked-person');
  assert.equal(state.updaters[0].downloads, 1, 'it is not downloaded again');
});

test('a pause or another file between the download and the click installs nothing', async () => {
  for (const later of [offer({ share: 0 }), offer({ version: '2.0.1', file: release('2.0.1') }), offer({ file: release('2.0.0', OTHER_SHA) }), null, '{']) {
    let changed = false;
    const all = setup();
    all.state.answer = () => {
      if (!changed) { changed = true; all.state.serve = later; return UPDATE; }
      return 0;
    };
    await all.move.check({ asked: true });
    await settle();
    all.state.updaters[0].finish();
    await settle();
    assert.equal(all.state.installs, 0);
    assert.equal(all.state.discards, 1);
    assert.equal(all.state.dialogs.length, 2);
    assert.equal(all.state.dialogs[1].message, 'Blanc 2 isn’t available right now');
    assert.equal(all.state.dialogs[1].detail, 'Blanc keeps working as before.');
  }
});

test('a click that cannot check the offer installs nothing and keeps the file', async () => {
  const all = setup();
  all.state.answer = () => { all.state.serve = new Error('offline'); return UPDATE; };
  await all.move.check({ asked: true });
  await settle();
  all.state.updaters[0].finish();
  await settle();
  assert.equal(all.state.installs, 0);
  assert.equal(all.state.discards, 0);
  assert.equal(all.state.dialogs[1].message, 'Update check failed');
});

test('a move that cannot start says Blanc goes on as before', async () => {
  const all = setup({ answer: UPDATE });
  all.state.installError = new Error('signature');
  await all.move.check({ asked: true });
  await settle();
  all.state.updaters[0].finish();
  await settle();
  assert.equal(all.state.dialogs[1].message, 'Blanc 2 isn’t available right now');
  assert.equal(await all.move.check({ asked: true }), 'asked-person', 'it can be tried again');
});

test('checking twice makes one download, and one question', async () => {
  let reply;
  const { move, state } = setup({ answer: () => new Promise((resolve) => { reply = resolve; }) });
  assert.deepEqual(await Promise.all([move.check({ asked: true }), move.check({ asked: true })]), ['downloading', 'downloading']);
  assert.equal(await move.check({ asked: false }), 'none');
  await settle();
  assert.equal(state.updaters.length, 1);
  assert.equal(state.updaters[0].downloads, 1);
  state.updaters[0].finish();
  await settle();
  assert.equal(await move.check({ asked: true }), 'asked-person');
  assert.equal(state.dialogs.length, 1, 'the question is already on screen');
  state.serve = offer({ version: '2.0.1', file: release('2.0.1') });
  assert.equal(await move.check({ asked: true }), 'asked-person');
  await settle();
  assert.equal(state.updaters.length, 1, 'nothing is swapped under an open question');
  reply(NOT_NOW);
  await settle();
});

test('Blanc 1\'s own update goes first', async () => {
  const { move, state } = setup();
  state.canStart = false;
  assert.equal(await move.check({ asked: true }), 'none');
  assert.equal(state.updaters.length, 0);
});

test('Blanc 1\'s update that arrives during the download goes first, and the file is kept', async () => {
  const { move, state } = setup({ place: 0, answer: UPDATE });
  await move.check({ asked: true });
  await settle();
  state.canStart = false;
  state.updaters[0].finish();
  await settle();
  assert.equal(state.dialogs.length, 0);
  assert.equal(state.discards, 0);
  state.canStart = true;
  assert.equal(await move.check({ asked: false }), 'asked-person');
  assert.equal(state.updaters[0].downloads, 1);
  assert.equal(state.installs, 1);
});

test('a click while Blanc 1 has its own update shows that one instead', async () => {
  const all = setup({ place: 0 });
  all.state.answer = () => { all.state.canStart = false; return UPDATE; };
  await all.move.check({ asked: false });
  await settle();
  all.state.updaters[0].finish();
  await settle();
  assert.equal(all.state.installs, 0);
  assert.equal(all.state.ownUpdates, 1);
  assert.equal(all.state.discards, 0);
  assert.equal(all.state.data.declinedAt, 0, 'they said yes');
});

test('an unreachable server is a failed check, a missing file is no offer', async () => {
  assert.equal(await setup({ serve: new Error('offline') }).move.check({ asked: true }), 'failed');
  assert.equal(await setup({ serve: null }).move.check({ asked: true }), 'none');
  assert.equal(await setup({ serve: '{' }).move.check({ asked: true }), 'none');
});

test('a failed download is told only to someone who asked, and is tried again', async () => {
  const asked = setup();
  await asked.move.check({ asked: true });
  await settle();
  asked.state.updaters[0].finish(new Error('checksum'));
  await settle();
  assert.equal(asked.state.dialogs[0].message, 'Update download failed');
  assert.match(asked.state.dialogs[0].detail, /checksum/);
  assert.equal(await asked.move.check({ asked: true }), 'downloading');
  await settle();
  assert.equal(asked.state.updaters.length, 1, 'the same updater tries again');
  assert.equal(asked.state.updaters[0].downloads, 2);

  const silent = setup({ place: 0 });
  await silent.move.check({ asked: false });
  await settle();
  silent.state.updaters[0].finish(new Error('checksum'));
  await settle();
  assert.equal(silent.state.dialogs.length, 0);
});

test('after a failure the same file is left alone for a day, unless someone asks', async () => {
  const day = 24 * 60 * 60 * 1000;
  const { move, state } = setup({ place: 0 });
  const attempt = async (asked, error) => {
    const answer = await move.check({ asked });
    await settle();
    if (answer === 'downloading') state.updaters.at(-1).finish(error);
    await settle();
    return answer;
  };
  const broken = new Error('checksum');
  assert.equal(await attempt(false, broken), 'downloading');
  state.now += day - 1;
  assert.equal(await attempt(false, broken), 'none');
  assert.equal(await attempt(true, broken), 'downloading', 'asking tries at once');
  assert.equal(await attempt(false, broken), 'none', 'and the day starts again');
  state.serve = offer({ file: release('2.0.0', OTHER_SHA) });
  assert.equal(await attempt(false, broken), 'downloading', 'a corrected file is tried at once');
  state.now -= 1;
  assert.equal(await attempt(false, broken), 'downloading', 'a clock set back does not stop it for good');
  state.now += day;
  assert.equal(await attempt(false), 'downloading');
  assert.equal(state.dialogs.at(-1).message, 'Blanc 2 is ready for you');
  assert.equal(state.data.failed, null);
});

test('a download that cannot even be set up is a failed download', async () => {
  let broken = true;
  const { move, state } = setup({ makeUpdater: () => {
    if (broken) throw new Error('no folder');
    return { download: async () => {}, isReady: () => true, install: async () => {}, discard: async () => {} };
  } });
  assert.equal(await move.check({ asked: true }), 'downloading');
  await settle();
  assert.equal(state.dialogs[0].message, 'Update download failed');
  broken = false;
  assert.equal(await move.check({ asked: true }), 'downloading');
  await settle();
  assert.equal(state.dialogs[1].message, 'Blanc 2 is ready for you');
});

test('asking while a quiet download runs still tells you when it fails', async () => {
  const { move, state } = setup({ place: 0 });
  await move.check({ asked: false });
  await settle();
  assert.equal(await move.check({ asked: true }), 'downloading');
  state.updaters[0].finish(new Error('checksum'));
  await settle();
  assert.equal(state.dialogs.length, 1);
});

test('a newer Blanc 2 replaces one that is already here, or still coming', async () => {
  const { move, state } = await downloaded({ place: 0 });
  state.serve = offer({ version: '2.0.1', file: release('2.0.1') });
  assert.equal(await move.check({ asked: true }), 'downloading');
  await settle();
  assert.equal(state.discards, 1);
  assert.equal(state.updaters[1].offer.version, '2.0.1');

  state.serve = offer({ version: '2.0.2', file: release('2.0.2') });
  assert.equal(await move.check({ asked: true }), 'downloading');
  state.updaters[1].finish();
  await settle();
  assert.equal(state.dialogs.length, 1, 'nobody is offered a file that was replaced');
  assert.equal(state.installs, 0);
  assert.equal(state.updaters[2]?.offer.version, '2.0.2', 'the new one follows by itself');
  state.updaters[2].finish();
  await settle();
  assert.equal(state.dialogs.length, 2);
});

test('someone who asked is told when it is paused before the download ends', async () => {
  for (const [asked, said] of [[true, ['Blanc 2 isn’t available right now']], [false, []]]) {
    const { move, state } = setup({ place: 0 });
    await move.check({ asked });
    await settle();
    state.serve = offer({ share: 0 });
    await move.check({ asked: false });
    state.updaters[0].finish();
    await settle();
    assert.deepEqual(state.dialogs.map(({ message }) => message), said);
    assert.equal(state.installs, 0);
  }
});

test('the question always has the newest facts about what moves', async () => {
  const mac = { context: { hasPasskeys: true }, place: 0 };
  const later = { signIns: false, passkeys: false };
  const { move, state } = await downloaded(mac);
  assert.match(state.dialogs[0].detail, /and sign-ins move/);
  state.serve = offer(later);
  await move.check({ asked: true });
  assert.match(state.dialogs[1].detail, /open tabs and Spaces move/);
  assert.match(state.dialogs[1].detail, /Passkeys you saved/);

  // Changed while the question is open: a yes to the old words is not enough.
  const open = setup(mac);
  let answers = 0;
  open.state.answer = () => { answers += 1; open.state.serve = offer(later); return UPDATE; };
  await open.move.check({ asked: true });
  await settle();
  open.state.updaters[0].finish();
  await settle();
  assert.equal(answers, 2);
  assert.match(open.state.dialogs[1].detail, /open tabs and Spaces move/);
  assert.equal(open.state.installs, 1);
});

test('a corrected size is another file', async () => {
  const { move, state } = await downloaded({ place: 0 });
  state.serve = offer({ file: { ...release(), size: 10 } });
  assert.equal(await move.check({ asked: true }), 'downloading');
  await settle();
  assert.equal(state.updaters.length, 2);
});

test('Settings shows the button whenever asking would work', async () => {
  const offered = async (options, asked = false) => {
    const { move } = setup(options);
    assert.equal(move.isOffered(), false, 'not before the offer is read');
    await move.check({ asked });
    return move.isOffered();
  };
  assert.equal(await offered({ serve: offer({ share: 1 }), place: 99 }), true);
  assert.equal(await offered({ place: 0, data: { declinedAt: NOW } }), true);
  assert.equal(await offered({ serve: offer({ share: 0 }) }), false);
  assert.equal(await offered({ arch: 'x64' }), false);
  assert.equal(await offered({ serve: null }), false);
});

test('an Intel Mac is told apart from having no update', async () => {
  const { move, state } = setup({ arch: 'x64' });
  assert.equal(await move.check({ asked: true }), 'intel');
  assert.equal(state.updaters.length, 0);
});

test('the place is made once and kept', async () => {
  const { move, state } = setup({ place: null });
  await move.check({ asked: false });
  const { place } = state.data;
  assert.ok(Number.isInteger(place) && place >= 0 && place < 100);
  await move.check({ asked: false });
  assert.equal(state.data.place, place);
  const damaged = setup({ place: 'x' });
  await damaged.move.check({ asked: false });
  assert.ok(Number.isInteger(damaged.state.data.place));
});

test('the text names only what concerns this person', async () => {
  const detail = async (options) => (await downloaded(options)).state.dialogs[0].detail;
  const base = 'Your Favorites, open tabs, Spaces and sign-ins move with you. Blanc 1’s own data stays where it is.';
  const player = 'Netflix, Spotify and other protected video or music open in Blanc Player, a separate free app. Blanc 2 offers to install it.';
  assert.equal(await detail(), `${base}\n\n${player}`);
  assert.equal(await detail({ serve: offer({ signIns: false }) }), `Your Favorites, open tabs and Spaces move with you. Blanc 1’s own data stays where it is.\n\n${player}`);
  assert.equal(await detail({ context: { usesUblock: true } }), `${base}\n\n${player}\n\nBlanc 2 blocks ads with Blanc’s own blocker. uBlock Origin and its settings don’t move.`);
  const passkeys = 'Passkeys you saved in Blanc with Touch ID don’t move to Blanc 2.';
  assert.equal(await detail({ context: { hasPasskeys: true }, serve: offer({ passkeys: false }) }), `${base}\n\n${player}\n\n${passkeys}`);
  assert.equal(await detail({ context: { hasPasskeys: true } }), `${base}\n\n${player}`);
  assert.equal(await detail({ serve: offer({ passkeys: false }) }), `${base}\n\n${player}`);
});

test('Linux is shown how to install it, once a week unless asked', async () => {
  const shown = [];
  const at = 'https://github.com/bnfy/blanc/releases/download/v2.0.0/';
  const packages = { deb: `${at}blanc_161.0.8219.990-1_amd64.deb`, rpm: `${at}blanc-161.0.8219.990-1.x86_64.rpm` };
  const { move, state } = setup({
    platform: 'linux', arch: 'x64', place: 0, context: { usesUblock: true, hasPasskeys: false },
    serve: JSON.stringify({ schema: 1, version: '2.0.0', share: 10, signIns: false, passkeys: true, packages }),
    instruct: async (words) => { shown.push(words); },
  });
  assert.equal(await move.check({ asked: false }), 'instructions');
  assert.deepEqual(shown[0].offer.packages, packages);
  assert.equal(shown[0].asked, false);
  assert.equal(shown[0].intro, 'Your Favorites, open tabs and Spaces move with you. Blanc 1’s own data stays where it is.');
  assert.deepEqual(shown[0].notes, [
    'Blanc 2 doesn’t play protected video or music, such as Netflix and Spotify.',
    'Blanc 2 blocks ads with Blanc’s own blocker. uBlock Origin and its settings don’t move.',
  ]);
  assert.equal(await move.check({ asked: false }), 'none');
  assert.equal(await move.check({ asked: true }), 'instructions');
  assert.equal(shown[1].asked, true);
  assert.equal(move.isOffered(), true);
  state.now += ASK_AGAIN_MS;
  assert.equal(await move.check({ asked: false }), 'instructions');
  assert.equal(state.updaters.length, 0);
});

test('a move that keeps failing does not ask again every half hour', async () => {
  const all = setup({ place: 0, answer: UPDATE });
  all.state.installError = new Error('read-only disk');
  await all.move.check({ asked: false });
  await settle();
  all.state.updaters[0].finish();
  await settle();
  const said = all.state.dialogs.length;
  assert.equal(await all.move.check({ asked: false }), 'none');
  assert.equal(all.state.dialogs.length, said);
});
