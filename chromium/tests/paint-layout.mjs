// Render the fork's actual offline assets, with the language script normally
// provided by the WebUI host. Run with node chromium/tests/paint-layout.mjs.
// Set CANVAS_SCREENSHOTS to a directory for visual review.
import { strict as assert } from 'node:assert';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../blanc/island/', import.meta.url));
const out = process.env.CANVAS_SCREENSHOTS;
if (out) await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CANVAS_BROWSER });
const failures = [];
const sizes = [[640, 480], [640, 800], [860, 700], [861, 600], [1024, 768], [1100, 620], [1280, 800], [1440, 900]];
const origin = 'http://localhost';
async function exercise(locale) {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 }, hasTouch: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(4000);
  page.on('pageerror', err => failures.push(err.stack));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    assert.equal(url.origin, origin);
    if (url.pathname === '/ui-language.js') {
      return route.fulfill({ contentType: 'text/javascript', body: 'window.__blancUiLanguage=' + JSON.stringify(locale) });
    }
    return route.fulfill({ path: path.join(root, url.pathname) });
  });
  const privateTab = locale !== 'en';
  await page.goto(origin + '/pages/paint.html' + (privateTab ? '?private=1' : ''));
  await page.evaluate(() => document.fonts.ready);
  const item = id => page.locator('#pt' + id);
  const click = id => item(id).click();
  const key = name => page.keyboard.press(name);
  const tick = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  async function studio(name) {
    if (await item('Switch').isVisible()) await click('Switch');
    await click('Studio' + name);
    await tick();
    assert.equal(await item('App').getAttribute('data-studio'), name.toLowerCase());
  }
  async function check(label, selectors) {
    await tick();
    const bad = await page.evaluate(selectors => {
      const errors = [];
      for (const node of document.querySelectorAll(selectors)) {
        const r = node.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 ||
            !node.contains(hit) || node.scrollWidth > node.clientWidth + 2) {
          errors.push(node.id || node.className);
        }
      }
      return errors;
    }, selectors);
    if (bad.length) failures.push([locale, page.viewportSize(), label, bad]);
  }
  async function shot(name) {
    if (!out || (locale !== 'en' && locale !== 'de')) return;
    await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(out, [locale, name, Object.values(page.viewportSize()).join('x')].join('-') + '.png') });
  }
  assert.equal(await item('BackLink').getAttribute('href'), 'blanc://newtab/' + (privateTab ? '?private=1' : ''));
  // The visible controls are reused on both sides of a breakpoint.
  await item('ToolShape').tap();
  await click('OptionsBtn');
  await shot('Shapes');
  await page.locator('[data-shape-kind="ellipse"]').click();
  await key('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'ptOptionsBtn');
  await click('ToolBrush');
  await click('ColorBtn');
  await page.locator('#ptSwatches button').nth(6).click();
  await key('Escape');
  await click('More');
  await click('Zen');
  assert.ok(await item('PaintModePill').isHidden());
  await click('ZenExit');
  for (const [button, panel] of [['ColorBtn', 'PaletteTray'], ['ToolStamp', 'StampPopover'],
    ['ColoringBtn', 'ColoringPopover'], ['Clear', 'WipesPopover'], ['GalleryBtn', 'GalleryModal']]) {
    await click(button);
    await check(panel, '#pt' + panel);
    if (button === 'ColorBtn') {
      await check('palette', '#ptPaletteTray .pt-swatch, #ptQuickPatterns button');
      await click('PatternAllBtn');
      await check('patterns', '#ptPatternsPopover');
      await page.locator('#ptAllPatternsGrid button').last().click();
      await click('OptionsBtn');
      await click('FlipRails');
    } else if (button === 'ToolStamp') {
      await click('TabMaker');
      await check('maker', '#ptStampPopover, #ptMakerCanvas');
    }
    await shot(panel);
    await key('Escape');
  }
  await click('ToolBrush');
  await click('ColorBtn');
  await shot('Palette');
  await click('PatternAllBtn');
  await check('flipped patterns', '#ptPatternsPopover');
  await key('Escape');
  await click('OptionsBtn');
  await click('FlipRails');
  await key('Escape');
  await item('Size').press('ArrowRight');
  const brushSize = await item('Size').inputValue();
  await click('ModePixel');
  await check('pixel', '#ptCanvasFrame');
  await click('ModeSmooth');
  await click('ToolText');
  await item('Stage').click();
  await check('text', '#ptTextBox, #ptTextPlace');
  await click('TextCancel');
  await click('ToolBrush');
  const frame = await item('CanvasFrame').boundingBox();
  const x = frame.x + frame.width / 2, y = frame.y + frame.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 50, y + 40, { steps: 8 });
  await page.mouse.up();
  assert.ok(await item('Undo').isEnabled());
  const picture = () => item('DocCanvas').evaluate(el => el.toDataURL());
  const drawing = await picture();
  await item('Stage').evaluate(el => el.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -100, clientX: 300, clientY: 200 })));
  const zoom = await item('ZoomFit').textContent();
  await page.setViewportSize({ width: 1280, height: 800 });
  await tick();
  assert.equal(await item('ZoomFit').textContent(), zoom);
  await click('ZoomFit');
  await page.setViewportSize({ width: 640, height: 480 });
  await tick();
  await check('fit', '#ptCanvasFrame');
  assert.equal(await item('Size').inputValue(), brushSize);

  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await tick();
    for (const name of ['Paint', 'Flipbook', 'Music', 'Swat']) {
      await studio(name);
      await check(name, '.pt-head button, .pt-head a, .pt-private-chip');
      if (name === 'Paint') {
        await check(name, '.pt-rail-group button, #ptPaintModePill button, #ptCanvasFrame, .pt-quick button, #ptQuickSize input');
        assert.equal(await picture(), drawing);
      } else if (name === 'Flipbook') {
        await page.locator('[data-anim-frames="12"]').click();
        await check(name, '.pt-anim-bar button, .pt-anim-editor-canvas, .pt-anim-playback button, .pt-anim-mini-tools button');
        await page.locator('.pt-frame-thumb.selected').focus();
        await key('End');
        await check('frame 12', '.pt-frame-thumb.selected');
        assert.equal(await page.locator('.pt-frame-thumb.selected').textContent(), '12');
        await click('AnimViewTheater');
        await check('theater', '.pt-anim-bar button, #ptAnimTheaterCanvas');
        await click('AnimViewEditor');
      } else if (name === 'Music') {
        await page.locator('.pt-voice-btn.selected').focus();
        await key('End');
        await check(name, '.pt-voice-btn.selected, #ptMusicCanvas, .pt-music-transport button, #ptMusicBpm');
        assert.equal(await item('VoiceName').textContent(), await page.locator('.pt-voice-btn').last().getAttribute('aria-label'));
        await key('Home');
        await click('SongsBtn');
        await check('songs', '#ptSongsPopover');
        await key('Escape');
      } else {
        await check(name, '.pt-toy-letter, #ptSwatStartBtn, .pt-swat-hud');
        await page.locator('.pt-toy-letter').first().press('Enter');
        assert.ok(await page.locator('.pt-toy-letter').first().getAttribute('data-toy-anim'));
      }
      if (width === 640 || width === 1280) await shot(name);
    }
  }
  if (!privateTab) {
    await page.setViewportSize({ width: 640, height: 480 });
    await tick();
    await studio('Paint');
    await item('ToolShape').hover();
    await item('Tip').waitFor({ state: 'visible' });
    assert.match(await item('Tip').textContent(), /Shapes.*U/);
    await click('Switch');
    await shot('Studios');
    await key('Escape');
    // The workspace follows the active palette. Pigments and paper belong
    // to the document, including while changing themes with a drawing open.
    for (const theme of ['light', 'dark']) {
      for (const visualTheme of ['golden', 'monochrome', 'midnight', 'sage', 'terracotta', 'obsidian', 'muted-blues', 'champagne']) {
        const {actual, expected} = await page.evaluate(({theme, visualTheme}) => {
          Object.assign(document.documentElement.dataset, {theme, visualTheme});
          const probe = document.createElement('span');
          document.body.append(probe);
          const expected = ['--canvas', '--surface', '--ink'].map(token => {
            probe.style.backgroundColor = 'var(' + token + ')';
            return getComputedStyle(probe).backgroundColor;
          });
          probe.remove();
          const actual = ['body', '.pt-tool-rail', '.pt-rail-btn.selected'].map(selector =>
            getComputedStyle(document.querySelector(selector)).backgroundColor);
          return {actual, expected};
        }, {theme, visualTheme});
        assert.deepEqual(actual, expected, theme + ' ' + visualTheme);
        assert.equal(await picture(), drawing);
      }
    }
    // Preview changes must not paint on the page or enter the undo stack.
    await page.setViewportSize({ width: 1230, height: 754 });
    await tick();
    const sample = () => item('StrokeSample').evaluate(el => el.toDataURL());
    let previous = await sample();
    for (const change of [
      () => click('PatternSolid'),
      () => page.locator('#ptSwatches button').nth(3).click(),
      () => item('Size').press('ArrowRight'),
      () => item('Opacity').press('ArrowLeft'),
    ]) {
      await change();
      const next = await sample();
      assert.ok(next !== previous, 'stroke sample changed');
      previous = next;
    }
    await click('ToolStamp');
    // Previews must have enough pixels for Retina even on a 1x test runner.
    const sharp = el => el.width >= el.clientWidth * 2 && el.height >= el.clientHeight * 2;
    const tiles = page.locator('#ptStampGrid canvas');
    await tiles.first().waitFor();
    for (const tile of await tiles.all()) assert.ok(await tile.evaluate(sharp));
    await click('TabMaker');
    assert.ok(await item('MakerPreview').evaluate(sharp));
    await key('Escape');
    assert.ok(await item('StrokeSample').evaluate(sharp));
    assert.ok(await item('Size').isHidden());
    assert.ok(await item('PatternAllBtn').isHidden());
    await check('stamp controls', '#ptStampSize, #ptStampRot, #ptOpacity, #ptStrokeSample, #ptSound');
    const stamp = await sample();
    assert.ok(stamp !== previous);
    await item('StampRot').press('ArrowRight');
    assert.ok(await sample() !== stamp);
    await click('ToolBrush');
    assert.ok(await sample() === previous);
    assert.ok(await item('Size').isVisible());
    assert.ok(await picture() === drawing);
    await click('Undo');
    assert.ok(await picture() !== drawing);
    await click('Redo');
    assert.ok(await picture() === drawing);
    await click('GalleryBtn');
    await click('SaveToGallery');
    await page.locator('.pt-gallery-thumb').waitFor();
    const save = async id => {
      const [download] = await Promise.all([page.waitForEvent('download'), click(id)]);
      return readFile(await download.path());
    };
    const project = await save('ExportProject');
    assert.ok(JSON.parse(project).image === drawing);
    await key('Escape');
    await click('Undo');
    await click('GalleryBtn');
    await page.locator('.pt-gallery-thumb').click();
    await item('GalleryModal').waitFor({state: 'hidden'});
    assert.ok(await picture() === drawing, 'restore from gallery');
    await click('Undo');
    await click('GalleryBtn');
    await item('ImportProject').setInputFiles({name: 'test.blanccanvas.json', mimeType: 'application/json', buffer: project});
    await item('GalleryModal').waitFor({state: 'hidden'});
    assert.ok(await picture() === drawing, 'restore from file');
    const png = await save('Export');
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 800]);
    await studio('Music');
    await shot('DarkMusic');
    await item('MusicCanvas').tap({ position: { x: 145, y: 80 } });
    assert.ok(await item('MusicUndo').isEnabled());
    await click('MusicUndo');
    await studio('Swat');
    assert.match(await item('SwatLives').getAttribute('aria-label'), /4\/4$/);
    await click('SwatStartBtn');
    await studio('Paint');
    await studio('Swat');
    assert.equal(await item('SwatTitleOverlay').isVisible(), false);
    await click('SwatTitleBtn');
  }
  await page.close();
  console.log(locale, 'checked', sizes.length, 'sizes');
}

try {
  for (const language of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) await exercise(language);
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
