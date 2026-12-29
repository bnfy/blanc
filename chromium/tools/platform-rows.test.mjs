import test from 'node:test';
import assert from 'node:assert/strict';
import { platformRows } from './platform-rows.mjs';

const row = (id, macStage, macBasis = 'cases') => ({ id, platformProgress: {
  macos: { stage: macStage, basis: macBasis }, windows: { stage: 'not-started', basis: 'no fork build' },
  linux: { stage: 'not-started', basis: 'no fork build' }, android: { stage: 'implemented', basis: 'emulator' } } });
const scenario = (id, rows, results) => ({ id, featureRows: rows, cases: results.map((result, i) => ({ id: `${id}:${i}`, result })) });
const baseline = (candidate, scenarios) => ({ candidate, platform: candidate.split('-')[0], scenarios });
const label = 'night 20261201-0400 (run 1)';

test('a row whose applicable cases all pass is Integrated, with its counts', () => {
  const tracker = { rows: [row('F1', 'integrated')] };
  platformRows(tracker, 'windows', { x64: baseline('windows-x64-aaa', [scenario('a.feature:1', ['F1'], ['pass', 'pass', 'excluded'])]) }, label);
  const p = tracker.rows[0].platformProgress.windows;
  assert.equal(p.stage, 'integrated');
  assert.equal(p.candidate, 'windows-x64-aaa');
  assert.match(p.basis, /^2 of 2 applicable cases pass in night 20261201-0400 \(run 1\) on windows-x64-aaa; 1 excluded/);
  assert.match(p.basis, /manual accessibility\/visual checklist pending for Verified$/);
});

test('a failing case leaves the row Implemented and names the case', () => {
  const tracker = { rows: [row('F1', 'integrated')] };
  platformRows(tracker, 'windows', { x64: baseline('windows-x64-aaa', [scenario('a.feature:1', ['F1'], ['pass', 'fail'])]) }, label);
  const p = tracker.rows[0].platformProgress.windows;
  assert.equal(p.stage, 'implemented');
  assert.match(p.basis, /1 of 2 applicable cases pass .*; not passing: a\.feature:1:1 fail/);
});

test('Linux needs every case to pass on both architectures', () => {
  const tracker = { rows: [row('F1', 'integrated'), row('F2', 'integrated')] };
  platformRows(tracker, 'linux', {
    x64: baseline('linux-x64-aaa', [scenario('a.feature:1', ['F1'], ['pass']), scenario('b.feature:1', ['F2'], ['pass'])]),
    arm64: baseline('linux-arm64-bbb', [scenario('a.feature:1', ['F1'], ['pass']), scenario('b.feature:1', ['F2'], ['fail'])]),
  }, label);
  assert.equal(tracker.rows[0].platformProgress.linux.stage, 'integrated');
  assert.match(tracker.rows[0].platformProgress.linux.basis, /x64 linux-x64-aaa and arm64 linux-arm64-bbb/);
  assert.equal(tracker.rows[1].platformProgress.linux.stage, 'implemented');
  assert.match(tracker.rows[1].platformProgress.linux.basis, /b\.feature:1:0 fail on arm64/);
});

test('a row is never staged above its macOS stage', () => {
  const tracker = { rows: [row('R2', 'implemented', 'Production Sync with a real iPhone is a waived beta gate')] };
  platformRows(tracker, 'windows', { x64: baseline('windows-x64-aaa', [scenario('sync.feature:1', ['R2'], ['pass'])]) }, label);
  const p = tracker.rows[0].platformProgress.windows;
  assert.equal(p.stage, 'implemented');
  assert.match(p.basis, /held at implemented, as on macOS/);
});

test('rows decided for every platform copy the macOS stage', () => {
  const tracker = { rows: [row('F38', 'not-started', 'owner: Web Store extensions instead'), row('X1', 'research', 'uBO research')] };
  platformRows(tracker, 'windows', { x64: baseline('windows-x64-aaa', []) }, label);
  assert.deepEqual(tracker.rows.map(r => r.platformProgress.windows.stage), ['not-started', 'research']);
  assert.match(tracker.rows[0].platformProgress.windows.basis, /^As on macOS: owner: Web Store extensions instead$/);
});

