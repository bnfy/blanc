// Screen coordinates as reported by Android UI Automator, in device pixels.
import assert from 'node:assert/strict';
import test from 'node:test';
import {problemsFor} from '../tests/android/start-island-top.mjs';

const bottom = {
  height: 1920,
  state: {island: 'bottom', wallpaper: 'kickturn', clockBottom: 1098},
  pill: {top: 1680, bottom: 1810},
  date: {top: 1128, bottom: 1176},
  customize: {top: 1480, bottom: 1610},
};

test('Kickturn keeps the date just below the clock on either Island layout', () => {
  const top = {...bottom, state: {...bottom.state, island: 'top'},
    pill: {top: 100, bottom: 225}, customize: {top: 1680, bottom: 1810}};
  for (const layout of [top, bottom]) {
    const check = overrides => problemsFor(layout.state.island, {...layout, ...overrides});
    assert.deepEqual(check({}), []);
    for (const clockBottom of [undefined, null, 0, 980, 1140]) {
      assert.match(check({state: {...layout.state, clockBottom}}).join(), /below the clock/);
    }
    assert.match(check({date: null}).join(), /no date/);
    assert.match(check({date: {top: 200, bottom: 248}}).join(), /below the clock/);
    assert.match(check({customize: {top: 1170, bottom: 1220}}).join(), /footer/);
  }
});

test('Sunrise still keeps the date at the top and cannot satisfy the fresh install check', () => {
  const sunrise = {...bottom, state: {...bottom.state, wallpaper: 'sunrise'}, date: {top: 180, bottom: 228}};
  assert.deepEqual(problemsFor('bottom', sunrise, 'sunrise'), []);
  assert.match(problemsFor('bottom', sunrise).join(), /expected kickturn/);
  assert.match(problemsFor('bottom', {...sunrise, date: bottom.date}, 'sunrise').join(), /at the top/);
  const top = {...sunrise, state: {...sunrise.state, island: 'top'},
    pill: {top: 100, bottom: 225}, customize: {top: 1680, bottom: 1810}};
  assert.match(problemsFor('top', top, 'sunrise').join(), /under the Island/);
  assert.match(problemsFor('bottom', bottom, 'sunrise').join(), /expected sunrise/);
});
