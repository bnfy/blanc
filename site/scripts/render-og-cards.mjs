#!/usr/bin/env node
/*
 * Renders the Open Graph card manifest from the built site and public captures.
 *
 * They were hand-authored PNGs and had drifted badly: og-image.png still showed
 * a `blocked 18` text chip from two Island designs ago, feature-island.png and
 * feature-ad-blocking.png were byte-identical to each other AND 2784x1824 while
 * BaseLayout told every crawler they were 1200x630, and the private-tabs and
 * tab-groups cards were a small pill stranded on an otherwise empty field.
 *
 *   launch   The Blanc 2 lockup, skateboarder and Island.
 *   guide    A Blanc 2 guide’s own hero illustration and headline.
 *   horizon  Legacy Blanc family artwork over the Start Page.
 *   window   Copy on the left, a native capture on the right.
 *   figure   An open panel beside the copy, or a resting pill standing on the
 *            horizon below it.
 *
 *   node scripts/render-og-cards.mjs                       (after `npm run build`)
 *   node scripts/render-og-cards.mjs --only=og-image.png   (one card)
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { alloFontFaces } from './allo-card-fonts.mjs';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_ROOT = path.join(SITE_ROOT, 'dist');
const PUBLIC_ROOT = path.join(SITE_ROOT, 'public');

const WIDTH = 1200;
const HEIGHT = 630;
const CARDS = [
  {
    out: 'blanc-family.png',
    layout: 'horizon',
    capture: 'start-widgets-v1.51.0.webp',
    sub: 'Blanc Browser and Blancmail',
  },
  {
    out: 'og-image.png',
    layout: 'launch',
  },
  {
    out: 'feature-start-page.png',
    capture: 'billboard-v1.35.0.png',
    kicker: 'start page',
    headline: 'Four ways to begin. Mahjong when you want a break.',
  },
  {
    out: 'feature-glance.png',
    layout: 'guide', slug: 'glance', art: '.glance-art', size: 124, top: 171, width: 620, artTop: 78,
  },
  {
    out: 'feature-workspaces.png',
    capture: 'workspaces-v1.36.0.png',
    kicker: 'blanc spaces',
    headline: 'Work, home and side projects, each in its own space.',
  },
  {
    out: 'feature-profiles.png',
    capture: 'profiles-v1.36.0.png',
    kicker: 'profiles & windows',
    headline: 'Separate browsing identities. Keep every window independent.',
  },
  {
    // /bangs has no Island figure of its own since its redesign, so the card
    // shows the panel with a bang typed, captured from public v1.36.0.
    out: 'feature-bangs.png',
    capture: 'bangs-v1.36.0.png',
    kicker: 'bangs',
    headline: 'Search the site. Skip the engine.',
  },
  {
    out: 'feature-reopen-closed-tabs.png',
    layout: 'guide', slug: 'reopen-closed-tabs', art: '.reopen-art', size: 88, top: 146, width: 565, artTop: 79,
  },
  {
    out: 'feature-island.png',
    page: '/features/island.html',
    figure: '.island-figure',
    kicker: 'the island',
    headline: 'One small island. The whole browser.',
    shape: 'pill',
    identity: { domain: 'blanc.day', favicon: '/favicon.svg' },
  },
  {
    out: 'feature-ad-blocking.png',
    page: '/features/ad-blocking.html',
    figure: '.island-figure--site-controls',
    kicker: 'ad blocking',
    headline: 'Ad blocking built in. uBlock Origin if you prefer it.',
  },
  {
    out: 'feature-command-palette.png',
    page: '/features/command-palette.html',
    figure: '.island-figure--panel',
    kicker: 'command palette',
    headline: 'One shortcut to move through your whole session.',
  },
  {
    out: 'feature-private-tabs.png',
    page: '/features/private-tabs.html',
    figure: '.island-figure',
    kicker: 'private tabs',
    headline: 'Private browsing tabs that stay out of the record.',
    shape: 'pill',
  },
  {
    out: 'feature-vertical-tabs.png',
    layout: 'guide', slug: 'vertical-tabs', art: '.vertical-art', size: 102, top: 144, width: 570, artTop: 75,
  },
  {
    out: 'feature-tab-groups.png',
    layout: 'guide', slug: 'tab-groups', art: '.groups-art', size: 116, top: 135, width: 570, artTop: 66,
  },
  {
    out: 'feature-quiet-tabs.png',
    page: '/features/quiet-tabs.html',
    figure: '.island-figure--panel',
    kicker: 'quiet tabs',
    headline: 'Tabs you are not using give their memory back.',
    theme: 'dark',
  },
  {
    out: 'feature-security.png',
    page: '/features/security.html',
    figure: '.island-figure',
    kicker: 'security',
    headline: 'Private by architecture.',
    shape: 'pill',
    theme: 'dark',
  },
  {
    out: 'feature-sync.png',
    page: '/features/sync.html',
    figure: '.island-figure--panel',
    kicker: 'sync',
    headline: 'Your favorites and settings on your other devices.',
    theme: 'dark',
  },
];

// Allow a single repaired card to be regenerated without touching other exports.
const selectedOutput = process.argv.find(arg => arg.startsWith('--only='))?.slice(7);
if (selectedOutput && !CARDS.some(card => card.out === selectedOutput)) {
  throw new Error(`Unknown card: ${selectedOutput}`);
}

function serve(root) {
  return new Promise((resolve) => {
    const types = {
      '.css': 'text/css', '.html': 'text/html', '.ico': 'image/x-icon',
      '.jpg': 'image/jpeg', '.js': 'text/javascript', '.png': 'image/png',
      '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2',
    };
    const server = http.createServer((request, response) => {
      const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      let target = path.resolve(root, `.${pathname}`);
      if (!target.startsWith(`${root}${path.sep}`)) return response.writeHead(403).end();
      if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
      if (!fs.existsSync(target) && fs.existsSync(`${target}.html`)) target = `${target}.html`;
      if (!fs.existsSync(target)) return response.writeHead(404).end();
      response.writeHead(200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream' });
      response.end(fs.readFileSync(target));
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const dataUrl = (file, mime) => `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;

if (!fs.existsSync(path.join(DIST_ROOT, 'features/island.html'))) {
  throw new Error('Build the site first with `npm run build` from site/.');
}

const server = await serve(DIST_ROOT);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', headless: true });

// The original gold artwork, never a tint of the monochrome favicon.svg.
const sunrise = dataUrl(path.join(PUBLIC_ROOT, 'sunrise-hero-mark.png'), 'image/png');
// The stacked (S2) lockup master, unchanged, for the legacy family card.
const stackedLockup = dataUrl(path.join(SITE_ROOT, '../docs/design-system/wordmark/blanc-wordmark-stacked-light.svg'), 'image/svg+xml');
// The website's faces: titles in Allo Display, everything else in Allo Text.
const allo = alloFontFaces();

// Champagne, Blanc 2.0's default theme (docs/design-system/DESIGN-SYSTEM.md),
// as the website uses it: the warm canvas and the dark canvas the dusk
// captures sit on. Gold on dark is the website's --site-gold-on-dark.
const THEMES = {
  light: {
    bg: '#F5EFE1', wash: 'none', ink: '#231C11', muted: '#645740', gold: '#825E16',
    glow: 'rgba(229, 197, 123, 0.34)', line: 'rgba(130, 94, 22, 0.42)', shadow: 'rgba(70, 60, 42, 0.24)',
  },
  dark: {
    bg: '#120E08', wash: 'linear-gradient(180deg, #120E08 0%, #1A150D 55%, #221C11 100%)',
    ink: '#F8F3E8', muted: '#C1B49C', gold: '#E5C57B',
    glow: 'rgba(229, 197, 123, 0.22)', line: 'rgba(229, 197, 123, 0.42)', shadow: 'rgba(0, 0, 0, 0.55)',
  },
};

// Transparent room left around a shot Island so its shadow fades out instead
// of stopping at a hard edge. Figures are sized by the Island itself, so this
// room simply runs past their place on the card.
const SHADOW_ROOM = 120;

// Use the launch page assets and the built guides’ own illustrations.
async function renderBlanc2(card) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, reducedMotion: 'reduce' });
  await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  if (card.layout === 'guide') {
    await page.goto(origin + '/features/' + card.slug);
    await page.evaluate(selector => {
      const brand = document.querySelector('.dl-brand img');
      const title = document.querySelector('.blanc-guide h1');
      const art = document.querySelector(selector);
      document.body.replaceChildren(brand, title, art);
    }, card.art);
    await page.addStyleTag({ content: `
      html, body { background: #f5efe1; }
      body > img { position: absolute; left: 55px; top: ${card.top}px; width: 269px; height: auto; }
      body > h1 { position: absolute; left: 61px; top: ${card.top + 117}px; font: 900 ${card.size}px/.96 var(--site-font-display); margin: 0; }
      body > h1 span { color: var(--orange); }
      ${card.art} { position: absolute; top: ${card.artTop}px; right: 54px; width: ${card.width}px; }
    ` });
  } else {
    await page.setContent(`<!doctype html><style>
      body { margin: 0; background: #f5efe1; }
      img { position: absolute; }
      .logo { width: 594px; left: 52px; top: 138px; }
      .skater { width: 516px; top: 26px; left: 588px; }
      .island { width: 1040px; left: 80px; top: 450px; transform: rotate(-7.45deg);
        filter: drop-shadow(0 21px 17px #48341438) drop-shadow(0 3px 3px #48341433); }
      svg { position: absolute; fill: #f04a0a; }
    </style>
    <img class="logo" src="${origin}/blanc-2/Blanc-2.svg">
    <img class="island" src="${origin}/press/blanc-2/blanc-2-island-dark.svg">
    <img class="skater" src="${origin}/blanc-2/skater-1400.webp">
    <svg width="1200" height="630" viewBox="0 0 1200 630">
      <path d="M674 354Q557 364 569 377Q574 388 674 354M689 369Q578 399 615 406Q628 405 689 369M1045 333C1078 262 1110 281 1045 333M1053 345C1130 289 1144 326 1053 345M1063 357C1147 337 1153 371 1063 357"/>
    </svg>`);
  }
  await page.evaluate(async () => {
    await Promise.all([...document.images].map(image => image.decode()));
    await document.fonts.ready;
  });
  if (card.layout === 'guide') {
    await page.evaluate(() => {
      const [logo, title, art] = [...document.body.children].map(el => el.getBoundingClientRect());
      if (logo.bottom >= title.top || title.right >= art.left) throw new Error('Overlapping guide card artwork');
    });
  }
  await page.screenshot({ path: path.join(PUBLIC_ROOT, card.out) });
  await page.close();
}

// Shoot a feature page's own Island figure at 3x, on a transparent ground so
// it sits directly on the card's Sunrise surface. Panels and popovers are
// shown whole: beside the copy their size is set by the column's width, so a
// crop would no longer make their text any larger.
async function shootFigure(card) {
  const shooter = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 3,
    reducedMotion: 'reduce',
  });
  await shooter.goto(`${origin}${card.page}`, { waitUntil: 'networkidle' });
  // The address caret blinks on a step-end loop; a live animation makes the
  // capture non-deterministic between runs.
  await shooter.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' });
  await shooter.waitForSelector(card.figure);
  // Drop the website render behind the Island. The page's own press guidance
  // is that a visual must not turn another site's brand into the story, and
  // at card size the backdrop did exactly that — GitHub's wordmark and hero
  // line read louder than the product. Without it the Island floats on the
  // card's own Sunrise surface, which is both on-brand and unmistakably the
  // subject.
  await shooter.addStyleTag({ content: `
    ${card.figure} .demo-shot, ${card.figure} .demo-page { display: none !important; }
    [data-og-backdrop] { background: transparent !important; border-color: transparent !important; box-shadow: none !important; outline: none !important; }
    [data-og-backdrop]::before, [data-og-backdrop]::after { display: none !important; }
  ` });
  // A resting-Island figure draws a whole Blanc window from the app's own
  // markup in a shadow root (NativeWindowFigure.astro); the card keeps only
  // its Island and any open popover, with nothing clipped around them.
  const native = await shooter.evaluate((sel) => {
    const model = document.querySelector(sel)?.querySelector('blanc-native-window');
    if (!model?.shadowRoot) return false;
    const style = document.createElement('style');
    style.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; } .native-page, .vertical-tabs-rail { display: none !important; } .native-window, #strip { background: transparent !important; overflow: visible !important; }';
    model.shadowRoot.append(style);
    model.style.setProperty('overflow', 'visible', 'important');
    document.querySelector(sel).style.setProperty('overflow', 'visible', 'important');
    return true;
  }, card.figure);
  // Isolate the Island: everything beside it on the way up to the document is
  // hidden (layout kept), and every element it sits in paints nothing, so the
  // shot's shadow room never picks up a caption, hairline or section fill.
  await shooter.evaluate((sel) => {
    const island = document.querySelector(sel)?.querySelector('.demo-island, blanc-native-window');
    for (let node = island; node?.parentElement; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling !== node) sibling.style.setProperty('visibility', 'hidden', 'important');
      }
      node.parentElement.setAttribute('data-og-backdrop', '');
    }
  }, card.figure);
  // The feature page demonstrates the island over a third-party website, but
  // the share card represents Blanc itself. Give the card Blanc's real site
  // identity without changing the live example rendered on the page.
  if (card.identity) {
    await shooter.evaluate(({ sel, identity }) => {
      const figure = document.querySelector(sel);
      const root = figure?.querySelector('blanc-native-window')?.shadowRoot ?? figure;
      const domain = root?.querySelector('.domain, #pillDomain');
      const favicon = root?.querySelector('.pill-fav, #pillFavicon');
      if (domain) domain.textContent = identity.domain;
      if (favicon) {
        favicon.style.backgroundImage = `url('${identity.favicon}')`;
        favicon.style.backgroundSize = 'contain';
        favicon.style.backgroundRepeat = 'no-repeat';
      }
    }, { sel: card.figure, identity: card.identity });
  }
  await shooter.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), card.figure);
  await shooter.evaluate(() => document.fonts.ready);

  // Clip to the Island itself (plus room for its shadow), not the whole
  // figure — otherwise a short pill floats in a mostly empty frame.
  const box = native ? await shooter.evaluate(({ sel, pad }) => {
    const root = document.querySelector(sel).querySelector('blanc-native-window').shadowRoot;
    const rects = ['#islandPill', '#shieldPopPointer', '#shieldPop'].map(id => root.querySelector(id))
      .filter(node => node && node.offsetParent !== null).map(node => node.getBoundingClientRect());
    const left = Math.min(...rects.map(r => r.left)), top = Math.min(...rects.map(r => r.top));
    const right = Math.max(...rects.map(r => r.right)), bottom = Math.max(...rects.map(r => r.bottom));
    return { x: left - pad, y: top - pad, width: right - left + pad * 2, height: bottom - top + pad * 2 };
  }, { sel: card.figure, pad: SHADOW_ROOM }) : await shooter.evaluate(({ sel, pad }) => {
    const figure = document.querySelector(sel);
    const island = figure.querySelector('.demo-island');
    // The Island's own border box covers the resting pill ONLY: its panel and
    // its site-control popover are absolutely positioned, and an absolutely
    // positioned child never grows its parent's box. Measuring the island
    // alone therefore sliced the popover clean off the ad-blocking card.
    // Union it with every visible descendant instead.
    const union = (a, b) => !a ? b : ({
      left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
      right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom),
    });
    // A scrolling list's rows below the fold are laid out but never seen, so
    // each box is clipped to every scroll or overflow container it sits in.
    const visibleRect = (node) => {
      let { left, top, right, bottom } = node.getBoundingClientRect();
      for (let up = node.parentElement; up && up !== island.parentElement; up = up.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(up);
        if (overflowX === 'visible' && overflowY === 'visible') continue;
        const c = up.getBoundingClientRect();
        left = Math.max(left, c.left); top = Math.max(top, c.top);
        right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom);
      }
      return { left, top, right, bottom };
    };
    let box = null;
    for (const node of island.querySelectorAll('*')) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || +style.opacity === 0) continue;
      const r = visibleRect(node);
      if (r.right - r.left > 0 && r.bottom - r.top > 0) box = union(box, r);
    }
    // Descendants only, deliberately: a panel figure gives .demo-island a
    // full-width box so the centred, absolutely positioned panel has
    // something to size against. Including it padded the crop with blank
    // space on both sides and shrank the panel to half the room available.
    if (!box) box = island.getBoundingClientRect();
    // The figure's transparent surroundings are part of the shot, so the
    // shadow room may run past the figure's own box.
    return {
      x: box.left - pad, y: box.top - pad,
      width: box.right - box.left + pad * 2, height: box.bottom - box.top + pad * 2,
    };
  }, { sel: card.figure, pad: SHADOW_ROOM });
  const shot = await shooter.screenshot({ clip: box, omitBackground: true });
  await shooter.close();
  return {
    src: `data:image/png;base64,${shot.toString('base64')}`,
    width: box.width, height: box.height,
    island: { width: box.width - SHADOW_ROOM * 2, height: box.height - SHADOW_ROOM * 2 },
  };
}

// Scale a shot so the Island itself fills (but never exceeds) a region,
// centred on that region; its transparent shadow room spills past it.
function placeFigure(art, { cx, cy, width, height }) {
  const scale = Math.min(width / art.island.width, height / art.island.height);
  const w = art.width * scale, h = art.height * scale;
  return `<img class="figure" src="${art.src}" alt="" style="left: ${(cx - w / 2).toFixed(1)}px; top: ${(cy - h / 2).toFixed(1)}px; width: ${w.toFixed(1)}px;" />`;
}

function compose(card, art) {
  const t = THEMES[card.theme || 'light'];
  const head = `
    ${allo}
    * { box-sizing: border-box; margin: 0; }
    html, body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; }
    body { position: relative; background: ${t.bg}; background-image: ${t.wash};
           color: ${t.ink}; font-family: 'Allo Text', sans-serif; -webkit-font-smoothing: antialiased; }
    /* The Sunrise artwork at its own geometry: no badge, tint or glow. */
    .mark { display: block; width: 56px; height: 56px; }
    .kicker { color: ${t.gold}; font: 600 15px/1 'Allo Text', sans-serif; letter-spacing: 0.12em; text-transform: uppercase; }
    h1 { font-family: 'Allo Display', sans-serif; font-size: 64px; font-weight: 900; letter-spacing: 0; line-height: 1.04;
         text-wrap: balance; color: ${t.ink}; }
    .sub { color: ${t.muted}; font-size: 22px; line-height: 1.45; }
    .domain { position: absolute; left: 72px; bottom: 48px; color: ${t.gold}; font-size: 18px; font-weight: 500; letter-spacing: 0.01em; }
    .glow, .horizon { position: absolute; pointer-events: none; }
    .horizon { left: 0; right: 0; height: 1px; background: linear-gradient(90deg, transparent, ${t.line} 22%, ${t.line} 78%, transparent); }
    .window { position: absolute; border-radius: 12px; overflow: hidden;
              box-shadow: 0 34px 80px ${t.shadow}, 0 3px 8px ${t.shadow}; }
    .window img { display: block; width: 100%; }
    .copy { position: absolute; display: flex; flex-direction: column; }
    .copy .kicker { margin-top: 34px; }
    .copy h1 { margin-top: 16px; }
    .figure { position: absolute; display: block; }
  `;
  const copy = (style) => `<div class="copy" style="${style}">
      <img class="mark" src="${sunrise}" alt="" /><p class="kicker">${card.kicker}</p><h1>${card.headline}</h1>
    </div><p class="domain">blanc.day</p>`;

  let body;
  // The fitted headline must stay inside this height; the caller shrinks it.
  let fit;
  if (card.layout === 'horizon') {
    // The window's sun sits 83% of the way down the dawn capture. The card's
    // horizon line runs through it, so the product rises on Blanc's horizon.
    const top = 262, width = 640, height = width * 10 / 16;
    // The lockup's own box (its master's viewBox is 394.5 × 228).
    const LOCKUP_H = 150;
    body = `
      <div class="glow" style="left: 0; right: 0; bottom: 0; height: 420px; background: radial-gradient(50% 70% at 50% 100%, ${t.glow}, transparent 75%);"></div>
      <div class="horizon" style="top: ${Math.round(top + height * 0.83)}px;"></div>
      <img src="${stackedLockup}" alt="" style="position: absolute; left: ${(WIDTH - LOCKUP_H * 394.5 / 228) / 2}px; top: 30px; height: ${LOCKUP_H}px;" />
      <p class="sub" style="position: absolute; left: 0; right: 0; top: 196px; text-align: center;">${card.sub}</p>
      <div class="window" style="left: ${(WIDTH - width) / 2}px; top: ${top}px; width: ${width}px;"><img src="${art.src}" alt="" /></div>`;
    fit = null;
  } else if (card.capture) {
    // Run native captures off the right edge so the window reads large.
    body = `
      <div class="glow" style="inset: 0; background: radial-gradient(55% 60% at 82% 112%, ${t.glow}, transparent 70%);"></div>
      ${copy('left: 72px; top: 56px; bottom: 96px; width: 470px; justify-content: center;')}
      <div class="window" style="left: 600px; top: 96px; width: 780px;"><img src="${art.src}" alt="" /></div>`;
    fit = { max: 64, min: 44, height: 210 };
  } else if (card.shape === 'pill') {
    // A resting pill stands on the horizon, below the copy, with the line
    // running behind it and the glow rising from the bottom edge.
    body = `
      <div class="glow" style="left: 0; right: 0; bottom: 0; height: 320px; background: radial-gradient(50% 80% at 50% 100%, ${t.glow}, transparent 75%);"></div>
      <div class="horizon" style="top: 430px;"></div>
      ${copy('left: 72px; top: 52px; width: 1000px;')}
      ${placeFigure(art, { cx: WIDTH / 2, cy: 430, width: 760, height: 76 })}`;
    fit = { max: 64, min: 48, height: 140 };
  } else {
    // An open panel or popover beside the copy, on the same surface.
    body = `
      <div class="glow" style="inset: 0; background: radial-gradient(55% 60% at 82% 112%, ${t.glow}, transparent 70%);"></div>
      ${copy('left: 72px; top: 56px; bottom: 96px; width: 470px; justify-content: center;')}
      ${placeFigure(art, { cx: 871, cy: HEIGHT / 2, width: 562, height: 520 })}`;
    fit = { max: 64, min: 44, height: 210 };
  }
  return { html: `<!doctype html><html lang="en"><head><meta charset="utf-8" /><style>${head}</style></head><body>${body}</body></html>`, fit };
}

try {
  for (const card of CARDS) {
    if (selectedOutput && card.out !== selectedOutput) continue;
    if (card.layout === 'launch' || card.layout === 'guide') {
      await renderBlanc2(card);
      console.log(`Rendered ${card.out}`);
      continue;
    }
    // Native public-release pixels, never a recreated product state.
    const art = card.capture
      ? { src: dataUrl(path.join(PUBLIC_ROOT, 'feature-captures', card.capture), card.capture.endsWith('.webp') ? 'image/webp' : 'image/png') }
      : await shootFigure(card);
    const { html, fit } = compose(card, art);
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    // Long headlines step down in size until they fit their column.
    if (fit) {
      await page.evaluate(({ max, min, height }) => {
        const h1 = document.querySelector('.copy h1');
        for (let size = max; size >= min; size -= 2) {
          h1.style.fontSize = `${size}px`;
          if (h1.getBoundingClientRect().height <= height) return;
        }
      }, fit);
    }
    await page.screenshot({ path: path.join(PUBLIC_ROOT, card.out) });
    await page.close();
    console.log(`Rendered ${card.out}`);
  }
} finally {
  await browser.close();
  server.close();
}
