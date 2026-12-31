// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// The window's state as split-view.mjs reads it from `dumpsys window windows`.
import assert from 'node:assert/strict';
import test from 'node:test';
import {windowDrawState} from '../tests/android/split-view.mjs';

const window = (n, title, state, type = 'BASE_APPLICATION') => `  Window #${n} Window{94ecdc8 u0 ${title}}:
    mAttrs={(0,0)(fillxfill) layoutInDisplayCutoutMode=always ty=${type} fmt=TRANSLUCENT}
    WindowStateAnimator{455ffa3 ${title}}:
      Surface: shown=true      mDrawState=${state}       mLastHidden=false
`;
const launcher = window(10, 'com.google.android.apps.nexuslauncher/.NexusLauncherActivity', 'HAS_DRAWN');
const browser = 'me.bnfy.blanc.dev/org.chromium.chrome.browser.ChromeTabbedActivity';

test("a browser window that never drew isn't mistaken for one behind it that did", () => {
  const dump = 'WINDOW MANAGER WINDOWS\n' + window(9, browser, 'DRAW_PENDING') + launcher;
  assert.equal(windowDrawState(dump, 'me.bnfy.blanc.dev'), 'DRAW_PENDING');
  assert.equal(windowDrawState(dump.replace('DRAW_PENDING', 'HAS_DRAWN'), 'me.bnfy.blanc.dev'), 'HAS_DRAWN');
});

test('a menu over the page is not the browser window, and no window is not a drawn one', () => {
  assert.equal(windowDrawState(window(8, browser, 'HAS_DRAWN', 'APPLICATION_PANEL') + window(9, browser, 'DRAW_PENDING'), 'me.bnfy.blanc.dev'), 'DRAW_PENDING');
  assert.equal(windowDrawState(launcher, 'me.bnfy.blanc.dev'), null);
});
