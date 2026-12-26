// The Electron step names stay fixed. Check the fork's Allo roles while
// retaining the layout and art checks from onboarding at 673ff2eb0 and
// newtab-layouts at 680743cdf (#1491).
import assert from 'node:assert/strict';

const MAHJONG_TILE_COUNTS = Object.freeze({
  turtle: 144, arch: 96, peaks: 72, pyramid: 108, fortress: 96, butterfly: 94, bridge: 100, cross: 86,
});

export const TYPOGRAPHY_STEPS = new Map([
  ['every onboarding title fits in Instrument Sans in light and dark themes', async function () {
    const originalBounds = await this.call('windowContentBounds');
    const sizes = [
      { width: 1280, height: 800, label: 'default' },
      { width: 640, height: 480, label: 'minimum' },
    ];
    assert.ok(originalBounds, 'window content bounds should be available');

    try {
      for (const size of sizes) {
        await this.call('setWindowContentSize', size.width, size.height);
        await this.waitFor(
          () => this.call('windowContentBounds'),
          (bounds) => bounds?.width === size.width && bounds?.height === size.height,
          `${size.label} onboarding content bounds`,
        );
        const audit = await this.call('auditOnboardingInvitationTypography');
        for (const theme of ['light', 'dark']) {
          const result = audit?.[theme];
          assert.equal(result?.theme, theme);
          assert.equal(result.fontLoaded, true);
          assert.equal(result.dialogOverflow, false);
          assert.equal(result.pageOverflow, false);
          assert.equal(result.steps.length, 6);
          for (const step of result.steps) {
            const context = `${theme} onboarding step ${step.step} at ${size.width}x${size.height}`;
            assert.match(step.font, /^"?Allo"?,/, context);
            // Import and privacy have fixed titles. The other four scale
            // up for the full-size desktop tour.
            const heading = [1, 4].includes(step.step) ? 32 : size.width === 640 ? 30 : 46;
            assert.equal(step.size, heading + 'px', context);
            assert.equal(step.weight, '900', context);
            assert.equal(step.lineHeight, heading * 1.02 + 'px', context);
            assert.equal(step.tracking, 'normal', context);
            assert.equal(step.opticalSizing, 'auto', context);
            assert.equal(step.insideContent, true, context);
            assert.equal(step.horizontalOverflow, false, context);
            assert.equal(step.focusOutline, true, context);
          }
        }
      }
    } finally {
      await this.call('setWindowContentSize', originalBounds.width, originalBounds.height);
      await this.waitFor(
        () => this.call('windowContentBounds'),
        (bounds) => bounds?.width === originalBounds.width && bounds?.height === originalBounds.height,
        'restored onboarding content bounds',
      );
    }
  }],
  ['the standalone mahjong game is ready', async function () {
    await this.waitFor(
      () => this.call('readMahjongDom'),
      (dom) =>
        dom?.url?.startsWith('blanc://mahjong/') &&
        dom.tileCount === MAHJONG_TILE_COUNTS[dom.layout] &&
        dom.freeTileCount >= 2 &&
        dom.tileHeight >= 46 &&
        dom.boardFrameHeight >= 400,
      'the standalone Mahjong tab to render its active Daily layout at playable size'
    );
    const game = await this.call('readMahjongDom');
    assert.equal(game.alloLoaded, true);
    assert.deepEqual(game.retiredText, [], 'no Mahjong text uses a retired family');
    for (const sample of game.fontSamples) {
      assert.match(sample.family, /^"?Allo"?/, `${sample.selector} resolved to ${sample.family}`);
    }
    // Since #931 every tile face is the shipped art, not a font glyph.
    const { tileFaces } = game;
    assert.ok(tileFaces.count >= game.tileCount, `every tile has a face (${tileFaces.count} of ${game.tileCount})`);
    assert.equal(tileFaces.withArt, tileFaces.count, 'every tile face draws its art');
    assert.equal(tileFaces.glyphs, 0, 'no tile face falls back to a text glyph');
    for (const href of tileFaces.hrefs) {
      assert.match(href, /^mahjong-[\w-]+\.png$/, `tile art comes from Mahjong's own files: ${href}`);
    }
    assert.ok(game.boardCenterDeltaX <= 1, `board x center drifted ${game.boardCenterDeltaX}px`);
    assert.ok(game.dockLeft >= game.boardFrameLeft - 1, 'control rail should begin inside the board frame');
    assert.ok(game.dockRight <= game.boardFrameRight + 1, 'control rail should end inside the board frame');
    assert.ok(game.dockTop >= game.boardFrameTop - 1, 'control rail should begin inside the board frame');
    assert.ok(game.dockBottom <= game.boardFrameBottom + 1, 'control rail should end inside the board frame');
    assert.ok(
      Math.abs(game.dockButtonWidth - game.dockButtonHeight) <= 0.5,
      `dock control must be circular (${game.dockButtonWidth}px × ${game.dockButtonHeight}px)`
    );
    assert.ok(game.dockButtonWidth >= 55.5, `dock control is too small (${game.dockButtonWidth}px)`);
    assert.equal(game.dockButtonCount, 6, 'the dock exposes boards, records, undo, hint, shuffle, and sound');
    assert.ok(game.dockButtonGap >= 13.5, `dock controls are too close (${game.dockButtonGap}px)`);
    const completion = await this.call('readMahjongCompletionGeometry');
    assert.ok(completion, 'completion geometry should be measurable');
    assert.ok(
      completion.centerDeltaX <= 1,
      `completion x center drifted ${completion.centerDeltaX}px: ${JSON.stringify(completion)}`
    );
    assert.ok(
      completion.centerDeltaY <= 1,
      `completion y center drifted ${completion.centerDeltaY}px: ${JSON.stringify(completion)}`
    );
    assert.ok(completion.card.left >= completion.viewport.left - 1);
    assert.ok(completion.card.top >= completion.viewport.top - 1);
    assert.ok(completion.card.right <= completion.viewport.right + 1);
    assert.ok(completion.card.bottom <= completion.viewport.bottom + 1);
    assert.ok(
      completion.scrollHeight <= completion.clientHeight + 1,
      `completion card unexpectedly scrolls (${completion.scrollHeight}px > ${completion.clientHeight}px)`
    );
  }],
]);
