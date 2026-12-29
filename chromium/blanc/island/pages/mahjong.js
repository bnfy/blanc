// blanc://mahjong — board rendering and interaction. All game rules live in
// MahjongEngine; this file owns DOM, timer, best time, and the sound toggle.
'use strict';

const { t } = blancI18n;
const E = window.MahjongEngine;
const S = window.MahjongState;
const sound = window.MahjongSound;
const FX = window.MahjongFx;
const SVG_NS = 'http://www.w3.org/2000/svg';

// Private tabs carry ?private=1 (same mechanism as newtab.js) — token
// selection only; the session itself needs no signal.
const isPrivate = new URLSearchParams(location.search).has('private');
if (isPrivate) {
  document.documentElement.dataset.theme = 'private';
  // Keep private presentation on the way back to the start page too.
  document.querySelector('.mj-title').href = 'blanc://newtab/?private=1';
}

// Geometry: half-unit -> px. Layout descriptors all use the same coordinate
// system, while the virtual board is recalculated per layout and scaled once
// into the available playfield.
const HU_X = 26;
const HU_Y = 34;
const LAYER_SHIFT = 5;

const board = document.getElementById('mjBoard');
let positions = E.TURTLE_LAYOUT;
let boardWidth = 0;
let boardHeight = 0;
let boardContentOffsetX = 0;
let boardContentOffsetY = 0;
let extentY = 0;

function setLayoutGeometry(layoutId) {
  positions = E.LAYOUTS?.[layoutId]?.positions || E.TURTLE_LAYOUT;
  const maxLayer = Math.max(...positions.map((p) => p.z));
  const extentX = Math.max(...positions.map((p) => p.x)) + 2;
  extentY = Math.max(...positions.map((p) => p.y)) + 2;
  boardWidth = extentX * HU_X + (maxLayer + 1) * LAYER_SHIFT;
  boardHeight = extentY * HU_Y + (maxLayer + 1) * LAYER_SHIFT;
  const tileLeft = (p) => p.x * HU_X + p.z * LAYER_SHIFT;
  const tileTop = (p) => (extentY - 2 - p.y) * HU_Y - p.z * LAYER_SHIFT +
    (maxLayer + 1) * LAYER_SHIFT;
  const contentLeft = Math.min(...positions.map(tileLeft));
  const contentRight = Math.max(...positions.map((p) => tileLeft(p) + (2 * HU_X)));
  const contentTop = Math.min(...positions.map(tileTop));
  const contentBottom = Math.max(...positions.map((p) => tileTop(p) + (2 * HU_Y)));
  boardContentOffsetX = (boardWidth - contentLeft - contentRight) / 2;
  boardContentOffsetY = (boardHeight - contentTop - contentBottom) / 2;
  board.style.width = `${boardWidth}px`;
  board.style.height = `${boardHeight}px`;
  board.style.setProperty('--mj-layout-layers', String(maxLayer + 1));
}

// --- tile faces -----------------------------------------------------------
// Complete source tiles include their ivory texture and bevel. Ranks missing
// from the source use the same tile body with isolated source pips or sticks.

// Traditional arrangements. Dot tiles use centered ring compositions rather
// than domino diagonals; bamboo overrides the counts where sticks stack
// differently (2: parallel pair, 3: one over two, 6: two rows of three,
// 7: one over three over three).
const NINE_GRID = { xs: [11, 22, 33], ys: [13, 30, 47] };
const DOT_SPOTS = {
  1: [[22, 30]],
  2: [[22, 18], [22, 42]],
  3: [[22, 12], [22, 30], [22, 48]],
  4: [[12, 16], [32, 16], [12, 44], [32, 44]],
  5: [[12, 14], [32, 14], [22, 30], [12, 46], [32, 46]],
  6: [[12, 12], [32, 12], [12, 30], [32, 30], [12, 48], [32, 48]],
  7: [[11, 13], [22, 13], [33, 13], [22, 30], [11, 47], [22, 47], [33, 47]],
  8: [[12, 9], [32, 9], [12, 23], [32, 23], [12, 37], [32, 37], [12, 51], [32, 51]],
  9: NINE_GRID.ys.flatMap((y) => NINE_GRID.xs.map((x) => [x, y])),
};
let activeTileTheme = 'porcelain';
const themeAsset = (name) => `mahjong-exact-${activeTileTheme}-${name}.png`;
const WIND_SEAL_ART = 'mahjong-wind-compass.png';
const WIND_SEAL_ROTATION = Object.freeze({ n: 0, e: 90, s: 180, w: 270 });
const DRAGON_SEAL_ART = Object.freeze({
  c: 'mahjong-dragon-red-seal.png',
  f: 'mahjong-dragon-green-seal.png',
  p: 'mahjong-dragon-white-seal.png',
});
const DOT_PIP_SIZES = Object.freeze({
  1: 32,
  2: 18,
  3: 16.5,
  4: 15.5,
  5: 14.5,
  6: 13,
  7: 12,
  8: 11.75,
  9: 11.25,
});
const BAM_SPOTS = {
  1: [[22, 30]],
  2: [[14, 30], [30, 30]],
  3: [[22, 15], [11, 43], [33, 43]],
  4: [[11, 15], [33, 15], [11, 45], [33, 45]],
  5: [[11, 13], [33, 13], [22, 30], [11, 47], [33, 47]],
  6: [[11, 17], [22, 17], [33, 17], [11, 43], [22, 43], [33, 43]],
  7: [[22, 10], [11, 30], [22, 30], [33, 30], [11, 50], [22, 50], [33, 50]],
  // Stagger the four pairs so eight bamboo reads as individual sticks instead
  // of two uninterrupted rails.
  8: [[13, 9], [31, 9], [11, 23], [33, 23], [13, 37], [31, 37], [11, 51], [33, 51]],
  9: NINE_GRID.ys.flatMap((y) => NINE_GRID.xs.map((x) => [x, y])),
};

const BAMBOO_STICK_SIZES = Object.freeze({
  2: [17, 42],
  3: [15.5, 24],
  4: [14.5, 21],
  5: [13.5, 24],
  6: [12.75, 22],
  7: [12, 14.5],
  8: [11.5, 13.5],
  9: [11, 18],
});