test('a row with no applicable case is not started, and says why', () => {
  const tracker = { rows: [row('N16', 'integrated', 'native-trust-receipt.mjs passes')] };
  platformRows(tracker, 'windows', { x64: baseline('windows-x64-aaa', [scenario('a.feature:1', ['N16'], ['excluded'])]) }, label);
  const p = tracker.rows[0].platformProgress.windows;
  assert.equal(p.stage, 'not-started');
  assert.match(p.basis, /^No applicable shipping case covers this row on Windows in night/);
  assert.equal(p.candidate, undefined);
});

test('other platforms and the macOS stage are untouched', () => {
  const tracker = { rows: [row('F1', 'integrated')] };
  const before = JSON.stringify(tracker.rows[0].platformProgress.macos) + JSON.stringify(tracker.rows[0].platformProgress.android);
  platformRows(tracker, 'windows', { x64: baseline('windows-x64-aaa', [scenario('a.feature:1', ['F1'], ['pass'])]) }, label);
  assert.equal(JSON.stringify(tracker.rows[0].platformProgress.macos) + JSON.stringify(tracker.rows[0].platformProgress.android), before);
  assert.equal(tracker.rows[0].platformProgress.linux.stage, 'not-started');
});

test('evidence can cite cases the inventory files under another row', () => {
  const tracker = { rows: [row('F35', 'integrated'), row('R1', 'integrated')] };
  platformRows(tracker, 'windows', { x64: baseline('windows-x64-aaa', [scenario('spec/acceptance/F35.feature:19', ['F35'], ['pass'])]) }, label,
    { R1: { scenarios: ['spec/acceptance/F35.feature:19'], why: 'Launch Sunrise is F35-19' } });
  const p = tracker.rows[1].platformProgress.windows;
  assert.equal(p.stage, 'integrated');
  assert.match(p.basis, /^Launch Sunrise is F35-19: 1 of 1 applicable cases pass/);
});

test('evidence can cite a whole feature file', () => {
  const tracker = { rows: [row('S', 'integrated'), row('R2', 'implemented', 'waived real iPhone')] };
  platformRows(tracker, 'windows', { x64: baseline('windows-x64-aaa', [
    scenario('spec/acceptance/sync.feature:4', ['S'], ['pass']), scenario('spec/acceptance/sync.feature:9', ['S'], ['pass', 'pass'])]) }, label,
    { R2: { scenarios: ['spec/acceptance/sync.feature'], why: 'Desktop Sync' } });
  const p = tracker.rows[1].platformProgress.windows;
  assert.equal(p.stage, 'implemented');
  assert.match(p.basis, /^Desktop Sync: 3 of 3 applicable cases pass .*held at implemented, as on macOS/);
});

test('evidence from outside the suite sets the stage, capped at macOS', () => {
  const tracker = { rows: [row('F22', 'implemented'), row('N10', 'integrated')] };
  platformRows(tracker, 'windows', { x64: baseline('windows-x64-aaa', []) }, label, {
    F22: { stage: 'integrated', basis: 'Every Windows beta release proves the update' },
    N10: { stage: 'implemented', basis: 'Default apps checked in the VM' } });
  assert.deepEqual(tracker.rows.map(r => r.platformProgress.windows.stage), ['implemented', 'implemented']);
  assert.match(tracker.rows[0].platformProgress.windows.basis, /^Every Windows beta release proves the update; held at implemented, as on macOS/);
});

test('evidence naming a missing scenario or an unknown row is refused', () => {
  const t = () => ({ rows: [row('R1', 'integrated')] });
  const b = { x64: baseline('windows-x64-aaa', []) };
  assert.throws(() => platformRows(t(), 'windows', b, label, { R1: { scenarios: ['spec/acceptance/x.feature:1'], why: 'x' } }), /no case in the baseline/);
  assert.throws(() => platformRows(t(), 'windows', b, label, { R9: { stage: 'implemented', basis: 'x' } }), /unknown row R9/);
  assert.throws(() => platformRows(t(), 'windows', b, label, { R1: { stage: 'integrated' } }), /needs a basis/);
});

test('a baseline for the wrong platform or an unknown row is refused', () => {
  assert.throws(() => platformRows({ rows: [row('F1', 'integrated')] }, 'windows', { x64: baseline('linux-x64-aaa', []) }, label), /platform/);
  assert.throws(() => platformRows({ rows: [row('F1', 'integrated')] }, 'windows',
    { x64: baseline('windows-x64-aaa', [scenario('a.feature:1', ['F99'], ['pass'])]) }, label), /unknown row F99/);
});