function el(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function faceImage(href, x, y, width, height) {
  return el('image', {
    href,
    x: x - width / 2,
    y: y - height / 2,
    width,
    height,
    preserveAspectRatio: 'xMidYMid meet',
  });
}

function tileImage(name) {
  return el('image', { href: themeAsset(name), width: 44, height: 60, preserveAspectRatio: 'none' });
}

function dotFace(count) {
  if ([1, 5, 9].includes(count)) return tileImage(`dot${count}`);
  const group = el('g', {});
  group.append(tileImage('blank'));
  const size = DOT_PIP_SIZES[count];
  DOT_SPOTS[count].forEach(([x, y]) => {
    group.append(faceImage(themeAsset('pip'), x, y, size, size));
  });
  return group;
}

function windFace(id, variant = 'motif') {
  if (variant !== 'seal') return tileImage(`wind${id.toUpperCase()}`);
  const group = el('g', {});
  const image = faceImage(WIND_SEAL_ART, 22, 29, 36, 36);
  image.setAttribute('transform', `rotate(${WIND_SEAL_ROTATION[id]} 22 29)`);
  group.append(tileImage('blank'), image);
  return group;
}

function dragonFace(id, variant = 'motif') {
  const name = id === 'c' ? 'dragonRed' : id === 'f' ? 'dragonGreen' : 'dragonWhite';
  if (variant !== 'seal') return tileImage(name);
  const group = el('g', {});
  group.append(tileImage('blank'), faceImage(DRAGON_SEAL_ART[id], 22, 29, 36, 36));
  return group;
}

// One bamboo keeps its special emblem. The numbered suit uses bold, segmented
// sticks with restrained gold accents for at-a-glance clarity.
function bambooFace(count) {
  if ([1, 5, 9].includes(count)) return tileImage(`bam${count}`);
  const group = el('g', {});
  group.append(tileImage('blank'));
  const [width, height] = BAMBOO_STICK_SIZES[count];
  BAM_SPOTS[count].forEach(([x, y]) => {
    group.append(faceImage(themeAsset('bamboo'), x, y, width, height));
  });
  return group;
}

// Accessible tile names. Numbers are words ("three dot"), so each language
// can order a tile's suit and number its own way.
const NUM_WORDS = [
  t('mahjong.number.1'), t('mahjong.number.2'), t('mahjong.number.3'),
  t('mahjong.number.4'), t('mahjong.number.5'), t('mahjong.number.6'),
  t('mahjong.number.7'), t('mahjong.number.8'), t('mahjong.number.9'),
];
// The standard art shows the wind or dragon itself, which differs by tile
// set (a character, a letter, a dragon), so only the white dragon's Blanc
// mark is named. The alternative seal faces keep their picture in the name.
function tileName(kind) {
  const [family, id, rawVariant] = kind.split('-');
  const seal = rawVariant === 'seal';
  if (family === 'dot') return t('mahjong.tile.dot', { number: NUM_WORDS[id - 1] });
  if (family === 'bam') return t('mahjong.tile.bamboo', { number: NUM_WORDS[id - 1] });
  if (family === 'chr') return t('mahjong.tile.character', { number: NUM_WORDS[id - 1] });
  if (family === 'wind') {
    const motif = t('mahjong.tile.motif.compass');
    if (id === 'e') return seal ? t('mahjong.tile.windEast', { motif }) : t('mahjong.tile.windEastPlain');
    if (id === 's') return seal ? t('mahjong.tile.windSouth', { motif }) : t('mahjong.tile.windSouthPlain');
    if (id === 'w') return seal ? t('mahjong.tile.windWest', { motif }) : t('mahjong.tile.windWestPlain');
    return seal ? t('mahjong.tile.windNorth', { motif }) : t('mahjong.tile.windNorthPlain');
  }
  if (family === 'drg') {
    const motif = t('mahjong.tile.motif.seal');
    if (id === 'c') return seal ? t('mahjong.tile.dragonRed', { motif }) : t('mahjong.tile.dragonRedPlain');
    if (id === 'f') return seal ? t('mahjong.tile.dragonGreen', { motif }) : t('mahjong.tile.dragonGreenPlain');
    return t('mahjong.tile.dragonWhite', { motif: seal ? motif : t('mahjong.tile.motif.blancMark') });
  }
  if (family === 'flower') return t('mahjong.tile.flower');
  return t('mahjong.tile.season');
}

const LAYOUT_NAMES = {
  turtle: t('mahjong.layout.turtle'), arch: t('mahjong.layout.arch'), peaks: t('mahjong.layout.peaks'),
  pyramid: t('mahjong.layout.pyramid'), fortress: t('mahjong.layout.fortress'), butterfly: t('mahjong.layout.butterfly'),
  bridge: t('mahjong.layout.bridge'), cross: t('mahjong.layout.cross'),
};
const layoutName = (id) => LAYOUT_NAMES[id] ?? id;
const modeName = (mode) => (mode === 'tray' ? t('mahjong.mode.burst') : t('mahjong.mode.classic'));
// Rule names for the header badge, sentences and Records ("Auto", "Zen").
const rulesName = (mode, burstRules, zen) => (mode === 'tray'
  ? (burstRules === E.BURST_RULES.MANUAL ? t('mahjong.rulesName.manual') : t('mahjong.rulesName.auto'))
  : (zen ? t('mahjong.rulesName.zen') : t('mahjong.rulesName.ranked')));
const numberFormat = new Intl.NumberFormat(blancI18n.formatLocale());

function faceSVG(kind) {
  const svg = el('svg', { viewBox: '0 0 44 60', 'aria-hidden': 'true' });
  svg.classList.add('mj-face');
  const [family, id, rawVariant] = kind.split('-');
  const variant = rawVariant || 'motif';
  if (family === 'dot') {
    svg.append(dotFace(Number(id)));
  } else if (family === 'bam') {
    svg.append(bambooFace(Number(id)));
  } else if (family === 'chr') {
    svg.append(tileImage(`chr${id}`));
  } else if (family === 'wind') {
    svg.append(windFace(id, variant));
  } else if (family === 'drg') {
    svg.append(dragonFace(id, variant));
  } else if (family === 'flower' || family === 'season') {
    // Bonus tiles match by family, so each family shares one face.
    svg.append(tileImage(family));
  }
  return svg;
}

// --- board ----------------------------------------------------------------

let game = null;
const tileButtons = [];
let focusIndex = 0;
let tileAnimationBusy = false;
let comboAnimationPauseCount = 0;
let comboFxTimer = null;
let tileAnimationGeneration = 0;
let scoreAnimationGeneration = 0;
let hintTimer = null;
let hintCycleIndex = 0;
const transientMotion = new Set();

function scoreElements() {
  return ['mjScore', 'mjBurstScore']
    .map((id) => document.getElementById(id))
    .filter(Boolean);
}

function setDisplayedScore(value) {
  const label = Number(value || 0).toLocaleString(blancI18n.formatLocale());
  for (const element of scoreElements()) {
    element.textContent = label;
    // The side rack sizes its score from this, so long scores fit its width.
    element.style.setProperty('--mj-score-chars', String(label.length));
  }
}

function animateDisplayedScore(from, to, duration = 360) {
  const generation = ++scoreAnimationGeneration;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion || to <= from || typeof requestAnimationFrame !== 'function') {
    setDisplayedScore(to);
    return;
  }
  const startedAt = performance.now();
  const tick = (now) => {
    if (generation !== scoreAnimationGeneration) return;
    const progress = Math.min(1, Math.max(0, (now - startedAt) / duration));
    const eased = 1 - ((1 - progress) ** 3);
    setDisplayedScore(Math.round(from + (to - from) * eased));
    if (progress < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function clearTransientMotion() {
  for (const element of transientMotion) element.remove();
  transientMotion.clear();
}

function clearHint() {
  if (hintTimer !== null) window.clearTimeout(hintTimer);
  hintTimer = null;
  for (const button of tileButtons) button.classList.remove('hinted');
  for (const slot of document.querySelectorAll('.mj-tray-slot')) slot.classList.remove('hinted');
}

function resetHintCycle() {
  hintCycleIndex = 0;
  clearHint();
}

function trayIndices() {
  return Array.isArray(game?.tray)
    ? game.tray.map((entry) => typeof entry === 'number' ? entry : entry.index)
        .filter((index) => Number.isInteger(index))
    : [];
}

function clearedPairs() {
  if (!game) return 0;
  const offBoard = game.removed.reduce((count, removed) => count + Number(removed), 0);
  return Math.max(0, (offBoard - trayIndices().length) / 2);
}

function renderBoard() {
  setLayoutGeometry(game.layoutId);
  board.replaceChildren();
  tileButtons.length = 0;
  positions.forEach((p, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mj-tile';
    b.dataset.i = i;
    b.style.left = `${p.x * HU_X + p.z * LAYER_SHIFT}px`;
    b.style.top = `${(extentY - 2 - p.y) * HU_Y - p.z * LAYER_SHIFT +
      (Math.max(...positions.map((tile) => tile.z)) + 1) * LAYER_SHIFT}px`;
    b.style.width = `${2 * HU_X}px`;
    b.style.height = `${2 * HU_Y}px`;
    b.style.zIndex = String(10 + p.z);
    b.style.setProperty('--mj-order', String(i));
    b.setAttribute('aria-label', tileName(game.kinds[i]));
    b.setAttribute('aria-pressed', 'false');
    b.tabIndex = -1;
    // Suit ink (traditional four-color engraving; dragons colored per-tile).
    const [family, id] = game.kinds[i].split('-');
    b.dataset.suit = family === 'drg' ? `drg-${id}` : family;
    b.append(faceSVG(game.kinds[i]));
    board.append(b);
    tileButtons.push(b);
  });
  refreshTiles();
}

function renderTray() {
  const indices = trayIndices();
  for (let slot = 0; slot < 4; slot++) {
    const target = document.getElementById(`mjTraySlot${slot}`);
    if (!target) continue;
    target.replaceChildren();
    target.classList.remove('auto-clearing', 'is-rippling', 'is-receiving', 'is-matching');
    const index = indices[slot];
    if (Number.isInteger(index)) target.dataset.tileIndex = String(index);
    else delete target.dataset.tileIndex;
    target.classList.toggle('filled', Number.isInteger(index));
    target.setAttribute('aria-label', Number.isInteger(index)
      ? t('mahjong.rack.slot', { number: slot + 1, tile: tileName(game.kinds[index]) })
      : t('mahjong.rack.slotEmpty', { number: slot + 1 }));
    if (!Number.isInteger(index)) continue;
    const face = faceSVG(game.kinds[index]);
    face.classList.add('mj-tray-face');
    target.append(face);
  }
  document.getElementById('mjTrayRail')?.toggleAttribute('hidden', game.mode !== 'tray');
}

function refreshTiles({ recoverFocus = false, keepHint = false } = {}) {
  if (!game) return;
  if (!keepHint) clearHint();
  let nextFocus = focusIndex;
  tileButtons.forEach((b, i) => {
    b.disabled = false;
    b.style.pointerEvents = '';
    b.classList.remove('removing', 'tray-travel', 'is-flight-source', 'auto-clearing');
    b.hidden = game.removed[i];
    const free = !game.removed[i] && E.isFree(game, i);
    if (free) {
      delete b.dataset.blocked;
      b.removeAttribute('aria-disabled');
    } else {
      b.dataset.blocked = '';
      b.setAttribute('aria-disabled', 'true');
    }
    b.classList.toggle('selected', game.selected === i);
    b.setAttribute('aria-pressed', String(game.selected === i));
    b.setAttribute('aria-label', free
      ? t('mahjong.tile.free', { tile: tileName(game.kinds[i]) })
      : t('mahjong.tile.blocked', { tile: tileName(game.kinds[i]) }));
  });

  if (!tileButtons[nextFocus] || tileButtons[nextFocus].hidden) {
    nextFocus = nearestVisibleIndex(focusIndex);
  }
  focusIndex = nextFocus;
  tileButtons.forEach((button, index) => { button.tabIndex = index === focusIndex ? 0 : -1; });

  const total = positions.length / 2;
  const left = Math.max(0, total - clearedPairs());
  const pairs = document.getElementById('mjPairs');
  pairs.textContent = t('mahjong.pairsLeft', { count: left });
  pairs.style.setProperty('--mj-complete', String(total ? 1 - left / total : 0));
  if (game.mode === 'tray') setDisplayedScore(game.score);
  else document.getElementById('mjScore').textContent = '—';
  paintCombo();
  document.body.dataset.mode = game.mode;
  const shell = document.querySelector('.mj');
  if (shell) {
    shell.dataset.mode = game.mode;
    shell.dataset.layout = game.layoutId;
    shell.dataset.source = game.dailyKey ? 'daily' : 'random';
    shell.dataset.zen = String(game.zen === true);
    shell.dataset.burstRules = game.burstRules;
  }
  const layoutLabel = document.getElementById('mjLayoutName');
  if (layoutLabel) layoutLabel.textContent = layoutName(game.layoutId);
  const modeLabel = document.getElementById('mjModeName');
  if (modeLabel) modeLabel.textContent = modeName(game.mode);
  const rulesBadge = document.getElementById('mjRulesBadge');
  if (rulesBadge) rulesBadge.textContent = rulesName(game.mode, game.burstRules, game.zen);
  const dailyBadge = document.getElementById('mjDailyBadge');
  if (dailyBadge) dailyBadge.hidden = !game.dailyKey;
  renderTray();
  paintBest();
  if (recoverFocus && tileButtons[focusIndex] && !tileButtons[focusIndex].hidden) {
    requestAnimationFrame(() => tileButtons[focusIndex]?.focus({ preventScroll: true }));
  }
}

function fitBoard() {
  const wrap = document.getElementById('mjBoardWrap');
  const wrapStyles = getComputedStyle(wrap);
  const safeLeft = Math.max(
    0,
    Number.parseFloat(wrapStyles.getPropertyValue('--mj-board-safe-left')) || 0
  );
  const safeRight = Math.max(
    0,
    Number.parseFloat(wrapStyles.getPropertyValue('--mj-board-safe-right')) || 0
  );
  // The small floor guards the moment before the view has settled its size;
  // supported browser zoom can legitimately need a scale below 0.2.
  const scale = Math.max(0.05, Math.min(
    1.35,
    (wrap.clientWidth - 36 - safeLeft - safeRight) / boardWidth,
    (wrap.clientHeight - 36) / boardHeight
  ));
  const centerOffset = (safeLeft - safeRight) / 2;
  const visualOffsetX = centerOffset + (boardContentOffsetX * scale);
  const visualOffsetY = boardContentOffsetY * scale;
  board.style.transform = `translate(${visualOffsetX}px, ${visualOffsetY}px) scale(${scale})`;
  board.style.setProperty('--mj-board-scale', String(scale));
}
window.addEventListener('resize', fitBoard);

// --- interaction ----------------------------------------------------------

let playReported = false;

function reportPlayOnce() {
  if (playReported) return;
  playReported = true;
  window.bowserPages?.mahjong?.played?.().catch(() => {});
}

function announce(message) {
  const live = document.getElementById('mjLive');
  if (!live) return;
  live.textContent = '';
  requestAnimationFrame(() => { live.textContent = message; });
}

const modalBackground = () => [
  document.querySelector('.mj-skip'),
  document.querySelector('.mj-head'),
  document.getElementById('mjBoard'),
  document.getElementById('mjTrayRail'),
  document.querySelector('.mj-feedback'),
  document.querySelector('.mj-dock'),
].filter(Boolean);

function activeModal() {
  return ['mjSetupSheet', 'mjRecordsSheet', 'mjRescue', 'mjWin']
    .map((id) => document.getElementById(id))
    .find((element) => element && !element.hidden) || null;
}

function syncModalBackground() {
  const covered = Boolean(activeModal());
  // A dialog's scrim covers the page's top edge, so the Island resamples its
  // color when one opens or closes (the page watcher sees body changes).
  document.body.classList.toggle('mj-dialog-open', covered);
  for (const element of modalBackground()) {
    element.inert = covered || tileAnimationBusy;
    element.toggleAttribute('aria-hidden', covered);
  }
}

function setTileAnimationBusy(busy) {
  tileAnimationBusy = busy;
  comboClockAt = Date.now();
  board.toggleAttribute('aria-busy', busy);
  board.style.pointerEvents = busy ? 'none' : '';
  syncModalBackground();
}

function invalidateTileAnimations() {
  tileAnimationGeneration += 1;
  scoreAnimationGeneration += 1;
  comboAnimationPauseCount = 0;
  clearTransientMotion();
  cancelCelebration();
  if (comboFxTimer !== null) window.clearTimeout(comboFxTimer);
  comboFxTimer = null;
  const fx = document.getElementById('mjComboFx');
  if (fx) fx.className = 'mj-combo-fx';
  for (const slot of document.querySelectorAll('.mj-tray-slot')) {
    slot.classList.remove('auto-clearing', 'is-rippling', 'is-receiving', 'is-matching');
  }
  for (const score of scoreElements()) score.classList.remove('score-pulse');
  setTileAnimationBusy(false);
}

function beginComboAnimationPause() {
  checkpointComboClock();
  comboAnimationPauseCount += 1;
  comboClockAt = Date.now();
}

function endComboAnimationPause() {
  comboAnimationPauseCount = Math.max(0, comboAnimationPauseCount - 1);
  comboClockAt = Date.now();
}

function setDialogVisible(element, visible) {
  if (!element) return;
  if (typeof element.showModal === 'function' && typeof element.close === 'function') {
    if (visible && !element.open) element.showModal();
    else if (!visible && element.open) element.close();
  } else {
    element.hidden = !visible;
  }
  syncModalBackground();
  if (visible) {
    // A dialog can name its main action with data-autofocus; otherwise the
    // first control takes focus.
    requestAnimationFrame(() => (element.querySelector('[data-autofocus]:not([disabled])') || element.querySelector(
      'button:not([disabled]):not([tabindex="-1"]), input:not([disabled])'
    ))?.focus({ preventScroll: true }));
  }
}

function nearestVisibleIndex(origin = 0) {
  const source = positions[origin] || positions[0];
  let best = -1;
  let bestDistance = Infinity;
  for (let index = 0; index < positions.length; index++) {
    if (game?.removed[index]) continue;
    const point = positions[index];
    const distance = Math.hypot(point.x - source.x, point.y - source.y) + Math.abs(point.z - source.z) * 0.35;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return Math.max(0, best);
}

function spatialNeighbor(origin, key) {
  const source = positions[origin];
  if (!source) return nearestVisibleIndex(0);
  const direction = {
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
  }[key];
  if (!direction) return origin;
  let winner = origin;
  let winnerScore = Infinity;
  for (let index = 0; index < positions.length; index++) {
    if (index === origin || game.removed[index]) continue;
    const candidate = positions[index];
    const dx = candidate.x - source.x;
    const dy = candidate.y - source.y;
    const forward = dx * direction[0] + dy * direction[1];
    if (forward <= 0) continue;
    const across = Math.abs(dx * direction[1] - dy * direction[0]);
    const score = forward + across * 2.4 + Math.abs(candidate.z - source.z) * 0.8;
    if (score < winnerScore) {
      winnerScore = score;
      winner = index;
    }
  }
  return winner;
}

// `fresh` marks a win the player just made; restores, undo and refits of an
// already-won board show the results card without celebrating again.
function checkEndStates({ fresh = false } = {}) {
  const notice = document.getElementById('mjNotice');
  if (E.isWon(game)) {
    stopTimer();
    if (notice) notice.hidden = true;
    setDialogVisible(document.getElementById('mjRescue'), false);
    recordCompletion();
    showWin({ celebrate: fresh });
    return;
  }
  setDialogVisible(document.getElementById('mjWin'), false);
  const rescuing = game.status === 'rescue';
  setDialogVisible(document.getElementById('mjRescue'), rescuing);
  if (rescuing) {
    pauseTimer();
    announce(t('mahjong.live.rackFull'));
  }
  if (notice) notice.hidden = rescuing || E.availableMoves(game).length > 0;
}

function cueForResult(result) {
  if (E.isWon(game)) return 'win';
  if (game.status === 'rescue' || result.type === 'rescue') return 'rescue';
  if (result.type === 'tray-pair' && result.comboCount >= 15) return 'comboMasterful';
  if (result.type === 'tray-pair' && result.comboCount >= 10) return 'comboBrilliant';
  if (result.type === 'tray-pair' && result.milestone) return 'comboFlowing';
  if (result.type === 'tray-pair' && result.comboCount > 1) return 'comboStep';
  if (result.type === 'tray-pair') return 'pair';
  if (result.type === 'tray-park') return 'tray';
  if (result.type === 'pair') return 'pair';
  if (result.type === 'mismatch') return 'mismatch';
  return 'select';
}

function finishTileResult(result, index, { unlockInput = false, endAnimationPause = false } = {}) {
  if (unlockInput) setTileAnimationBusy(false);
  if (endAnimationPause) endComboAnimationPause();
  refreshTiles({ recoverFocus: ['pair', 'tray-pair', 'tray-park', 'rescue'].includes(result.type) });
  checkEndStates({ fresh: true });
  // Several counts, so several sentences: a message holds at most one plural.
  if (result.type === 'tray-pair') {
    announce([
      t('mahjong.live.combo', { count: result.comboCount }),
      t('mahjong.live.points', { count: result.userPoints }),
      result.autoClear ? t('mahjong.live.autoClear', { count: result.bonusPoints })
        : result.milestone ? t('mahjong.live.milestone', { count: result.bonusPoints }) : '',
      t('mahjong.live.total', { count: game.score }),
    ].filter(Boolean).join(' '));
  } else if (result.type === 'tray-park') {
    announce(`${t('mahjong.live.parked', { tile: tileName(game.kinds[index]) })} ${t('mahjong.live.slotsFilled', { filled: trayIndices().length, total: 4 })}`);
  } else if (result.type === 'pair') {
    announce(`${t('mahjong.live.pairCleared')} ${t('mahjong.live.pairsLeft', { count: Math.max(0, positions.length / 2 - clearedPairs()) })}`);
  }
}

function comboTier(count) {
  if (count >= 15) return { name: 'masterful', label: t('mahjong.combo.masterful') };
  if (count >= 10) return { name: 'brilliant', label: t('mahjong.combo.brilliant') };
  return { name: 'flowing', label: t('mahjong.combo.flowing') };
}

function trackTransient(element, duration) {
  transientMotion.add(element);
  window.setTimeout(() => {
    element.remove();
    transientMotion.delete(element);
  }, duration);
}

function nextTrayTarget() {
  return [...document.querySelectorAll('.mj-tray-slot')]
    .find((slot) => !slot.classList.contains('filled')) || null;
}

function startTrayFlight(result, index) {
  if (!['tray-park', 'rescue', 'tray-pair'].includes(result.type)) return 0;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const source = tileButtons[index];
  const target = result.type === 'tray-pair'
    ? document.querySelector(`.mj-tray-slot[data-tile-index="${result.indices[0]}"]`)
    : nextTrayTarget();
  if (!source || !target) return 0;
  target.classList.add('is-receiving');
  if (result.type === 'tray-pair') {
    target.classList.add('is-matching');
  }
  if (reducedMotion || typeof source.animate !== 'function') return 0;

  const sourceRect = source.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const clone = source.cloneNode(true);
  clone.removeAttribute('id');
  clone.removeAttribute('aria-label');
  clone.removeAttribute('aria-pressed');
  clone.removeAttribute('tabindex');
  clone.className = 'mj-tile mj-tile-flight';
  clone.disabled = true;
  Object.assign(clone.style, {
    position: 'fixed',
    left: `${sourceRect.left}px`,
    top: `${sourceRect.top}px`,
    width: `${sourceRect.width}px`,
    height: `${sourceRect.height}px`,
  });
  document.body.append(clone);
  const dx = targetRect.left + targetRect.width / 2 - sourceRect.left - sourceRect.width / 2;
  const dy = targetRect.top + targetRect.height / 2 - sourceRect.top - sourceRect.height / 2;
  const scaleX = targetRect.width / sourceRect.width;
  const scaleY = targetRect.height / sourceRect.height;
  const targetTransform = `translate3d(${dx}px, ${dy}px, 0) scale(${scaleX}, ${scaleY})`;
  if (result.type === 'tray-pair') {
    trackTransient(clone, 780);
    clone.animate([
      { transform: 'translate3d(0, 0, 0) scale(1)', filter: 'brightness(1)', opacity: 1, offset: 0 },
      { transform: `translate3d(${dx * 0.55}px, ${dy * 0.46 - 18}px, 0) scale(1.08)`, filter: 'brightness(1.12)', opacity: 1, offset: 0.22 },
      { transform: targetTransform, filter: 'brightness(1.16)', opacity: 1, offset: 0.42 },
      { transform: targetTransform, filter: 'brightness(1.08)', opacity: 1, offset: 0.58 },
      { transform: `translate3d(${dx + 5}px, ${dy - 4}px, 0) scale(${scaleX * 1.08}, ${scaleY * 1.08})`, filter: 'brightness(1.32)', opacity: 1, offset: 0.73 },
      { transform: `translate3d(${dx + 10}px, ${dy - 15}px, 0) scale(${scaleX * 0.76}, ${scaleY * 0.76})`, filter: 'brightness(1.45)', opacity: 0, offset: 1 },
    ], { duration: 760, easing: 'cubic-bezier(.18,.82,.2,1)', fill: 'forwards' });
  } else {
    trackTransient(clone, 380);
    clone.animate([
      { transform: 'translate3d(0, 0, 0) scale(1)', filter: 'brightness(1)', offset: 0 },
      { transform: `translate3d(${dx * 0.55}px, ${dy * 0.46 - 18}px, 0) scale(1.08)`, filter: 'brightness(1.12)', offset: 0.52 },
      { transform: targetTransform, filter: 'brightness(1.16)', offset: 1 },
    ], { duration: 320, easing: 'cubic-bezier(.18,.82,.2,1)', fill: 'forwards' });
  }
  return 320;
}

function launchTrayBurst() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const anchor = [...document.querySelectorAll('.mj-tray-slot.is-matching')].at(-1);
  const rect = anchor?.getBoundingClientRect();
  if (!rect) return;
  const burst = document.createElement('img');
  burst.className = 'mj-tray-burst';
  burst.src = 'mahjong-combo-particles.png';
  burst.alt = '';
  burst.style.left = `${rect.left + rect.width / 2}px`;
  burst.style.top = `${rect.top + rect.height / 2}px`;
  document.body.append(burst);
  trackTransient(burst, 560);
}

function visibleRect(element) {
  const rect = element?.getBoundingClientRect();
  return rect && rect.width > 0 && rect.height > 0 ? rect : null;
}

// Trails and marks sit on a fixed layer over the page: in Burst the trail
// reaches a tray slot outside the board frame, which clips its contents.
const VIEWPORT_ORIGIN = Object.freeze({ left: 0, top: 0 });

function launchMatchTrail(fromEl, toEl, { tier } = {}) {
  const from = visibleRect(fromEl);
  const to = visibleRect(toEl);
  if (!from || !to) return;
  const geometry = FX.trailGeometry(from, to, VIEWPORT_ORIGIN);
  const trail = document.createElement('div');
  trail.className = tier ? `mj-trail mj-trail-${tier}` : 'mj-trail';
  trail.setAttribute('aria-hidden', 'true');
  trail.style.setProperty('--mj-trail-x', String(geometry.x));
  trail.style.setProperty('--mj-trail-y', String(geometry.y));
  trail.style.setProperty('--mj-trail-length', String(geometry.length));
  trail.style.setProperty('--mj-trail-angle', String(geometry.angle));
  trail.style.setProperty('--mj-trail-thickness', String(geometry.thickness));
  document.body.append(trail);
  trackTransient(trail, FX.TRAIL_MS);
}

// Reduced motion: a still glow where each matched tile was, nothing travels.
function launchMatchMarks(elements) {
  for (const element of elements) {
    const rect = visibleRect(element);
    if (!rect) continue;
    const mark = document.createElement('div');
    mark.className = 'mj-match-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.style.setProperty('--mj-mark-x', String(rect.left));
    mark.style.setProperty('--mj-mark-y', String(rect.top));
    mark.style.setProperty('--mj-mark-w', String(rect.width));
    mark.style.setProperty('--mj-mark-h', String(rect.height));
    document.body.append(mark);
    trackTransient(mark, 400);
  }
}

function launchPairTrail(fromEl, toEl, tier = null) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) launchMatchMarks([fromEl, toEl]);
  else launchMatchTrail(fromEl, toEl, { tier });
}

// A tile parked a moment ago may still be flying in, so its slot is not
// rendered yet; the slot receiving it stands in.
function traySlotFor(tileIndex) {
  return document.querySelector(`.mj-tray-slot[data-tile-index="${tileIndex}"]`)
    || document.querySelector('.mj-tray-slot.is-receiving');
}

function launchScoreFlight(result, index) {
  if (result.type !== 'tray-pair') return;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const sourceRect = [...document.querySelectorAll('.mj-tray-slot.is-matching')].at(-1)
    ?.getBoundingClientRect() || tileButtons[index]?.getBoundingClientRect();
  const scoreRect = document.getElementById('mjBurstScore')?.getBoundingClientRect();
  if (reducedMotion || !sourceRect || !scoreRect) return;
  const chip = document.createElement('div');
  chip.className = 'mj-score-flight';
  chip.textContent = `+${result.userPoints}`;
  chip.style.setProperty('--mj-flight-from-x', `${sourceRect.left + sourceRect.width / 2}px`);
  chip.style.setProperty('--mj-flight-from-y', `${sourceRect.top + sourceRect.height / 2}px`);
  chip.style.setProperty('--mj-flight-to-x', `${scoreRect.left + scoreRect.width / 2}px`);
  chip.style.setProperty('--mj-flight-to-y', `${scoreRect.top + scoreRect.height / 2}px`);
  document.body.append(chip);
  trackTransient(chip, 760);
}

function startComboFeedback(result, index) {
  const fx = document.getElementById('mjComboFx');
  if (!fx || result.type !== 'tray-pair') return;
  const tier = comboTier(result.comboCount);
  fx.dataset.tier = tier.name;
  const callout = document.getElementById('mjComboCallout');
  callout.replaceChildren();
  if (result.comboCount > 1) {
    const label = document.createElement('span');
    label.textContent = result.milestone ? tier.label : t('mahjong.combo.combo');
    const multiplier = document.createElement('strong');
    multiplier.textContent = `×${result.comboCount}`;
    callout.append(label, multiplier);
  }
  fx.className = 'mj-combo-fx';
  if (comboFxTimer !== null) window.clearTimeout(comboFxTimer);
  const rippleSlots = [...document.querySelectorAll('.mj-tray-slot.filled')];
  for (const slot of rippleSlots) slot.classList.remove('is-rippling');
  void fx.offsetWidth;
  fx.classList.add('is-impact');
  if (result.comboCount >= 3) fx.classList.add('is-heated');
  if (result.comboCount > 1) fx.classList.add('is-combo');
  if (result.milestone) fx.classList.add('is-milestone');
  if (result.autoClear) fx.classList.add('is-auto');
  for (const slot of rippleSlots) slot.classList.add('is-rippling');
  if (result.autoClear) window.setTimeout(() => sound.play('autoClear'), 250);
  launchScoreFlight(result, index);
  launchTrayBurst();
  const fxDuration = result.comboCount >= 15 ? 860 : result.milestone ? 760 : result.comboCount > 1 ? 660 : 560;
  comboFxTimer = window.setTimeout(() => {
    fx.className = 'mj-combo-fx';
    for (const slot of document.querySelectorAll('.mj-tray-slot')) slot.classList.remove('is-rippling');
    comboFxTimer = null;
  }, fxDuration);
}

function animateTileResult(result, index) {
  const departing = result.type === 'pair' || result.type === 'tray-pair'
    ? result.indices
    : result.type === 'tray-park' || result.type === 'rescue'
      ? [result.index]
      : [];
  if (!departing.length) {
    finishTileResult(result, index);
    return;
  }
  const trayMotion = ['tray-park', 'rescue', 'tray-pair'].includes(result.type);
  const className = trayMotion ? 'is-flight-source' : 'removing';
  const locksInput = Boolean(result.autoClear);
  const generation = tileAnimationGeneration;
  const immediate = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  beginComboAnimationPause();
  if (locksInput) setTileAnimationBusy(true);
  const trailTier = result.comboCount >= 3 ? comboTier(result.comboCount).name : null;
  if (result.type === 'pair') {
    launchPairTrail(tileButtons[result.indices[0]], tileButtons[result.indices[1]], trailTier);
  } else if (result.type === 'tray-pair') {
    launchPairTrail(traySlotFor(result.indices[0]), tileButtons[index], trailTier);
  }
  if (result.autoClear?.indices?.length === 2) {
    const [first, second] = result.autoClear.indices;
    const firstEl = result.autoClear.source === 'tray' ? traySlotFor(first) : tileButtons[first];
    window.setTimeout(() => {
      if (generation === tileAnimationGeneration) launchPairTrail(firstEl, tileButtons[second]);
    }, immediate ? 0 : FX.AUTO_TRAIL_DELAY_MS);
  }
  const flightDuration = startTrayFlight(result, index);
  if (result.type === 'tray-pair') {
    const from = Math.max(0, result.score - result.userPoints - result.bonusPoints);
    animateDisplayedScore(from, result.score, Math.max(300, flightDuration));
    window.setTimeout(() => {
      if (generation === tileAnimationGeneration) startComboFeedback(result, index);
    }, immediate ? 0 : Math.max(220, flightDuration - 40));
  }
  for (const tileIndex of departing) {
    const button = tileButtons[tileIndex];
    if (!button || button.hidden) continue;
    button.classList.remove(className);
    void button.offsetWidth;
    button.classList.add(className);
    button.disabled = true;
    button.style.pointerEvents = 'none';
  }
  for (const autoIndex of result.autoClear?.indices || []) {
    const button = tileButtons[autoIndex];
    if (!button || button.hidden) continue;
    button.classList.remove('auto-clearing');
    void button.offsetWidth;
    button.classList.add('auto-clearing');
  }
  if (result.autoClear?.source === 'tray') {
    const trayIndex = result.autoClear.indices[0];
    const traySlot = document.querySelector(`.mj-tray-slot[data-tile-index="${trayIndex}"]`);
    traySlot?.classList.add('auto-clearing');
  }
  if (result.type === 'tray-pair') {
    for (const score of scoreElements()) {
      score.classList.remove('score-pulse');
      void score.offsetWidth;
      score.classList.add('score-pulse');
    }
  }
  const duration = locksInput ? 1080
    : result.type === 'tray-pair' ? 760
      : result.type === 'tray-park' || result.type === 'rescue' ? 340
      : 240;
  window.setTimeout(
    () => {
      if (generation !== tileAnimationGeneration) return;
      finishTileResult(result, index, { unlockInput: locksInput, endAnimationPause: true });
    },
    immediate ? 0 : duration,
  );
}

function activateTile(i, tile = tileButtons[i]) {
  if (!game) return;
  if (board.hasAttribute('aria-busy')) return;
  if (!tile || tile.hidden || game.status === 'won' || game.status === 'rescue') return;
  if (!E.isFree(game, i)) {
    sound.play('blocked');
    tile.classList.remove('shake');
    void tile.offsetWidth; // restart the animation
    tile.classList.add('shake');
    window.setTimeout(() => tile.classList.remove('shake'), 420);
    return;
  }
  // The timer's first real move is also the analytics definition of "played".
  // Main independently gates this on saved consent, a non-private managed tab,
  // a packaged build, and one event per app session.
  reportPlayOnce();
  startTimer();
  const wasWon = E.isWon(game);
  const result = E.selectTile(game, i);
  if (!result?.ok) return;
  resetHintCycle();
  dismissResume();
  focusIndex = i;
  const cue = cueForResult(result);
  const semitones = cue === 'comboStep' ? Math.min(7, Math.max(0, result.comboCount - 2)) : 0;
  sound.play(cue, { semitones });
  const wonNow = !wasWon && E.isWon(game);
  if (wonNow || game.status === 'rescue') pauseTimer();
  if (wonNow) recordCompletion();
  else saveAfterMutation();
  animateTileResult(result, i);
}

board.addEventListener('click', (event) => {
  const tile = event.target.closest('.mj-tile');
  if (!tile) return;
  activateTile(Number(tile.dataset.i), tile);
});

document.addEventListener('keydown', (event) => {
  const target = event.target;
  if (tileAnimationBusy) {
    const key = event.key.toLowerCase();
    if (event.key.startsWith('Arrow') || event.key === 'Enter' || event.key === ' ' ||
        ['u', 'h', 's'].includes(key) || ((event.metaKey || event.ctrlKey) && key === 'z')) {
      event.preventDefault();
    }
    return;
  }
  const modal = activeModal();
  if (modal) {
    if (event.key === 'Escape' && modal.id === 'mjSetupSheet') {
      event.preventDefault();
      closeSetup();
      return;
    }
    if (event.key === 'Escape' && modal.id === 'mjRecordsSheet') {
      event.preventDefault();
      closeRecords();
      return;
    }
    if (event.key === 'Escape' && modal.id === 'mjRescue') {
      event.preventDefault();
      setDialogVisible(modal, false);
      document.getElementById('mjUndo')?.focus();
      announce(t('mahjong.live.rackStillFull'));
      return;
    }
    if (event.key === 'Tab') {
      const focusable = [...modal.querySelectorAll(
        'button:not([disabled]):not([tabindex="-1"]), input:not([disabled])'
      )].filter((element) => !element.hidden);
      if (focusable.length) {
        const first = focusable[0];
        const last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    return;
  }
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return;
  if (event.key.startsWith('Arrow') && game) {
    event.preventDefault();
    focusIndex = spatialNeighbor(focusIndex, event.key);
    refreshTiles({ keepHint: true });
    tileButtons[focusIndex]?.focus({ preventScroll: true });
    return;
  }
  if ((event.key === 'Enter' || event.key === ' ') && target?.classList?.contains('mj-tile')) {
    event.preventDefault();
    activateTile(Number(target.dataset.i), target);
    return;
  }
  const key = event.key.toLowerCase();
  if ((event.metaKey || event.ctrlKey) && key === 'z') {
    event.preventDefault();
    document.getElementById('mjUndo').click();
  } else if (!event.metaKey && !event.ctrlKey && !event.altKey && key === 'u') {
    event.preventDefault();
    document.getElementById('mjUndo').click();
  } else if (!event.metaKey && !event.ctrlKey && !event.altKey && key === 'h') {
    event.preventDefault();
    document.getElementById('mjHint').click();
  } else if (!event.metaKey && !event.ctrlKey && !event.altKey && key === 's') {
    event.preventDefault();
    document.getElementById('mjShuffle').click();
  } else if (!event.metaKey && !event.ctrlKey && !event.altKey && key === 'r') {
    event.preventDefault();
    openRecords();
  } else if (event.key === 'Escape' && game?.selected !== null) {
    game.selected = null;
    saveAfterMutation();
    refreshTiles();
  }
});

document.getElementById('mjUndo').addEventListener('click', () => {
  const undone = game?.history.at(-1)?.type;
  if (!game || !E.undo(game)) return;
  resetHintCycle();
  invalidateTileAnimations();
  sound.play('undo');
  resumeTimerAfterUndo();
  saveAfterMutation();
  if (undone === 'shuffle') {
    // A reversed shuffle changes tile faces, not just visibility.
    renderBoard();
    fitBoard();
  }
  refreshTiles({ recoverFocus: true });
  checkEndStates();
  announce(undone === 'shuffle' ? t('mahjong.live.shuffleUndone') : t('mahjong.live.moveUndone'));
});
document.getElementById('mjNoticeUndo').addEventListener('click', () =>
  document.getElementById('mjUndo').click());

document.getElementById('mjHint').addEventListener('click', () => {
  if (!game) return;
  const moves = E.hintMoves(game);
  if (!moves.length) {
    if (game.mode === 'tray' && game.tray.length === 3 && E.availableMoves(game).length) {
      clearHint();
      announce(t('mahjong.live.rackNeedsMatch'));
    }
    return;
  }
  clearHint();
  game.assists.hint += 1;
  saveAfterMutation();
  sound.play('hint');
  const move = moves[game.mode === 'classic' ? hintCycleIndex % moves.length : 0];
  if (game.mode === 'classic') hintCycleIndex = (hintCycleIndex + 1) % moves.length;
  const visible = move.filter((index) => tileButtons[index] && !game.removed[index]);
  for (const k of visible) {
    void tileButtons[k].offsetWidth;
    tileButtons[k].classList.add('hinted');
  }
  const trayIndex = move.find((index) => game.tray.includes(index));
  if (Number.isInteger(trayIndex)) {
    document.querySelector(`.mj-tray-slot[data-tile-index="${trayIndex}"]`)?.classList.add('hinted');
  }
  hintTimer = window.setTimeout(clearHint, 2200);
  if (move.length === 2 && move.some((index) => game.tray.includes(index))) {
    announce(t('mahjong.live.hintRack', { tile: tileName(game.kinds[trayIndex]) }));
  } else if (visible.length === 2) {
    announce(t('mahjong.live.hintPair', { tile: tileName(game.kinds[visible[0]]) }));
  } else {
    announce(t('mahjong.live.hintPark', { tile: tileName(game.kinds[visible[0]]) }));
  }
});

function randomSeed() {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0];
}

function shuffleGame() {
  if (!game || E.isWon(game)) return false;
  const wasRescue = game.status === 'rescue';
  if (!E.shuffleRemaining(game, E.createRng(randomSeed()))) return false;
  resetHintCycle();
  invalidateTileAnimations();
  sound.play('shuffle');
  saveAfterMutation();
  renderBoard();
  refreshTiles({ recoverFocus: true });
  board.classList.remove('shuffle-cascade');
  void board.offsetWidth;
  board.classList.add('shuffle-cascade');
  window.setTimeout(() => board.classList.remove('shuffle-cascade'), 540);
  fitBoard();
  checkEndStates();
  if (wasRescue) resumeTimerAfterUndo();
  announce(t('mahjong.live.shuffled'));
  return true;
}
document.getElementById('mjShuffle').addEventListener('click', shuffleGame);
document.getElementById('mjNoticeShuffle').addEventListener('click', shuffleGame);
document.getElementById('mjRescueUndo')?.addEventListener('click', () =>
  document.getElementById('mjUndo').click());
document.getElementById('mjRescueShuffle')?.addEventListener('click', shuffleGame);

const soundButton = document.getElementById('mjSound');
function setDockLabel(button, label) {
  const target = button.querySelector('[data-dock-label]');
  if (target) target.textContent = label;
  else button.textContent = label;
  button.dataset.tooltip = label;
}
function paintSoundButton() {
  const enabled = sound.isEnabled();
  setDockLabel(soundButton, enabled ? t('mahjong.sound.on') : t('mahjong.sound.off'));
  soundButton.setAttribute('aria-pressed', String(enabled));
  soundButton.setAttribute('aria-label', enabled ? t('mahjong.sound.onLabel') : t('mahjong.sound.offLabel'));
}
soundButton.addEventListener('click', () => {
  const enabled = sound.setEnabled(!sound.isEnabled());
  paintSoundButton();
  if (enabled) sound.play('toggle');
});

// --- timer + best ---------------------------------------------------------
// Elapsed time is checkpointed into the serializable state. Hidden pages,
// quiet tabs, rescue dialogs, and a closed Blanc window never accrue time.

let runningSince = null;
let hasStarted = false;
let tickHandle = null;
let comboClockAt = Date.now();

function formatMs(ms) {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function paintTimer() {
  if (!game) return;
  checkpointComboClock();
  const live = runningSince === null ? 0 : Math.max(0, Date.now() - runningSince);
  document.getElementById('mjTimer').textContent = formatMs(game.elapsedMs + live);
  paintCombo();
}

function comboActionable() {
  return Boolean(game?.mode === 'tray' && game.status === 'playing' && !document.hidden
    && !tileAnimationBusy && comboAnimationPauseCount === 0 && !activeModal());
}

function checkpointComboClock() {
  const now = Date.now();
  const delta = Math.max(0, now - comboClockAt);
  comboClockAt = now;
  if (!comboActionable() || delta === 0) return;
  const result = E.advanceComboClock(game, delta);
  if (result.expired) saveAfterMutation();
}

function paintCombo() {
  if (!game) return;
  const combo = document.getElementById('mjCombo');
  const bar = document.getElementById('mjComboBar');
  const score = document.getElementById('mjScore');
  const scoreMeter = score?.closest('.mj-score-meter');
  const burstScore = document.getElementById('mjBurstScoreWrap');
  const rail = document.getElementById('mjTrayRail');
  const count = game.mode === 'tray' ? game.comboCount : 0;
  const progress = game.mode === 'tray' && game.comboCount > 0
    ? Math.max(0, Math.min(1, game.comboRemainingMs / E.COMBO_WINDOW_MS))
    : 0;
  if (combo) combo.textContent = game.mode === 'tray' && game.comboCount > 0 ? `×${game.comboCount}` : '—';
  if (bar) {
    bar.style.setProperty('--mj-combo-progress', String(progress));
    bar.setAttribute('aria-valuenow', String(Math.round(game.comboRemainingMs || 0)));
    bar.classList.toggle('is-urgent', game.comboCount > 0 && game.comboRemainingMs <= 1500);
  }
  scoreMeter?.classList.toggle('is-heated', count >= 3);
  scoreMeter?.classList.toggle('is-brilliant', count >= 10);
  scoreMeter?.classList.toggle('is-masterful', count >= 15);
  burstScore?.classList.toggle('is-heated', count >= 3);
  burstScore?.classList.toggle('is-brilliant', count >= 10);
  burstScore?.classList.toggle('is-masterful', count >= 15);
  rail?.classList.toggle('is-live', count > 0);
  rail?.classList.toggle('is-hot', count >= 5);
}

function startTimer() {
  hasStarted = true;
  if (game?.zen || runningSince !== null || document.hidden || game?.status !== 'playing') return;
  runningSince = Date.now();
  comboClockAt = runningSince;
  clearInterval(tickHandle);
  tickHandle = setInterval(paintTimer, 50);
}

function checkpointTimer() {
  if (!game || game.zen || runningSince === null) return;
  const now = Date.now();
  game.elapsedMs += Math.max(0, now - runningSince);
  runningSince = now;
}

function pauseTimer() {
  checkpointComboClock();
  checkpointTimer();
  runningSince = null;
  clearInterval(tickHandle);
  tickHandle = null;
  paintTimer();
}

function stopTimer() { pauseTimer(); }

function resumeTimerAfterUndo() {
  if (!game) return;
  if (hasStarted) startTimer();
}

function resetTimer() {
  clearInterval(tickHandle);
  tickHandle = null;
  runningSince = null;
  hasStarted = false;
  paintTimer();
}

function bestForGame() {
  if (!recordStore || !game || game.zen) return null;
  const records = recordStore.read();
  const record = game.mode === 'classic'
    ? records.classic[game.layoutId] || null
    : game.burstRules === E.BURST_RULES.MANUAL
      ? records.trayManual[game.layoutId] || null
      : records.tray[game.layoutId] || null;
  if (!record) return null;
  const layoutRevision = record.layoutRevision === undefined ? 1 : record.layoutRevision;
  if (layoutRevision !== game.layoutRevision) return null;
  const expectedScoringRevision = game.burstRules === E.BURST_RULES.MANUAL
    ? E.MANUAL_TRAY_SCORING_REVISION
    : E.TRAY_SCORING_REVISION;
  if (game.mode === 'tray' && record.scoringRevision !== expectedScoringRevision) return null;
  return record;
}

function paintBest() {
  const target = document.getElementById('mjBest');
  if (!target || !game) return;
  if (game.zen) {
    target.textContent = t('mahjong.best.zen');
    return;
  }
  const best = bestForGame();
  if (!best) {
    target.textContent = t('mahjong.best.none');
  } else if (game.mode === 'classic') {
    target.textContent = t('mahjong.best.time', { time: formatMs(best.bestTimeMs) });
  } else {
    target.textContent = t('mahjong.best.score', { score: numberFormat.format(best.bestScore), time: formatMs(best.bestTimeMs) });
  }
}

// Counts this board toward the clear streak once per deal. Saves from before
// deal ids existed fall back to the tab's game id.
function noteClear() {
  const progress = progressStore?.recordClear(game.dealId || gameId) || { clearStreak: 0 };
  game._clearStreak = progress.clearStreak;
  game._celebrationStyle = S.celebrationStyleForStreak(progress.clearStreak);
}

function recordCompletion() {
  if (!game || game.completionRecorded) return true;
  pauseTimer();
  if (game.zen) {
    game.completionRecorded = true;
    game._outcome = 'zen';
    noteClear();
    saveAfterMutation();
    return true;
  }
  const before = bestForGame();
  const updated = recordStore?.record({
    gameId,
    layoutId: game.layoutId,
    layoutRevision: game.layoutRevision,
    mode: game.mode,
    burstRules: game.burstRules,
    elapsedMs: game.elapsedMs,
    score: game.score,
    completed: true,
    dailyKey: game.dailyKey,
    assists: game.assists,
    maxCombo: game.maxCombo,
    autoClears: game.autoClears,
    scoringRevision: game.scoringRevision,
  });
  game.completionRecorded = Boolean(updated);
  const after = bestForGame();
  game._outcome = S.completionOutcome({ mode: game.mode, before, after });
  noteClear();
  saveAfterMutation();
  return Boolean(updated);
}

function renderWinScore(target, { isBurst, score, time }) {
  if (!isBurst) {
    target.textContent = time;
    return;
  }

  target.replaceChildren();
  for (const part of new Intl.NumberFormat(blancI18n.formatLocale()).formatToParts(score)) {
    if (part.type !== 'group') {
      target.append(part.value);
      continue;
    }

    const separator = document.createElement('span');
    separator.className = 'mj-win-score-separator';
    separator.textContent = part.value;
    target.append(separator);
  }
}

let celebration = null;
let stillGlowTimer = null;
function clearStillGlow() {
  window.clearTimeout(stillGlowTimer);
  stillGlowTimer = null;
  document.body.classList.remove('is-celebrating-still');
}

function cancelCelebration() {
  clearStillGlow();
  if (!celebration) return;
  window.clearTimeout(celebration.timer);
  celebration.detach();
  celebration = null;
  const layer = document.getElementById('mjCelebrate');
  if (layer) {
    layer.hidden = true;
    delete layer.dataset.tier;
    delete layer.dataset.style;
  }
  document.body.classList.remove('is-celebrating');
}

// Plays the board-cleared moment, then calls `done` exactly once: after the
// tier's duration, on any click or key, or when a hidden tab becomes visible.
// Timers rather than animationend, because a hidden tab never runs the
// animation and the card must still arrive.
function playCelebration(tier, style, done) {
  cancelCelebration();
  if (tier === 'still') {
    document.body.classList.add('is-celebrating-still');
    stillGlowTimer = window.setTimeout(clearStillGlow, 400);
  }
  const layer = document.getElementById('mjCelebrate');
  if (!FX.CELEBRATION_MS[tier] || !layer) {
    done();
    return;
  }
  layer.dataset.tier = tier;
  layer.dataset.style = style;
  for (const tile of layer.querySelectorAll('[data-celebrate-kind]')) {
    tile.replaceChildren(faceSVG(tile.dataset.celebrateKind));
  }
  layer.hidden = false;
  document.body.classList.add('is-celebrating');
  const skip = () => {
    if (document.hidden) return;
    cancelCelebration();
    done();
  };
  window.addEventListener('pointerdown', skip, true);
  window.addEventListener('keydown', skip, true);
  document.addEventListener('visibilitychange', skip);
  celebration = {
    timer: window.setTimeout(skip, FX.CELEBRATION_MS[tier]),
    detach() {
      window.removeEventListener('pointerdown', skip, true);
      window.removeEventListener('keydown', skip, true);
      document.removeEventListener('visibilitychange', skip);
    },
  };
}

// Board-cleared titles: a notable moment gets its own line, otherwise one of
// a few rotates, never the same one twice in a row. A board keeps the title
// it was given while its card is shown again (undo, refit).
const WIN_TITLES = [
  t('mahjong.win.title'), t('mahjong.win.titleSweep'), t('mahjong.win.titleHome'),
  t('mahjong.win.titleLastPair'), t('mahjong.win.titleTidy'), t('mahjong.win.titleWellPlayed'),
];
const LAST_WIN_TITLE_KEY = 'mahjong.win-title.last';

function winTitle() {
  if (game.zen) return t('mahjong.win.quietTitle');
  if (game._outcome === 'record') return t('mahjong.win.titleRecord');
  if (game._outcome === 'first') return t('mahjong.win.titleFirst', { layout: layoutName(game.layoutId) });
  const streak = game._clearStreak ?? 0;
  if (streak > 0 && streak % S.CLEARS_PER_TILE_THEME === 0) {
    // "Three in a row": the tile names' number words, digits above nine.
    const word = NUM_WORDS[streak - 1];
    const run = word ? word.charAt(0).toLocaleUpperCase(blancI18n.formatLocale()) + word.slice(1) : numberFormat.format(streak);
    return t('mahjong.win.titleStreak', { run });
  }
  if (game.dailyKey && game.dailyKey === S.dailyDeal(new Date()).dailyKey) return t('mahjong.win.titleDaily');
  if (!Number.isInteger(game._winTitleIndex)) {
    let last = -1;
    try { last = Number(localStorage.getItem(LAST_WIN_TITLE_KEY) ?? -1); } catch { /* per-session */ }
    const choices = WIN_TITLES.map((_, index) => index).filter((index) => index !== last);
    game._winTitleIndex = choices[Math.floor(Math.random() * choices.length)];
    try { localStorage.setItem(LAST_WIN_TITLE_KEY, String(game._winTitleIndex)); } catch { /* per-session */ }
  }
  return WIN_TITLES[game._winTitleIndex];
}

function showWin({ celebrate = false } = {}) {
  const best = bestForGame();
  const win = document.getElementById('mjWin');
  const isBurst = game.mode === 'tray';
  const isZen = game.zen === true;
  const isManual = isBurst && game.burstRules === E.BURST_RULES.MANUAL;
  const time = formatMs(game.elapsedMs);
  const announcement = isZen
    ? t('mahjong.live.wonZen')
    : isBurst ? t('mahjong.live.wonBurst', { count: game.score, time }) : t('mahjong.live.wonClassic', { time });
  win.dataset.mode = isBurst ? 'burst' : 'classic';
  win.dataset.zen = String(isZen);
  document.getElementById('mjWinTitle').textContent = winTitle();
  document.getElementById('mjWinRules').textContent = t('mahjong.win.rules', {
    mode: modeName(game.mode), rules: rulesName(game.mode, game.burstRules, isZen),
  });
  document.getElementById('mjWinResult').hidden = isZen;
  document.getElementById('mjWinZen').hidden = !isZen;
  renderWinScore(document.getElementById('mjWinScore'), { isBurst, score: game.score, time });
  document.getElementById('mjWinUnit').textContent = isBurst ? t('mahjong.win.points') : t('mahjong.win.clearTime');
  document.getElementById('mjWinTime').textContent = time;
  const record = document.getElementById('mjWinBest');
  record.textContent = game._outcome === 'record'
    ? t('mahjong.win.newRecord')
    : game._outcome === 'first'
      ? t('mahjong.win.firstClear')
      : best
        ? (game.mode === 'classic'
            ? t('mahjong.win.bestTime', { time: formatMs(best.bestTimeMs) })
            : t('mahjong.win.bestScore', { score: numberFormat.format(best.bestScore), time: formatMs(best.bestTimeMs) }))
        : t('mahjong.win.noRecord');
  record.classList.toggle('is-record', game._outcome === 'record' || game._outcome === 'first');
  const dailyLine = document.getElementById('mjWinDaily');
  if (dailyLine) {
    const dailyResult = !isZen && game.dailyKey && recordStore
      ? S.describeDailyResult(recordStore.read(), game.dailyKey, game.mode, formatMs, game.burstRules)
      : null;
    dailyLine.hidden = !dailyResult;
    dailyLine.textContent = dailyResult ? t('mahjong.win.daily', { date: game.dailyKey, result: dailyResult }) : '';
  }
  const stats = document.getElementById('mjWinStats');
  if (stats) {
    stats.hidden = !isBurst || isZen;
    stats.classList.toggle('is-manual', isManual);
  }
  document.getElementById('mjWinAutoStat').hidden = isManual;
  document.getElementById('mjWinCombo').textContent = `×${game.maxCombo || 0}`;
  document.getElementById('mjWinAutoClears').textContent = String(game.autoClears || 0);
  announce(announcement);
  const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const tier = celebrate
    ? FX.celebrationTier({ zen: isZen, outcome: game._outcome || null, reducedMotion, hidden: document.hidden })
    : 'none';
  const clearStreak = game._clearStreak ?? progressStore?.read().clearStreak ?? 0;
  const celebrationStyle = game._celebrationStyle || S.celebrationStyleForStreak(clearStreak);
  playCelebration(tier, celebrationStyle, () => setDialogVisible(win, true));
}

// --- lifecycle ------------------------------------------------------------

let gameId = null;
let gameStore = null;
let recordStore = null;
let prefsStore = null;
let progressStore = null;
let resumeTarget = null;
let duplicateGuard = null;
let duplicateChannel = null;
let activeSharedChallenge = false;
let setupChoice = {
  layoutId: S.dailyDeal(new Date()).layoutId,
  mode: 'tray',
  source: 'daily',
  burstRules: E.BURST_RULES.AUTO,
  zen: false,
};
let setupReturnToWin = false;

function saveAfterMutation() {
  if (!game || !gameStore || !gameId) return false;
  checkpointTimer();
  game.gameId = gameId;
  game.updatedAt = Date.now();
  return gameStore.save(gameId, game);
}

// True once the player has done anything with a board: a move, a selection,
// a parked tile or running time.
function wasTouched(state) {
  return state.elapsedMs > 0 || state.history.length > 0 ||
    state.tray.length > 0 || state.selected !== null;
}

function configureGame(nextGame) {
  invalidateTileAnimations();
  resetHintCycle();
  game = nextGame;
  game.gameId = gameId;
  game.assists ||= { undo: 0, hint: 0, shuffle: 0 };
  // A board keeps the tile set it was dealt in; only saves from before tile
  // sets were pinned take it from the current streak.
  if (!S.TILE_THEMES.includes(game.tileTheme)) {
    game.tileTheme = S.tileThemeForStreak(progressStore?.read().clearStreak ?? 0);
  }
  activeTileTheme = game.tileTheme;
  document.body.dataset.tileTheme = activeTileTheme;
  focusIndex = nearestVisibleIndex(0);
  resetTimer();
  hasStarted = wasTouched(game);
  document.getElementById('mjNotice').hidden = true;
  document.getElementById('mjError').hidden = true;
  document.getElementById('mjRecoveryNotice').hidden = true;
  document.getElementById('mjShareNotice').hidden = true;
  dismissResume();
  setDialogVisible(document.getElementById('mjWin'), false);
  setDialogVisible(document.getElementById('mjRescue'), false);
  renderBoard();
  fitBoard();
  requestAnimationFrame(fitBoard);
  paintTimer();
  checkEndStates();
  if (hasStarted && game.status === 'playing') startTimer();
}

function startGame({
  layoutId,
  mode,
  seed,
  dailyKey = null,
  burstRules = E.BURST_RULES.AUTO,
  zen = false,
}, { soundCue = true, rememberPreferences = true, shared = false } = {}) {
  pauseTimer();
  // Walking away from a board in play ends the streak; replacing a deal
  // nobody has touched yet (a new tab's own deal, a setup change) does not.
  if (game && !E.isWon(game) && wasTouched(game)) progressStore?.reset();
  // Remember the table so the next fresh tab deals the same kind of game.
  if (rememberPreferences) {
    prefsStore?.write({ layoutId, mode, source: dailyKey ? 'daily' : 'random', burstRules });
  }
  try {
    const next = E.createGame({
      seed, layoutId, mode, gameId, dailyKey, burstRules, zen,
      dealId: S.mintGameId(),
      tileTheme: S.tileThemeForStreak(progressStore?.read().clearStreak ?? 0),
    });
    next.gameId = gameId;
    next.dailyKey = dailyKey;
    activeSharedChallenge = shared;
    configureGame(next);
    saveAfterMutation();
    if (soundCue) sound.play('deal');
    announce(t('mahjong.live.ready', { layout: layoutName(layoutId), mode: modeName(mode), rules: rulesName(mode, burstRules, zen) }));
  } catch {
    // Never expected (defensive cap in generateDeal); leave no stale board.
    game = null;
    board.replaceChildren();
    tileButtons.length = 0;
    document.getElementById('mjPairs').textContent = '';
    document.getElementById('mjError').hidden = false;
    return false;
  }
  return true;
}

function startPreferredGame({ soundCue = false } = {}) {
  const prefs = prefsStore ? prefsStore.read() : {
    layoutId: 'turtle', mode: 'tray', source: 'daily', burstRules: E.BURST_RULES.AUTO,
  };
  if (prefs.source === 'daily') {
    return startGame({ ...S.dailyDeal(new Date()), mode: prefs.mode, burstRules: prefs.burstRules }, { soundCue });
  }
  return startGame({
    layoutId: prefs.layoutId,
    mode: prefs.mode,
    seed: randomSeed(),
    burstRules: prefs.burstRules,
  }, { soundCue });
}

// The copy button reads "link copied" for a moment; both labels share one
// grid cell, so the button keeps its width.
let copiedTimer = null;
function showCopied() {
  const button = document.getElementById('mjCopyDeal');
  if (!button) return;
  window.clearTimeout(copiedTimer);
  button.classList.add('is-copied');
  copiedTimer = window.setTimeout(() => button.classList.remove('is-copied'), 1600);
}

async function copyCurrentDeal() {
  if (!game) return false;
  let link;
  try { link = S.buildShareDealUrl(game); } catch {
    announce(t('mahjong.live.copyFailed'));
    return false;
  }
  try {
    await navigator.clipboard.writeText(link);
    announce(t('mahjong.live.copied'));
    showCopied();
    return true;
  } catch {
    announce(t('mahjong.live.linkCopyFailed'));
    return false;
  }
}

// --- continue last game ------------------------------------------------------
// A fresh tab mints a fresh game id, so a half-finished board in a closed tab
// would otherwise be unreachable. Offer it explicitly; never adopt silently.

function dismissResume() {
  resumeTarget = null;
  const notice = document.getElementById('mjResumeNotice');
  if (notice) notice.hidden = true;
}

function offerResume() {
  if (!gameStore) return;
  const candidate = S.resumeCandidate(gameStore.summaries(), { excludeGameId: gameId });
  const notice = document.getElementById('mjResumeNotice');
  const copy = document.getElementById('mjResumeCopy');
  if (!candidate || !notice || !copy) return;
  resumeTarget = candidate.gameId;
  copy.textContent = t('mahjong.notice.resumeDetail', {
    layout: LAYOUT_NAMES[candidate.layoutId] ?? t('mahjong.title'),
    mode: modeName(candidate.mode),
    pairs: t('mahjong.pairsLeft', { count: candidate.pairsLeft }),
  });
  notice.hidden = false;
}

function adoptGame(targetId) {
  if (!gameStore || !S.isValidGameId(targetId)) return false;
  pauseTimer();
  const previousId = gameId;
  const previous = game;
  const adopted = gameStore.load(targetId);
  if (!adopted) {
    dismissResume();
    document.getElementById('mjRecoveryNotice').hidden = false;
    return false;
  }
  const changed = S.forkGameId({ href: location.href, history, uuid: () => targetId });
  gameId = changed.gameId;
  configureGame(adopted);
  // The untouched deal this tab made moments ago would otherwise linger as an
  // orphan save until expiry.
  if (previous && previousId !== gameId && previous.history.length === 0
    && previous.elapsedMs === 0 && previous.tray.length === 0) {
    gameStore.discard(previousId);
  }
  saveAfterMutation();
  disposeDuplicateGuard();
  installDuplicateGuard();
  announce(t('mahjong.live.continuing'));
  return true;
}

document.getElementById('mjResumeContinue')?.addEventListener('click', () => {
  if (resumeTarget) adoptGame(resumeTarget);
});
document.getElementById('mjResumeDismiss')?.addEventListener('click', dismissResume);

function newGameFromControl() {
  const layoutId = game?.layoutId || 'turtle';
  const mode = game?.mode || 'classic';
  return startGame({
    layoutId,
    mode,
    seed: randomSeed(),
    burstRules: game?.burstRules || prefsStore?.read().burstRules || E.BURST_RULES.AUTO,
    zen: game?.zen === true,
  });
}

function playAnotherFromWin() {
  if (!newGameFromControl()) return;
  requestAnimationFrame(() => tileButtons[focusIndex]?.focus({ preventScroll: true }));
}

function paintSetupChoices() {
  if (setupChoice.source === 'daily') setupChoice.layoutId = S.dailyDeal(new Date()).layoutId;
  for (const button of document.querySelectorAll('#mjSetupSheet button[data-layout]')) {
    const selected = button.dataset.layout === setupChoice.layoutId;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
    button.disabled = setupChoice.source === 'daily';
  }
  const layoutHint = document.getElementById('mjLayoutHint');
  if (layoutHint) layoutHint.hidden = setupChoice.source !== 'daily';
  for (const button of document.querySelectorAll('#mjSetupSheet button[data-mode]')) {
    const selected = button.dataset.mode === setupChoice.mode;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  for (const button of document.querySelectorAll('#mjSetupSheet button[data-source]')) {
    const selected = button.dataset.source === setupChoice.source;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  const autoOption = document.getElementById('mjAutoClearOption');
  const autoToggle = document.getElementById('mjAutoClears');
  const zenOption = document.getElementById('mjZenOption');
  const zenToggle = document.getElementById('mjZen');
  const isBurst = setupChoice.mode === 'tray';
  if (autoOption) autoOption.hidden = !isBurst;
  if (autoToggle) autoToggle.checked = setupChoice.burstRules === E.BURST_RULES.AUTO;
  if (zenOption) zenOption.hidden = isBurst;
  if (zenToggle) zenToggle.checked = setupChoice.zen === true;
  const modeDescription = document.getElementById('mjModeDescription');
  if (modeDescription) modeDescription.textContent = setupChoice.mode === 'tray'
    ? t('mahjong.setup.burstDescription')
    : t('mahjong.setup.classicDescription');
  const sourceDescription = document.getElementById('mjSourceDescription');
  if (sourceDescription) {
    if (setupChoice.source === 'daily') {
      const daily = S.dailyDeal(new Date());
      const done = !setupChoice.zen && recordStore
        ? S.describeDailyResult(
            recordStore.read(),
            S.dailyDeal(new Date()).dailyKey,
            setupChoice.mode,
            formatMs,
            setupChoice.burstRules
          )
        : null;
      sourceDescription.textContent = t('mahjong.setup.dailyDescription', {
        date: daily.dailyKey, layout: layoutName(setupChoice.layoutId), result: done || t('mahjong.setup.dailyRotates'),
      });
    } else {
      sourceDescription.textContent = t('mahjong.setup.randomDescription');
    }
  }
}

function openSetup() {
  pauseTimer();
  setupReturnToWin = E.isWon(game);
  if (setupReturnToWin) setDialogVisible(document.getElementById('mjWin'), false);
  const prefs = prefsStore?.read() || { burstRules: E.BURST_RULES.AUTO };
  setupChoice = {
    layoutId: game?.layoutId || 'turtle',
    mode: game?.mode || 'classic',
    source: game?.dailyKey ? 'daily' : 'random',
    burstRules: prefs.burstRules,
    zen: false,
  };
  paintSetupChoices();
  setDialogVisible(document.getElementById('mjSetupSheet'), true);
}

function closeSetup() {
  setDialogVisible(document.getElementById('mjSetupSheet'), false);
  window.clearTimeout(copiedTimer);
  document.getElementById('mjCopyDeal')?.classList.remove('is-copied');
  if (setupReturnToWin && E.isWon(game)) {
    setupReturnToWin = false;
    setDialogVisible(document.getElementById('mjWin'), true);
  } else {
    setupReturnToWin = false;
    document.getElementById('mjSetup')?.focus();
  }
  if (!document.hidden && hasStarted && game?.status === 'playing') startTimer();
}

function startSetupChoice() {
  if (setupChoice.source === 'daily') {
    const daily = S.dailyDeal(new Date());
    startGame({
      ...daily,
      mode: setupChoice.mode,
      burstRules: setupChoice.burstRules,
      zen: setupChoice.zen,
    });
  } else {
    startGame({
      layoutId: setupChoice.layoutId,
      mode: setupChoice.mode,
      seed: randomSeed(),
      burstRules: setupChoice.burstRules,
      zen: setupChoice.zen,
    });
  }
  closeSetup();
}

// --- records sheet -----------------------------------------------------------
// Everything shown here is derived by S.recordsSummary from the local records
// aggregate; this file only maps that view model to DOM.

function paintRecords() {
  if (!recordStore) return;
  const summary = S.recordsSummary(recordStore.read(), {
    today: new Date(),
    layoutIds: S.LAYOUT_IDS,
    currentLayoutId: game?.layoutId || null,
  });
  document.getElementById('mjRecordsCleared').textContent = summary.overview.cleared.toLocaleString(blancI18n.formatLocale());
  document.getElementById('mjRecordsStreak').textContent = String(summary.overview.streak);
  document.getElementById('mjRecordsLongest').textContent = String(summary.overview.longest);
  document.getElementById('mjRecordsDailies').textContent = String(summary.overview.dailies);

  const rows = document.getElementById('mjRecordsRows');
  rows.replaceChildren(...summary.rows.map((row) => {
    const tr = document.createElement('tr');
    if (row.current) tr.setAttribute('aria-current', 'true');
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = layoutName(row.layoutId);
    const classic = document.createElement('td');
    classic.textContent = row.classicBestMs == null ? '—' : formatMs(row.classicBestMs);
    const burst = document.createElement('td');
    burst.className = 'mj-record-variants';
    for (const [label, score, elapsed] of [
      [t('mahjong.rulesName.auto'), row.trayAutoBestScore, row.trayAutoBestMs],
      [t('mahjong.rulesName.manual'), row.trayManualBestScore, row.trayManualBestMs],
    ]) {
      const line = document.createElement('span');
      const name = document.createElement('small');
      name.textContent = label;
      const value = document.createElement('strong');
      value.textContent = score == null ? '—' : `${numberFormat.format(score)} · ${formatMs(elapsed)}`;
      line.append(name, value);
      burst.append(line);
    }
    const cleared = document.createElement('td');
    cleared.textContent = String(row.cleared);
    tr.append(name, classic, burst, cleared);
    return tr;
  }));

  const strip = document.getElementById('mjRecordsDays');
  strip.replaceChildren(...summary.days.map((day) => {
    const cell = document.createElement('i');
    cell.classList.toggle('is-cleared', day.cleared);
    cell.classList.toggle('is-today', day.today);
    return cell;
  }));
  const clearedDays = summary.days.filter((day) => day.cleared);
  strip.setAttribute('aria-label', clearedDays.length
    ? t('mahjong.records.clearedOn', {
      dates: new Intl.ListFormat(blancI18n.formatLocale(), { type: 'conjunction' }).format(clearedDays.map((day) => day.key)),
    })
    : t('mahjong.records.noDailiesLabel'));
  document.getElementById('mjRecordsDaysCaption').textContent = clearedDays.length
    ? t('mahjong.records.clearedCount', { count: clearedDays.length })
    : t('mahjong.records.noDailies');
}

function openRecords() {
  pauseTimer();
  paintRecords();
  setDialogVisible(document.getElementById('mjRecordsSheet'), true);
}

function closeRecords() {
  setDialogVisible(document.getElementById('mjRecordsSheet'), false);
  document.getElementById('mjRecords')?.focus();
  if (!document.hidden && hasStarted && game?.status === 'playing') startTimer();
}

document.getElementById('mjRecords')?.addEventListener('click', openRecords);
document.getElementById('mjRecordsClose')?.addEventListener('click', closeRecords);
document.getElementById('mjRecordsScrim')?.addEventListener('click', closeRecords);

for (const button of document.querySelectorAll('#mjSetupSheet button[data-layout]')) {
  button.addEventListener('click', () => {
    if (setupChoice.source === 'daily') return;
    setupChoice.layoutId = button.dataset.layout;
    paintSetupChoices();
  });
}
for (const button of document.querySelectorAll('#mjSetupSheet button[data-mode]')) {
  button.addEventListener('click', () => {
    setupChoice.mode = button.dataset.mode;
    if (setupChoice.mode === 'tray') setupChoice.zen = false;
    paintSetupChoices();
  });
}
for (const button of document.querySelectorAll('#mjSetupSheet button[data-source]')) {
  button.addEventListener('click', () => {
    setupChoice.source = button.dataset.source;
    if (setupChoice.source === 'daily') setupChoice.layoutId = S.dailyDeal(new Date()).layoutId;
    paintSetupChoices();
  });
}

document.getElementById('mjAutoClears')?.addEventListener('change', (event) => {
  setupChoice.burstRules = event.currentTarget.checked
    ? E.BURST_RULES.AUTO
    : E.BURST_RULES.MANUAL;
  prefsStore?.write({ ...(prefsStore.read()), burstRules: setupChoice.burstRules });
  paintSetupChoices();
});
document.getElementById('mjZen')?.addEventListener('change', (event) => {
  setupChoice.zen = event.currentTarget.checked;
  paintSetupChoices();
});

document.getElementById('mjSetup')?.addEventListener('click', openSetup);
document.getElementById('mjSetupClose')?.addEventListener('click', closeSetup);
document.getElementById('mjSetupScrim')?.addEventListener('click', closeSetup);
document.getElementById('mjStart')?.addEventListener('click', startSetupChoice);
document.getElementById('mjCopyDeal')?.addEventListener('click', copyCurrentDeal);
document.getElementById('mjNew').addEventListener('click', newGameFromControl);
document.getElementById('mjNoticeNew').addEventListener('click', newGameFromControl);
document.getElementById('mjWinNew').addEventListener('click', playAnotherFromWin);
document.getElementById('mjWinBoards')?.addEventListener('click', openSetup);
document.getElementById('mjErrorNew').addEventListener('click', newGameFromControl);
document.getElementById('mjRescueRestart')?.addEventListener('click', () => {
  if (!game) return;
  const started = startGame({
    layoutId: game.layoutId,
    mode: game.mode,
    seed: game.seed,
    dailyKey: game.dailyKey,
    burstRules: game.burstRules,
    zen: game.zen,
  }, { rememberPreferences: !activeSharedChallenge, shared: activeSharedChallenge });
  if (started) requestAnimationFrame(() => tileButtons[focusIndex]?.focus({ preventScroll: true }));
});

function installDuplicateGuard() {
  if (duplicateGuard || typeof BroadcastChannel !== 'function') return;
  duplicateChannel = new BroadcastChannel('blanc-mahjong-v3-live');
  duplicateGuard = S.createDuplicateGuard({
    channel: duplicateChannel,
    gameId,
    onFork: ({ from, to }) => {
      pauseTimer();
      // Never write the duplicate's in-memory state back over the original
      // id during the fork handshake. Preserve its current moves directly
      // under the new id; fall back to the validated shared save only when
      // this renderer has not configured a game yet.
      let forked = null;
      if (game) {
        const payload = E.serializeGame(game);
        payload.gameId = to;
        forked = E.restoreGame(payload);
        if (forked) gameStore.save(to, forked);
      }
      if (!forked) forked = gameStore.forkSavedGame(from, to);
      const changed = S.forkGameId({ href: location.href, history, uuid: () => to });
      gameId = changed.gameId;
      if (forked) game = forked;
      if (!game) return;
      game.gameId = gameId;
      saveAfterMutation();
      renderBoard();
      fitBoard();
      announce(t('mahjong.live.duplicated'));
      if (hasStarted && game.status === 'playing') startTimer();
    },
  });
}

function disposeDuplicateGuard() {
  duplicateGuard?.dispose();
  duplicateChannel?.close();
  duplicateGuard = null;
  duplicateChannel = null;
}

function bootstrap() {
  const shared = S.parseShareDeal(location.href);
  const identity = S.ensureGameId({ href: location.href, history });
  gameId = identity.gameId;
  gameStore = S.createGameStore({ storage: localStorage, engine: E });
  recordStore = S.createRecordStore({ storage: localStorage });
  prefsStore = S.createPrefsStore({ storage: localStorage });
  // The stronger free-tile highlight was removed; drop its saved choice.
  try { localStorage.removeItem('mahjong.free-highlight'); } catch { /* per-session */ }
  progressStore = S.createProgressStore({ storage: localStorage });
  recordStore.migrateLegacy();

  let hadSave = false;
  try { hadSave = localStorage.getItem(S.gameStorageKey(gameId)) !== null; } catch { /* unavailable */ }
  gameStore.cleanup();
  const restored = gameStore.load(gameId);
  if (restored) {
    // ensureGameId adds an internal-only parameter to a copied deal. Strip
    // exactly that validated id when recognizing a resumed shared challenge;
    // public share parsing remains strict and still rejects arbitrary extras.
    let restoredShare = shared;
    try {
      const resumedUrl = new URL(location.href);
      if (resumedUrl.searchParams.get(S.GAME_ID_PARAM) === gameId) {
        resumedUrl.searchParams.delete(S.GAME_ID_PARAM);
        restoredShare = S.parseShareDeal(resumedUrl);
      }
    } catch { /* keep the strict parse result */ }
    activeSharedChallenge = restoredShare.status === 'valid'
      && restored.layoutId === restoredShare.deal.layoutId
      && restored.seed === restoredShare.deal.seed
      && restored.mode === restoredShare.deal.mode
      && restored.burstRules === restoredShare.deal.burstRules
      && restored.zen === restoredShare.deal.zen;
    configureGame(restored);
    announce(t('mahjong.live.restored'));
  } else if (shared.status === 'valid') {
    startGame(shared.deal, { soundCue: false, rememberPreferences: false, shared: true });
    announce(t('mahjong.live.sharedReady'));
  } else {
    startPreferredGame();
    if (shared.status === 'invalid') {
      document.getElementById('mjShareNotice').hidden = false;
      announce(t('mahjong.live.shareInvalid'));
    } else if (hadSave) {
      document.getElementById('mjRecoveryNotice').hidden = false;
    } else {
      offerResume();
    }
  }
  installDuplicateGuard();
}

document.addEventListener('visibilitychange', () => {
  if (!game) return;
  if (document.hidden) {
    pauseTimer();
    saveAfterMutation();
  } else if (hasStarted && game.status === 'playing') {
    startTimer();
  }
});

window.addEventListener('pagehide', (event) => {
  pauseTimer();
  saveAfterMutation();
  if (!event.persisted) disposeDuplicateGuard();
});

window.addEventListener('pageshow', (event) => {
  if (event.persisted) installDuplicateGuard();
  if (!document.hidden && hasStarted && game?.status === 'playing') startTimer();
});

// The page's static text is applied on DOMContentLoaded, after this script
// runs. Start then, so the game's own writes (names, counts, the sound
// toggle) land after it rather than being reset by it.
function start() {
  paintSoundButton();
  bootstrap();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
