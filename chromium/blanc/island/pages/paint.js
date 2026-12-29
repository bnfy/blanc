// Blanc 2.0 (Chromium fork) — Blanc Canvas v2 studio controller.
// Wires Paint Studio (11 tools, 48 patterns, 84 stamps, Stamp Maker, 8 Coloring
// Book pages, 9 Clear Wipes, Gallery), 15-Voice Music Composer (scrolling staff,
// WAV export), and Flipbook Animation & Motion-Path Theater (GIF/WebM export).
(() => {
  'use strict';

  const { t } = window.blancI18n;
  // A built-in catalog item's name in the interface language; custom stamps
  // keep the name they were given.
  function catalogName(group, item) {
    const key = `paint.catalog.${group}.${item.id}`;
    const text = t(key);
    return text === key ? (item.name || item.label || '') : text;
  }
  const T = window.PaintTools;
  const Stamps = window.PaintStamps;
  const Fx = window.PaintFx;
  const StateMod = window.PaintState;
  const MusicMod = window.PaintMusic;
  const AnimMod = window.PaintAnim;
  const SwatMod = window.PaintSwat;
  const Sound = window.PaintSound;
  const CanvasMod = window.PaintCanvas;

  const isPrivate = new URLSearchParams(window.location.search).has('private');
  if (isPrivate) {
    document.documentElement.dataset.theme = 'private';
    const back = document.getElementById('ptBackLink');
    if (back) back.href = 'blanc://newtab/?private=1';
  }

  const prefersReducedMotion = () =>
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const PREFS_KEY = 'paint.prefs.v1';
  function readPrefs() {
    if (isPrivate) return {};
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch { return {}; }
  }
  function writePrefs(next) {
    if (isPrivate) return;
    try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch {}
  }

  const store = StateMod.createPaintState({ isPrivate });
  const savedPrefs = readPrefs();

  let customStamps = [];
  let activeStampCategory = 'nature';
  let pendingTextPos = null;
  let autosaveTimer = null;

  const state = {
    tool: 'brush',
    color: T.CURATED_PALETTE[3],
    patternId: null, // null = solid pigment; string = one of 48 pattern ids
    size: 14,
    opacity: 1,
    sprayDensity: 'medium',
    shapeKind: 'rect',
    shapeFill: 'outline',
    activeStamp: Stamps.BUILTIN_STAMPS[0],
    stampSize: 56,
    stampRotation: 0,
    stampTrail: true,
    fingerDraws: savedPrefs.fingerDraws !== false,
    handed: savedPrefs.handed === 'left' ? 'left' : 'right',
    zen: false,
  };

  // --- DOM references ------------------------------------------------------
  const appEl = document.getElementById('ptApp');
  const stageEl = document.getElementById('ptStage');
  const frameEl = document.getElementById('ptCanvasFrame');
  const docCanvas = document.getElementById('ptDocCanvas');
  const lineArtCanvas = document.getElementById('ptLineArtCanvas');
  const liveCanvas = document.getElementById('ptLiveCanvas');
  const cursorEl = document.getElementById('ptCursor');
  const loupeEl = document.getElementById('ptLoupe');
  const loupeCanvas = document.getElementById('ptLoupeCanvas');
  const statusEl = document.getElementById('ptLiveStatus');

  const modeSmoothBtn = document.getElementById('ptModeSmooth');
  const modePixelBtn = document.getElementById('ptModePixel');
  const zoomFitBtn = document.getElementById('ptZoomFit');
  const galleryBtn = document.getElementById('ptGalleryBtn');
  const exportBtn = document.getElementById('ptExport');
  const zenBtn = document.getElementById('ptZen');
  const zenExitBtn = document.getElementById('ptZenExit');

  const toolButtons = [...document.querySelectorAll('[data-tool]')];
  const coloringBtn = document.getElementById('ptColoringBtn');
  const undoBtn = document.getElementById('ptUndo');
  const redoBtn = document.getElementById('ptRedo');
  const clearBtn = document.getElementById('ptClear');

  const swatchesEl = document.getElementById('ptSwatches');
  const customColorInput = document.getElementById('ptCustomColor');
  const quickPatternsEl = document.getElementById('ptQuickPatterns');
  const patternSolidBtn = document.getElementById('ptPatternSolid');
  const patternAllBtn = document.getElementById('ptPatternAllBtn');
  const allPatternsGrid = document.getElementById('ptAllPatternsGrid');

  const toolOptionsEl = document.getElementById('ptToolOptions');
  const optSpray = document.getElementById('ptOptSpray');
  const optShape = document.getElementById('ptOptShape');
  const optStamp = document.getElementById('ptOptStamp');
  const optSelect = document.getElementById('ptOptSelect');

  const stampSizeInput = document.getElementById('ptStampSize');
  const stampSizeVal = document.getElementById('ptStampSizeVal');
  const stampRotInput = document.getElementById('ptStampRot');
  const stampRotVal = document.getElementById('ptStampRotVal');
  const openStampsAgainBtn = document.getElementById('ptOpenStampsAgain');

  const selButtons = {
    flipH: document.getElementById('ptSelFlipH'),
    flipV: document.getElementById('ptSelFlipV'),
    rot: document.getElementById('ptSelRot'),
    dup: document.getElementById('ptSelDup'),
    stamp: document.getElementById('ptSelStamp'),
    del: document.getElementById('ptSelDel'),
  };

  const sizeInput = document.getElementById('ptSize');
  const sizeValue = document.getElementById('ptSizeValue');
  const opacityInput = document.getElementById('ptOpacity');
  const opacityValue = document.getElementById('ptOpacityValue');
  const fingerToggleBtn = document.getElementById('ptFingerToggle');
  const fingerLabelEl = document.getElementById('ptFingerLabel');
  const flipRailsBtn = document.getElementById('ptFlipRails');
  const soundBtn = document.getElementById('ptSound');

  const textBoxEl = document.getElementById('ptTextBox');
  const textInput = document.getElementById('ptTextInput');
  const textFontSelect = document.getElementById('ptTextFont');
  const textPlaceBtn = document.getElementById('ptTextPlace');
  const textCancelBtn = document.getElementById('ptTextCancel');

  const stampPopover = document.getElementById('ptStampPopover');
  const coloringPopover = document.getElementById('ptColoringPopover');
  const wipesPopover = document.getElementById('ptWipesPopover');
  const patternsPopover = document.getElementById('ptPatternsPopover');
  const songsPopover = document.getElementById('ptSongsPopover');
  const galleryModal = document.getElementById('ptGalleryModal');

  const tabStampsBtn = document.getElementById('ptTabStamps');
  const tabMakerBtn = document.getElementById('ptTabMaker');
  const stampLibraryView = document.getElementById('ptStampLibraryView');
  const stampMakerView = document.getElementById('ptStampMakerView');
  const stampCatsEl = document.getElementById('ptStampCats');
  const stampGridEl = document.getElementById('ptStampGrid');

  const makerCanvas = document.getElementById('ptMakerCanvas');
  const makerPreview = document.getElementById('ptMakerPreview');
  const makerColorsEl = document.getElementById('ptMakerColors');
  const makerMirrorHBtn = document.getElementById('ptMakerMirrorH');
  const makerMirrorVBtn = document.getElementById('ptMakerMirrorV');
  const makerEraseBtn = document.getElementById('ptMakerErase');
  const makerClearBtn = document.getElementById('ptMakerClear');
  const makerSaveBtn = document.getElementById('ptMakerSave');

  const coloringGridEl = document.getElementById('ptColoringGrid');
  const coloringClearBtn = document.getElementById('ptColoringClear');
  const wipesGridEl = document.getElementById('ptWipesGrid');

  const saveToGalleryBtn = document.getElementById('ptSaveToGallery');
  const exportProjectBtn = document.getElementById('ptExportProject');
  const importProjectInput = document.getElementById('ptImportProject');
  document.getElementById('ptOpenProject').addEventListener('click', () => importProjectInput.click());
  const galleryGridEl = document.getElementById('ptGalleryGrid');
  const galleryEmptyEl = document.getElementById('ptGalleryEmpty');
  const galleryPrivateNoteEl = document.getElementById('ptGalleryPrivateNote');

  let dogTimer = null;
  let dogIdleTimer = null;

  function announce(message) {
    if (!statusEl) return;
    statusEl.textContent = '';
    requestAnimationFrame(() => { statusEl.textContent = message; });
  }

  // The same tabs, sliders and buttons stay wired across breakpoints.
  const compact = matchMedia('(max-width: 1099px)');
  const split = matchMedia('(max-width: 860px)');
  const switchBtn = document.getElementById('ptSwitch');
  const studios = document.getElementById('ptStudios');
  const moreBtn = document.getElementById('ptMore');
  const extraActions = document.getElementById('ptExtraActions');
  const tray = document.getElementById('ptPaletteTray');
  const colorBtn = document.getElementById('ptColorBtn');
  const optionsBtn = document.getElementById('ptOptionsBtn');
  const sizeField = sizeInput.closest('.pt-slider-field');
  const tip = document.getElementById('ptTip');
  const shortcuts = { pen: 'P', brush: 'B', spray: 'A', bucket: 'G', shape: 'U',
    stamp: 'S', select: 'M', text: 'T', eyedropper: 'I', eraser: 'E' };
  let panel = null;
  let opener = null;

  function layoutStudio() {
    closeAllPopovers();
    studios.hidden = compact.matches;
    studios.setAttribute('role', compact.matches ? 'menu' : 'tablist');
    extraActions.hidden = split.matches;
    tray.hidden = split.matches;
    const holder = document.getElementById(split.matches ? 'ptQuickSize' : 'ptSliders');
    holder.prepend(sizeField);
    for (const btn of studioBtns) {
      btn.setAttribute('role', compact.matches ? 'menuitemradio' : 'tab');
      btn.removeAttribute(compact.matches ? 'aria-selected' : 'aria-checked');
    }
    syncStudioTabs();
  }

  function syncStudioTabs() {
    for (const btn of studioBtns) {
      const selected = btn.dataset.studio === activeStudio;
      btn.classList.toggle('selected', selected);
      btn.setAttribute(compact.matches ? 'aria-checked' : 'aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
      if (selected) document.getElementById('ptCurrentStudio').textContent = btn.textContent;
    }
  }

  // Keep the whole panel on screen, including after the stamp library or songs load.
  function positionPanel() {
    if (!panel || panel === galleryModal) return;
    const anchor = opener.getBoundingClientRect();
    const { width, height } = panel.getBoundingClientRect();
    const gap = 10;
    const side = opener.closest('.pt-tool-rail, .pt-palette-tray');
    const x = side ? (anchor.left < innerWidth / 2 ? anchor.right + gap : anchor.left - width - gap)
      : anchor.left + (anchor.width - width) / 2;
    const y = side ? anchor.top : (anchor.bottom + height + gap <= innerHeight ? anchor.bottom + gap : anchor.top - height - gap);
    panel.style.left = Math.max(gap, Math.min(x, innerWidth - width - gap)) + 'px';
    panel.style.top = Math.max(gap, Math.min(y, innerHeight - height - gap)) + 'px';
  }
  const panelObserver = new ResizeObserver(positionPanel);
  window.addEventListener('resize', positionPanel);
  document.getElementById('ptToolRail').addEventListener('scroll', positionPanel, true);
  tray.addEventListener('scroll', positionPanel);

  function closeAllPopovers(restore = true) {
    if (!panel) return;
    panelObserver.disconnect();
    panel.hidden = true;
    panel.classList.remove('pt-floating');
    panel.style.removeProperty('left');
    panel.style.removeProperty('top');
    opener.setAttribute('aria-expanded', 'false');
    coloringBtn.setAttribute('aria-pressed', 'false');
    const target = opener;
    panel = opener = null;
    if (restore) target.focus({ preventScroll: true });
  }

  function togglePopover(el, trigger = document.activeElement) {
    if (panel === el) {
      closeAllPopovers();
      return false;
    }
    // A picker launched inside the compact tray replaces it. Return to the
    // tray's visible launcher when the picker closes.
    const parentTrigger = panel?.contains(trigger) ? opener : null;
    closeAllPopovers(false);
    panel = el;
    const selector = '[aria-controls="' + el.id + '"]';
    opener = parentTrigger || (trigger.matches(selector) ? trigger : document.querySelector(selector) || trigger);
    opener.setAttribute('aria-expanded', 'true');
    panel.hidden = false;
    if (panel !== galleryModal) {
      panel.classList.add('pt-floating');
      panelObserver.observe(panel);
      positionPanel();
    }
    coloringBtn.setAttribute('aria-pressed', String(panel === coloringPopover));
    const first = panel === studios ? panel.querySelector('.selected') :
      panel.querySelector('button:not(:disabled)');
    first?.focus({ preventScroll: true });
    return true;
  }

  switchBtn.addEventListener('click', () => togglePopover(studios, switchBtn));
  moreBtn.addEventListener('click', () => togglePopover(extraActions, moreBtn));
  extraActions.addEventListener('click', () => { if (panel === extraActions) closeAllPopovers(); });
  function showTray(view) {
    tray.dataset.view = view;
    for (const tab of tray.querySelectorAll('[data-tray]')) {
      const selected = tab.dataset.tray === view;
      tab.classList.toggle('selected', selected);
      tab.setAttribute('aria-pressed', String(selected));
    }
    tray.scrollTop = 0;
  }
  for (const tab of tray.querySelectorAll('[data-tray]')) {
    tab.addEventListener('click', () => showTray(tab.dataset.tray));
  }
  for (const btn of [colorBtn, optionsBtn]) {
    btn.addEventListener('click', () => {
      showTray(btn === colorBtn ? 'palette' : 'options');
      if (togglePopover(tray, btn)) tray.querySelector('.pt-tab-btn.selected').focus();
    });
  }

  document.addEventListener('pointerdown', (event) => {
    if (!panel || panel.contains(event.target) || opener.contains(event.target)) return;
    closeAllPopovers(false);
    // The tap dismissing a picker must not ink the paper or add a note.
    if (event.target.closest('.pt-stage, .pt-music-canvas')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  document.addEventListener('keydown', (event) => {
    if (!panel) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeAllPopovers();
    } else if (event.key === 'Tab') {
      const controls = [...panel.querySelectorAll('button:not(:disabled),input,select,[tabindex]')]
        .filter(el => el.tabIndex >= 0 && el.getClientRects().length);
      const end = event.shiftKey ? controls[0] : controls.at(-1);
      if (document.activeElement === end || !panel.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
      }
    }
  }, true);

  // A shared tooltip lives outside clipped rails and follows keyboard focus too.
  const keys = { ptColoringBtn: 'C', ptZen: 'F', ptZoomFit: '0', ptModeSmooth: 'X', ptModePixel: 'X' };
  for (const btn of toolButtons) btn.setAttribute('aria-keyshortcuts', shortcuts[btn.dataset.tool]);
  let tipTimer;
  function hideTip() {
    clearTimeout(tipTimer);
    tip.hidden = true;
  }
  function showTip(event) {
    const btn = event.target.closest('button[aria-label], button[data-tooltip]');
    if (!btn || event.pointerType === 'touch' || btn.contains(event.relatedTarget)) return;
    if (event.type === 'focusin' && !btn.matches(':focus-visible')) return;
    hideTip();
    tipTimer = setTimeout(() => {
      if (!btn.getClientRects().length) return;
      const accelerators = btn.getAttribute('aria-keyshortcuts')?.split(' ');
      const key = keys[btn.id] || shortcuts[btn.dataset.tool] ||
        accelerators?.[navigator.platform.startsWith('Mac') ? 0 : 1];
      const label = btn.dataset.tooltip || btn.getAttribute('aria-label');
      tip.textContent = key ? label + '  ·  ' + key : label;
      tip.hidden = false;
      const r = btn.getBoundingClientRect();
      const y = r.bottom + tip.offsetHeight + 8 < innerHeight ? r.bottom + 6 : r.top - tip.offsetHeight - 6;
      tip.style.top = Math.max(4, y) + 'px';
      tip.style.left = Math.max(4, Math.min(innerWidth - tip.offsetWidth - 4, r.left + (r.width - tip.offsetWidth) / 2)) + 'px';
    }, event.type === 'focusin' ? 150 : 430);
  }
  document.addEventListener('pointerover', showTip);
  document.addEventListener('focusin', showTip);
  for (const type of ['pointerout', 'focusout', 'pointerdown', 'keydown', 'scroll']) {
    document.addEventListener(type, hideTip, true);
  }

  function scheduleDogRest() {
    clearTimeout(dogIdleTimer);
    dogIdleTimer = setTimeout(() => {
      if (undoBtn.dataset.dogState === 'idle') undoBtn.dataset.dogState = 'rest';
    }, 25000);
  }

  function animateDog(kind) {
    clearTimeout(dogTimer);
    undoBtn.dataset.dogState = 'idle';
    void undoBtn.offsetWidth;
    undoBtn.dataset.dogState = kind;
    dogTimer = setTimeout(() => {
      undoBtn.dataset.dogState = 'idle';
      scheduleDogRest();
    }, 340);
  }

  function persistPrefs() {
    writePrefs({ fingerDraws: state.fingerDraws, handed: state.handed });
  }

  // Set once the person changes the picture, so the saved draft restored at
  // startup never paints over work begun while it was still loading.
  let pictureChanged = false;

  function saveDraftNow() {
    autosaveTimer = null;
    store.saveDraft(canvas.getMode(), {
      dataUrl: canvas.snapshotDataUrl(),
      coloringId: canvas.getColoringPageId(),
    }).catch(() => {});
  }

  function scheduleAutosave() {
    pictureChanged = true;
    if (isPrivate) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(saveDraftNow, 1400);
  }

  // Closing or hiding the tab writes a pending draft at once instead of
  // dropping the last strokes with the timer.
  function flushAutosave() {
    if (!autosaveTimer) return;
    clearTimeout(autosaveTimer);
    saveDraftNow();
  }
  window.addEventListener('pagehide', flushAutosave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAutosave();
  });

  function syncContextualOptions() {
    const groups = [
      [optSpray, state.tool === 'spray'],
      [optShape, state.tool === 'shape'],
      [optStamp, state.tool === 'stamp'],
      [optSelect, state.tool === 'select'],
    ];
    let any = false;
    for (const [el, show] of groups) {
      el.hidden = !show;
      if (show) any = true;
    }
    toolOptionsEl.hidden = !any;
    // Stamps have their own size and angle. Retain the brush settings for
    // when the user switches back, even if the rails move in Split View.
    sizeField.hidden = state.tool === 'stamp';
    previewPigment();
    if (!split.matches && any) tray.scrollTop = 0;
  }

  function syncToolButtons() {
    for (const btn of toolButtons) {
      const active = btn.dataset.tool === state.tool;
      btn.classList.toggle('selected', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (active) document.getElementById('ptToolName').textContent = btn.getAttribute('aria-label');
    }
    syncContextualOptions();
    optionsBtn.classList.toggle('selected', !toolOptionsEl.hidden);
  }

  function selectTool(tool, { silent = false, openDrawer = false } = {}) {
    const valid = ['pen', 'brush', 'spray', 'bucket', 'shape', 'stamp', 'select', 'text', 'eyedropper', 'eraser'];
    if (!valid.includes(tool)) return;
    if (state.tool === 'select' && tool !== 'select') canvas.commitSelection();
    textBoxEl.hidden = true;
    state.tool = tool;
    syncToolButtons();
    if (tool === 'stamp' && openDrawer) {
      if (stampPopover.hidden && togglePopover(stampPopover)) showStampTab('stamps');
    } else if (tool !== 'stamp' && panel === stampPopover) {
      closeAllPopovers();
    }
    if (!silent) Sound.play('toolPick');
  }

  function syncSwatches() {
    const activeHex = state.color.toLowerCase();
    customColorInput.value = activeHex;
    previewPigment();
    colorBtn.style.setProperty('--swatch-color', activeHex);
    for (const btn of swatchesEl.querySelectorAll('.pt-swatch')) {
      btn.setAttribute('aria-checked', btn.dataset.color === activeHex ? 'true' : 'false');
    }
  }

  function patternFor(ctx, patternId, color) {
    const meta = T.PATTERNS.find((p) => p.id === patternId);
    const tile = T.buildPatternTileData(patternId, color, meta?.tile || 16);
    const off = document.createElement('canvas');
    off.width = tile.width;
    off.height = tile.height;
    off.getContext('2d').putImageData(new ImageData(tile.data, tile.width, tile.height), 0, 0);
    return ctx.createPattern(off, 'repeat') || color;
  }

  function renderPatternTile(canvasEl, patternId, color) {
    const ctx = canvasEl.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = patternFor(ctx, patternId, color);
    ctx.fillRect(0, 0, canvasEl.width, canvasEl.height);
  }

  // A pigment sample on its own paper. Never draw into the document or its
  // live stroke layer, which can already be in use by a pen.
  const sample = document.getElementById('ptStrokeSample');
  const brushSampleHeight = sample.height;
  function previewPigment() {
    // Give the stamp a taller backing store so it stays sharp when rotated.
    const height = state.tool === 'stamp' ? 144 : brushSampleHeight;
    if (sample.height !== height) sample.height = height;
    const ctx = sample.getContext('2d');
    ctx.clearRect(0, 0, sample.width, sample.height);
    if (state.tool === 'stamp') {
      Stamps.renderStamp(ctx, state.activeStamp, sample.width / 2, sample.height / 2, {
        size: 56 + state.stampSize * .28,
        rotationDeg: state.stampRotation,
        color: state.color,
        opacity: state.opacity,
      });
      return;
    }
    ctx.strokeStyle = state.patternId ? patternFor(ctx, state.patternId, state.color) : state.color;
    ctx.globalAlpha = state.opacity;
    ctx.lineCap = 'round';
    ctx.lineWidth = state.size;
    ctx.beginPath();
    ctx.moveTo(26, 50);
    ctx.bezierCurveTo(94, -24, 125, 104, 214, 26);
    ctx.stroke();
  }

  function syncPatternButtons() {
    const isSolid = !state.patternId;
    patternSolidBtn.classList.toggle('selected', isSolid);
    patternSolidBtn.setAttribute('aria-pressed', isSolid ? 'true' : 'false');
    for (const btn of document.querySelectorAll('.pt-pat-btn')) {
      const active = btn.dataset.pattern === state.patternId;
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
    }
  }

  function refreshPatternPreviews() {
    for (const btn of document.querySelectorAll('.pt-pat-btn')) {
      const c = btn.querySelector('canvas');
      if (c) renderPatternTile(c, btn.dataset.pattern, state.color);
    }
  }

  function selectColor(hex, { silent = false } = {}) {
    if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return;
    state.color = hex.toLowerCase();
    if (state.tool === 'eraser' || state.tool === 'eyedropper') {
      selectTool('brush', { silent: true });
    }
    syncSwatches();
    refreshPatternPreviews();
    if (!stampPopover.hidden && !stampLibraryView.hidden) renderStampGrid();
    if (!silent) Sound.play('swatchPick');
  }

  function selectPattern(patternId, { silent = false } = {}) {
    state.patternId = patternId || null;
    syncPatternButtons();
    previewPigment();
    if (!silent) Sound.play('patternPick');
  }

  function renderSwatches() {
    swatchesEl.textContent = '';
    T.CURATED_PALETTE.forEach((hex, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pt-swatch';
      btn.setAttribute('role', 'radio');
      btn.dataset.color = hex.toLowerCase();
      btn.style.setProperty('--swatch-color', hex);
      btn.setAttribute('aria-label', t('paint.tray.swatchIndex', { index: index + 1 }));
      btn.setAttribute('aria-checked', hex.toLowerCase() === state.color ? 'true' : 'false');
      btn.addEventListener('click', () => selectColor(hex));
      swatchesEl.appendChild(btn);
    });
  }

  function makePatternButton(pat) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pt-pat-btn';
    btn.setAttribute('role', 'radio');
    btn.dataset.pattern = pat.id;
    btn.setAttribute('aria-label', catalogName('pattern', pat));
    btn.setAttribute('aria-checked', state.patternId === pat.id ? 'true' : 'false');
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    renderPatternTile(c, pat.id, state.color);
    btn.appendChild(c);
    btn.addEventListener('click', () => {
      selectPattern(pat.id);
      if (panel === patternsPopover) closeAllPopovers();
    });
    return btn;
  }

  function renderPatterns() {
    quickPatternsEl.textContent = '';
    for (const pat of T.PATTERNS.slice(0, 8)) quickPatternsEl.appendChild(makePatternButton(pat));
    allPatternsGrid.textContent = '';
    for (const pat of T.PATTERNS) allPatternsGrid.appendChild(makePatternButton(pat));
  }

  // --- Stamp Library & 16x16 Custom Stamp Maker ----------------------------
  function renderStampCategories() {
    stampCatsEl.textContent = '';
    const cats = [
      ...(customStamps.length ? [{ id: 'custom', label: t('paint.stamp.customCat') }] : []),
      ...Stamps.STAMP_CATEGORIES,
    ];
    if (!cats.some((c) => c.id === activeStampCategory)) activeStampCategory = cats[0].id;
    for (const cat of cats) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pt-chip-btn';
      btn.classList.toggle('selected', cat.id === activeStampCategory);
      btn.textContent = cat.id === 'custom' ? cat.label : catalogName('category', cat);
      btn.addEventListener('click', () => {
        activeStampCategory = cat.id;
        renderStampCategories();
        renderStampGrid();
      });
      stampCatsEl.appendChild(btn);
    }
  }

  function renderStampGrid() {
    stampGridEl.textContent = '';
    const list = activeStampCategory === 'custom'
      ? customStamps
      : Stamps.BUILTIN_STAMPS.filter((s) => s.category === activeStampCategory);
    for (const stamp of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pt-stamp-tile';
      btn.classList.toggle('selected', state.activeStamp?.id === stamp.id);
      const stampName = activeStampCategory === 'custom' ? stamp.name : catalogName('stamp', stamp);
      btn.setAttribute('aria-label', stampName);
      const c = document.createElement('canvas');
      // Tiles fit within 64 CSS pixels. Render the paths at 3x, including
      // when a window moves between displays. Custom stamps get 9px per cell.
      c.width = c.height = 192;
      Stamps.renderStamp(c.getContext('2d'), stamp, 96, 96, { size: 144, color: state.color });
      btn.appendChild(c);
      btn.addEventListener('click', () => {
        state.activeStamp = stamp;
        selectTool('stamp', { silent: true });
        renderStampGrid();
        if (panel === stampPopover) closeAllPopovers();
        Sound.play('stamp');
      });
      stampGridEl.appendChild(btn);
    }
  }

  const makerGrid = Stamps.createStampGrid(16);
  let makerColor = T.CURATED_PALETTE[3];
  let makerMirrorH = false;
  let makerMirrorV = false;
  let makerEraser = false;
  let makerDrawing = false;

  function renderMakerCanvas() {
    const ctx = makerCanvas.getContext('2d');
    const w = makerCanvas.width;
    const h = makerCanvas.height;
    const cell = w / 16;
    const pixels = makerGrid.getPixels();

    ctx.clearRect(0, 0, w, h);
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        ctx.fillStyle = ((x + y) & 1) ? '#f7f1e3' : '#fffdf9';
        ctx.fillRect(x * cell, y * cell, cell, cell);
        const hex = pixels[y * 16 + x];
        if (hex) {
          ctx.fillStyle = hex;
          ctx.fillRect(x * cell, y * cell, cell, cell);
        }
      }
    }
    ctx.strokeStyle = 'rgba(18, 16, 11, 0.1)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 16; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * cell + 0.5, 0); ctx.lineTo(i * cell + 0.5, h);
      ctx.moveTo(0, i * cell + 0.5); ctx.lineTo(w, i * cell + 0.5);
      ctx.stroke();
    }
    if (makerMirrorH) {
      ctx.strokeStyle = 'rgba(128, 93, 40, 0.55)';
      ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.stroke();
    }
    if (makerMirrorV) {
      ctx.strokeStyle = 'rgba(128, 93, 40, 0.55)';
      ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    }

    const pctx = makerPreview.getContext('2d');
    pctx.clearRect(0, 0, makerPreview.width, makerPreview.height);
    Stamps.renderStamp(pctx, { kind: 'custom', gridSize: 16, pixels }, 96, 96, { size: 160 });
  }

  function paintMakerAt(event, eraseOverride = false) {
    const rect = makerCanvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * 16);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * 16);
    const val = (eraseOverride || makerEraser) ? null : makerColor;
    makerGrid.setPixel(x, y, val, { mirrorH: makerMirrorH, mirrorV: makerMirrorV });
    renderMakerCanvas();
  }

  makerCanvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    makerCanvas.setPointerCapture(e.pointerId);
    makerDrawing = true;
    paintMakerAt(e, e.button === 2);
  });
  makerCanvas.addEventListener('pointermove', (e) => {
    if (!makerDrawing) return;
    paintMakerAt(e, (e.buttons & 2) !== 0);
  });
  makerCanvas.addEventListener('pointerup', () => { makerDrawing = false; });
  makerCanvas.addEventListener('pointercancel', () => { makerDrawing = false; });
  makerCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function renderMakerPalette() {
    makerColorsEl.textContent = '';
    for (const hex of T.CURATED_PALETTE.slice(0, 15)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pt-maker-swatch';
      btn.classList.toggle('selected', hex === makerColor && !makerEraser);
      btn.style.setProperty('--swatch-color', hex);
      btn.setAttribute('aria-label', hex);
      btn.addEventListener('click', () => {
        makerColor = hex;
        makerEraser = false;
        makerEraseBtn.setAttribute('aria-pressed', 'false');
        renderMakerPalette();
      });
      makerColorsEl.appendChild(btn);
    }
  }

  function showStampTab(tab) {
    const maker = tab === 'maker';
    tabStampsBtn.classList.toggle('selected', !maker);
    tabStampsBtn.setAttribute('aria-selected', maker ? 'false' : 'true');
    tabMakerBtn.classList.toggle('selected', maker);
    tabMakerBtn.setAttribute('aria-selected', maker ? 'true' : 'false');
    stampLibraryView.hidden = maker;
    stampMakerView.hidden = !maker;
    if (maker) { renderMakerPalette(); renderMakerCanvas(); }
    else { renderStampCategories(); renderStampGrid(); }
  }

  tabStampsBtn.addEventListener('click', () => showStampTab('stamps'));
  tabMakerBtn.addEventListener('click', () => showStampTab('maker'));

  makerMirrorHBtn.addEventListener('click', () => {
    makerMirrorH = !makerMirrorH;
    makerMirrorHBtn.setAttribute('aria-pressed', makerMirrorH ? 'true' : 'false');
    renderMakerCanvas();
  });
  makerMirrorVBtn.addEventListener('click', () => {
    makerMirrorV = !makerMirrorV;
    makerMirrorVBtn.setAttribute('aria-pressed', makerMirrorV ? 'true' : 'false');
    renderMakerCanvas();
  });
  makerEraseBtn.addEventListener('click', () => {
    makerEraser = !makerEraser;
    makerEraseBtn.setAttribute('aria-pressed', makerEraser ? 'true' : 'false');
    renderMakerPalette();
  });
  makerClearBtn.addEventListener('click', () => {
    makerGrid.clear();
    renderMakerCanvas();
  });
  makerSaveBtn.addEventListener('click', async () => {
    if (!makerGrid.hasInk()) return;
    let saved;
    try {
      saved = await store.saveCustomStamp({
        name: t('paint.stamp.customName', { index: customStamps.length + 1 }),
        pixels: makerGrid.getPixels(),
      });
    } catch {
      announce(t('paint.status.saveFailed'));
      return;
    }
    customStamps = await store.listCustomStamps();
    state.activeStamp = saved;
    activeStampCategory = 'custom';
    selectTool('stamp', { silent: true });
    showStampTab('stamps');
    Sound.play('saveDone');
    announce(t('paint.status.stampSaved'));
  });

  // --- Coloring Book Drawer ------------------------------------------------
  function renderColoringDrawer() {
    coloringGridEl.textContent = '';
    const activeId = canvas.getColoringPageId();
    for (const page of Stamps.COLORING_PAGES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pt-coloring-card';
      btn.classList.toggle('selected', activeId === page.id);
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 160;
      page.draw(c.getContext('2d'), 256, 160);
      const label = document.createElement('span');
      label.textContent = catalogName('coloring', page);
      btn.append(c, label);
      btn.addEventListener('click', () => {
        canvas.setColoringPage(page.id);
        renderColoringDrawer();
        if (panel === coloringPopover) closeAllPopovers();
        coloringBtn.setAttribute('aria-pressed', 'false');
        Sound.play('coloring');
        announce(t('paint.status.coloringLoaded'));
      });
      coloringGridEl.appendChild(btn);
    }
  }

  coloringBtn.addEventListener('click', () => {
    if (togglePopover(coloringPopover)) renderColoringDrawer();
  });
  coloringClearBtn.addEventListener('click', () => {
    canvas.setColoringPage(null);
    renderColoringDrawer();
    if (panel === coloringPopover) closeAllPopovers();
    coloringBtn.setAttribute('aria-pressed', 'false');
    Sound.play('toggle');
  });

  // --- Clear Canvas · 9 Full-Screen Wipes Grid -----------------------------
  function renderWipesGrid() {
    wipesGridEl.textContent = '';
    const SVG_NS = 'http://www.w3.org/2000/svg';
    for (const wipe of Fx.CLEAR_WIPES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pt-wipe-tile';
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('aria-hidden', 'true');
      const use = document.createElementNS(SVG_NS, 'use');
      use.setAttribute('href', `#${wipe.icon}`);
      svg.appendChild(use);
      const span = document.createElement('span');
      span.textContent = t(`paint.wipe.${wipe.id}`);
      btn.append(svg, span);
      btn.addEventListener('click', () => {
        if (panel === wipesPopover) closeAllPopovers();
        canvas.clearWithWipe(wipe.id, { reducedMotion: prefersReducedMotion() });
        animateDog('hop');
        announce(t('paint.status.cleared'));
      });
      wipesGridEl.appendChild(btn);
    }
  }

  // --- IndexedDB Studio Gallery & .blanccanvas.json -------------------------
  function drawDataUrlOnCanvas(targetCanvas, dataUrl) {
    const prefix = 'data:image/png;base64,';
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith(prefix)) return;
    try {
      const bin = atob(dataUrl.slice(prefix.length));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
      const img = new Image();
      img.onload = () => {
        const ctx = targetCanvas.getContext('2d');
        ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
        ctx.drawImage(img, 0, 0, targetCanvas.width, targetCanvas.height);
        URL.revokeObjectURL(blobUrl);
      };
      img.onerror = () => URL.revokeObjectURL(blobUrl);
      img.src = blobUrl;
    } catch {}
  }

  async function renderGallery() {
    galleryPrivateNoteEl.hidden = !isPrivate;
    const items = await store.listArtworks();
    galleryGridEl.textContent = '';
    galleryEmptyEl.hidden = items.length > 0;
    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'pt-gallery-card';
      const thumb = document.createElement('canvas');
      thumb.className = 'pt-gallery-thumb';
      thumb.width = 320;
      thumb.height = 200;
      drawDataUrlOnCanvas(thumb, item.thumbUrl || item.dataUrl);
      thumb.addEventListener('click', async () => {
        await canvas.loadDataUrl(item.dataUrl, { mode: item.mode, coloringId: item.coloringId, recordUndo: true });
        scheduleAutosave();
        if (panel === galleryModal) closeAllPopovers();
        Sound.play('modeSwitch');
      });

      const meta = document.createElement('div');
      meta.className = 'pt-gallery-meta';
      const label = document.createElement('span');
      label.textContent = item.title || (item.mode === 'pixel' ? t('paint.mode.pixel') : t('paint.mode.smooth'));
      const actions = document.createElement('div');
      actions.className = 'pt-gallery-actions';
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'pt-chip-btn';
      openBtn.textContent = t('paint.gallery.open');
      openBtn.addEventListener('click', async () => {
        await canvas.loadDataUrl(item.dataUrl, { mode: item.mode, coloringId: item.coloringId, recordUndo: true });
        scheduleAutosave();
        if (panel === galleryModal) closeAllPopovers();
        Sound.play('modeSwitch');
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'pt-chip-btn';
      delBtn.textContent = '×';
      delBtn.setAttribute('aria-label', t('paint.select.delete'));
      delBtn.addEventListener('click', async () => {
        try {
          await store.deleteArtwork(item.id);
        } catch {
          announce(t('paint.status.saveFailed'));
        }
        renderGallery();
      });
      actions.append(openBtn, delBtn);
      meta.append(label, actions);
      card.append(thumb, meta);
      galleryGridEl.appendChild(card);
    }
  }

  function syncHandedness() {
    appEl.dataset.handed = state.handed;
    flipRailsBtn.setAttribute('aria-pressed', state.handed === 'left' ? 'true' : 'false');
  }
  function syncFingerMode() {
    fingerToggleBtn.setAttribute('aria-pressed', state.fingerDraws ? 'true' : 'false');
    fingerToggleBtn.setAttribute('aria-label', state.fingerDraws ? t('paint.tray.fingerOnLabel') : t('paint.tray.penOnlyLabel'));
    fingerLabelEl.textContent = state.fingerDraws ? t('paint.tray.finger') : t('paint.tray.penOnly');
  }
  function syncSoundButton() {
    const on = Sound.isEnabled();
    soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    soundBtn.setAttribute('aria-label', on ? t('paint.sound.onLabel') : t('paint.sound.offLabel'));
    if (musicSoundBtn) {
      musicSoundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      musicSoundBtn.setAttribute('aria-label', on ? t('paint.sound.onLabel') : t('paint.sound.offLabel'));
    }
    if (swatSoundBtn) {
      swatSoundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      swatSoundBtn.setAttribute('aria-label', on ? t('paint.sound.onLabel') : t('paint.sound.offLabel'));
    }
  }
  function setZen(next) {
    state.zen = !!next;
    appEl.dataset.zen = state.zen ? '1' : '0';
    zenBtn.setAttribute('aria-pressed', state.zen ? 'true' : 'false');
    zenExitBtn.hidden = !state.zen;
    if (state.zen) closeAllPopovers(false);
    (state.zen ? zenExitBtn : split.matches ? moreBtn : zenBtn).focus({ preventScroll: true });
  }
  function syncModeButtons(modeId) {
    appEl.dataset.mode = modeId;
    const smooth = modeId === 'smooth';
    modeSmoothBtn.classList.toggle('selected', smooth);
    modeSmoothBtn.setAttribute('aria-pressed', smooth ? 'true' : 'false');
    modePixelBtn.classList.toggle('selected', !smooth);
    modePixelBtn.setAttribute('aria-pressed', smooth ? 'false' : 'true');
  }

  function performUndo() {
    if (!canvas.undo()) return;
    Sound.play('undoDog');
    animateDog('hop');
    announce(t('paint.status.undone'));
  }
  function performRedo() {
    if (!canvas.redo()) return;
    Sound.play('redo');
    animateDog('tilt');
    announce(t('paint.status.redone'));
  }

  // Assigned below. createPaintCanvas reports history before it returns, so
  // setup callbacks must cope with it being null.
  let canvas = null;
  canvas = CanvasMod.createPaintCanvas({
    stage: stageEl,
    frame: frameEl,
    docCanvas,
    lineArtCanvas,
    liveCanvas,
    cursorEl,
    loupeEl,
    loupeCanvas,
    getState: () => state,
    onColorPicked: (hex) => {
      selectColor(hex);
      announce(t('paint.status.colorPicked'));
    },
    onHistoryChanged: ({ canUndo, canRedo }) => {
      undoBtn.disabled = !canUndo && !canvas?.hasSelection();
      redoBtn.disabled = !canRedo;
      if (canUndo && undoBtn.dataset.dogState === 'rest') undoBtn.dataset.dogState = 'idle';
      scheduleDogRest();
    },
    onViewChanged: ({ scale, mode }) => {
      zoomFitBtn.textContent = `${Math.round(scale * 100)}%`;
      syncModeButtons(mode);
    },
    onSelectionChanged: (hasSel) => {
      for (const btn of Object.values(selButtons)) btn.disabled = !hasSel;
      if (hasSel) undoBtn.disabled = false;
    },
    onTextRequest: ({ docX, docY, clientX, clientY }) => {
      pendingTextPos = { x: docX, y: docY };
      const rect = stageEl.getBoundingClientRect();
      textBoxEl.hidden = false;
      textBoxEl.style.left = Math.max(10, Math.min(rect.width - textBoxEl.offsetWidth - 14, clientX - rect.left)) + 'px';
      textBoxEl.style.top = Math.max(10, Math.min(rect.height - textBoxEl.offsetHeight - 14, clientY - rect.top)) + 'px';
      textInput.value = '';
      textInput.focus();
    },
    onToolSound: (cue) => Sound.play(cue),
    onUndoGesture: () => performUndo(),
    onRedoGesture: () => performRedo(),
    onDirtyCommit: () => scheduleAutosave(),
  });

  // --- Wire Header & Modals ------------------------------------------------
  modeSmoothBtn.addEventListener('click', () => {
    if (canvas.getMode() === 'smooth') return;
    canvas.setMode('smooth', { fit: true });
    Sound.play('modeSwitch');
  });
  modePixelBtn.addEventListener('click', () => {
    if (canvas.getMode() === 'pixel') return;
    canvas.setMode('pixel', { fit: true });
    Sound.play('modeSwitch');
  });
  zoomFitBtn.addEventListener('click', () => { canvas.fitToStage(); Sound.play('toggle'); });

  galleryBtn.addEventListener('click', () => {
    if (togglePopover(galleryModal)) renderGallery();
  });

  saveToGalleryBtn.addEventListener('click', async () => {
    const mode = canvas.getMode();
    const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    try {
      await store.saveArtwork({
        title: `${mode === 'pixel' ? t('paint.mode.pixel') : t('paint.mode.smooth')} · ${stamp}`,
        mode,
        coloringId: canvas.getColoringPageId(),
        dataUrl: canvas.exportRawDataUrl(),
        thumbUrl: canvas.exportThumbDataUrl(),
      });
    } catch {
      announce(t('paint.status.saveFailed'));
      return;
    }
    Sound.play('saveDone');
    renderGallery();
    announce(t('paint.status.savedGallery'));
  });

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  exportBtn.addEventListener('click', async () => {
    const blob = await canvas.exportPngBlob();
    if (!blob) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    downloadBlob(blob, `blanc-canvas-${canvas.getMode()}-${stamp}.png`);
    Sound.play('exportDone');
    announce(t('paint.status.exported'));
  });

  exportProjectBtn.addEventListener('click', () => {
    const payload = StateMod.buildProjectPayload({
      title: 'Blanc Canvas',
      mode: canvas.getMode(),
      coloringId: canvas.getColoringPageId(),
      image: canvas.exportRawDataUrl(),
      customStamps,
    });
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    downloadBlob(blob, `blanc-canvas-${stamp}.blanccanvas.json`);
    Sound.play('exportDone');
  });

  importProjectInput.addEventListener('change', async () => {
    const file = importProjectInput.files?.[0];
    importProjectInput.value = '';
    if (!file) return;
    let project;
    try {
      const check = StateMod.validateProjectPayload(JSON.parse(await file.text()));
      if (check.ok) project = check.project;
    } catch {}
    // Nothing changes until the picture has decoded: a damaged file must not
    // switch modes or push saved stamps out past the limit.
    const opened = project && await canvas.loadDataUrl(project.image, {
      mode: project.mode,
      coloringId: project.coloringId,
      recordUndo: true,
    });
    if (!opened) {
      announce(t('paint.status.openFailed'));
      return;
    }
    scheduleAutosave();
    if (panel === galleryModal) closeAllPopovers();
    try {
      for (const s of project.customStamps) await store.saveCustomStamp(s);
    } catch {
      announce(t('paint.status.saveFailed'));
    }
    customStamps = await store.listCustomStamps();
    Sound.play('saveDone');
    announce(t('paint.status.projectOpened'));
  });

  zenBtn.addEventListener('click', () => { setZen(!state.zen); Sound.play('toggle'); });
  zenExitBtn.addEventListener('click', () => { setZen(false); Sound.play('toggle'); });

  // Keep pointer input in the text editor out of the stage drawing router.
  textBoxEl.addEventListener('pointerdown', event => event.stopPropagation());

  // --- Wire Tool Rail & Popovers -------------------------------------------
  for (const btn of toolButtons) {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.tool;
      if (tool === 'stamp') {
        selectTool('stamp', { silent: true });
        if (togglePopover(stampPopover)) showStampTab('stamps');
        Sound.play('toolPick');
        return;
      }
      selectTool(tool);
    });
  }

  openStampsAgainBtn.addEventListener('click', () => {
    if (togglePopover(stampPopover)) showStampTab('stamps');
  });

  undoBtn.addEventListener('click', () => performUndo());
  redoBtn.addEventListener('click', () => performRedo());
  clearBtn.addEventListener('click', () => {
    if (togglePopover(wipesPopover)) renderWipesGrid();
  });

  for (const closeBtn of document.querySelectorAll('[data-close-pop]')) {
    closeBtn.addEventListener('click', () => closeAllPopovers());
  }

  // --- Wire Contextual Tool Options ----------------------------------------
  for (const btn of document.querySelectorAll('[data-spray]')) {
    btn.addEventListener('click', () => {
      state.sprayDensity = btn.dataset.spray;
      for (const b of document.querySelectorAll('[data-spray]')) b.classList.toggle('selected', b === btn);
      Sound.play('toggle');
    });
  }
  for (const btn of document.querySelectorAll('[data-shape-kind]')) {
    btn.addEventListener('click', () => {
      state.shapeKind = btn.dataset.shapeKind;
      for (const b of document.querySelectorAll('[data-shape-kind]')) b.classList.toggle('selected', b === btn);
      Sound.play('toggle');
    });
  }
  for (const btn of document.querySelectorAll('[data-shape-fill]')) {
    btn.addEventListener('click', () => {
      state.shapeFill = btn.dataset.shapeFill;
      for (const b of document.querySelectorAll('[data-shape-fill]')) b.classList.toggle('selected', b === btn);
      Sound.play('toggle');
    });
  }

  stampSizeInput.addEventListener('input', () => {
    state.stampSize = Number(stampSizeInput.value) || 56;
    stampSizeVal.textContent = String(state.stampSize);
    previewPigment();
  });
  stampRotInput.addEventListener('input', () => {
    state.stampRotation = Number(stampRotInput.value) || 0;
    stampRotVal.textContent = `${state.stampRotation}°`;
    previewPigment();
  });

  selButtons.flipH.addEventListener('click', () => { canvas.transformSelection('flipH'); Sound.play('toggle'); });
  selButtons.flipV.addEventListener('click', () => { canvas.transformSelection('flipV'); Sound.play('toggle'); });
  selButtons.rot.addEventListener('click', () => { canvas.transformSelection('rotate90'); Sound.play('toggle'); });
  selButtons.dup.addEventListener('click', () => { canvas.transformSelection('duplicate'); Sound.play('stamp'); });
  selButtons.del.addEventListener('click', () => { canvas.transformSelection('delete'); Sound.play('clear'); });
  selButtons.stamp.addEventListener('click', async () => {
    const pixels = canvas.captureSelectionAsStampPixels();
    if (!pixels) return;
    makerGrid.load(pixels);
    togglePopover(stampPopover);
    showStampTab('maker');
    Sound.play('stamp');
  });

  // --- Wire Text Placement -------------------------------------------------
  function commitPendingText() {
    if (!pendingTextPos) return;
    const placed = canvas.stampText({
      text: textInput.value,
      x: pendingTextPos.x,
      y: pendingTextPos.y,
      font: textFontSelect.value,
      size: Math.max(18, state.size * 2),
      color: state.color,
      opacity: state.opacity,
    });
    textBoxEl.hidden = true;
    pendingTextPos = null;
    if (placed) announce(t('paint.status.textPlaced'));
  }
  textPlaceBtn.addEventListener('click', commitPendingText);
  textCancelBtn.addEventListener('click', () => { textBoxEl.hidden = true; pendingTextPos = null; });
  textInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); commitPendingText(); }
    else if (e.key === 'Escape') { textBoxEl.hidden = true; pendingTextPos = null; }
  });

  // --- Wire Right Tray Controls --------------------------------------------
  customColorInput.addEventListener('input', () => selectColor(customColorInput.value, { silent: true }));
  patternSolidBtn.addEventListener('click', () => selectPattern(null));
  patternAllBtn.addEventListener('click', () => togglePopover(patternsPopover));

  function syncSize() {
    state.size = Number(sizeInput.value) || 14;
    sizeValue.textContent = String(state.size);
    previewPigment();
  }
  sizeInput.addEventListener('input', syncSize);
  opacityInput.addEventListener('input', () => {
    const pct = Number(opacityInput.value) || 100;
    state.opacity = Math.max(0.15, Math.min(1, pct / 100));
    opacityValue.textContent = `${pct}%`;
    previewPigment();
  });

  fingerToggleBtn.addEventListener('click', () => {
    state.fingerDraws = !state.fingerDraws;
    syncFingerMode();
    persistPrefs();
    Sound.play('toggle');
  });
  flipRailsBtn.addEventListener('click', () => {
    state.handed = state.handed === 'right' ? 'left' : 'right';
    syncHandedness();
    persistPrefs();
    Sound.play('railFlip');
  });
  soundBtn.addEventListener('click', () => {
    const enabled = Sound.setEnabled(!Sound.isEnabled());
    syncSoundButton();
    if (enabled) Sound.play('toggle');
  });

  // --- Phase 2 & 3: Studio Switcher (Paint | Flipbook | Music | Swat) ------
  let activeStudio = 'paint';
  const studioBtns = [...document.querySelectorAll('.pt-studio-pill [data-studio]')];
  const paintWorkspaceEl = document.getElementById('ptPaintWorkspace');
  const flipbookWorkspaceEl = document.getElementById('ptFlipbookWorkspace');
  const musicWorkspaceEl = document.getElementById('ptMusicWorkspace');
  const swatWorkspaceEl = document.getElementById('ptSwatWorkspace');
  const paintModePillEl = document.getElementById('ptPaintModePill');
  const paintActionsEl = document.getElementById('ptPaintActions');
  const flipbookActionsEl = document.getElementById('ptFlipbookActions');
  const musicActionsEl = document.getElementById('ptMusicActions');
  const swatActionsEl = document.getElementById('ptSwatActions');

  // --- Phase 2: 15-Voice Music Composer Wiring -----------------------------
  const musicDockEl = document.getElementById('ptMusicDock');
  const musicCanvasEl = document.getElementById('ptMusicCanvas');
  const musicPlayBtn = document.getElementById('ptMusicPlay');
  const musicStopBtn = document.getElementById('ptMusicStop');
  const musicLoopBtn = document.getElementById('ptMusicLoop');
  const musicSig4Btn = document.getElementById('ptMusicSig4');
  const musicSig3Btn = document.getElementById('ptMusicSig3');
  const musicAccBtn = document.getElementById('ptMusicAcc');
  const musicEraseBtn = document.getElementById('ptMusicErase');
  const musicBpmInput = document.getElementById('ptMusicBpm');
  const musicBpmVal = document.getElementById('ptMusicBpmVal');
  const musicUndoBtn = document.getElementById('ptMusicUndo');
  const musicClearBtn = document.getElementById('ptMusicClear');
  const songsBtn = document.getElementById('ptSongsBtn');
  const songsListEl = document.getElementById('ptSongsList');
  const songSaveBtn = document.getElementById('ptSongSaveBtn');
  const musicExportWavBtn = document.getElementById('ptMusicExportWav');
  const musicSoundBtn = document.getElementById('ptMusicSoundBtn');

  const songCtrl = MusicMod.createStaffController(MusicMod.DEMO_SONGS[0]);
  const musicWs = MusicMod.createMusicWorkspace({
    canvas: musicCanvasEl,
    songCtrl,
    getSoundEnabled: () => Sound.isEnabled(),
    isReducedMotion: prefersReducedMotion,
    onChange: () => syncMusicTransport(),
    onPlayStateChange: (isPlaying) => {
      musicPlayBtn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
    },
  });

  function renderMusicDock() {
    musicDockEl.textContent = '';
    const active = musicWs.getVoice();
    const voiceName = document.getElementById('ptVoiceName');
    for (const inst of MusicMod.INSTRUMENTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pt-voice-btn';
      btn.dataset.voice = inst.id;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-label', catalogName('instrument', inst));
      const sel = inst.id === active;
      btn.tabIndex = sel ? 0 : -1;
      if (sel) voiceName.textContent = btn.getAttribute('aria-label');
      btn.classList.toggle('selected', sel);
      btn.setAttribute('aria-checked', sel ? 'true' : 'false');

      const c = document.createElement('canvas');
      c.width = 72;
      c.height = 72;
      const ctx = c.getContext('2d');
      ctx.translate(36, 36);
      ctx.scale(2.35, 2.35);
      inst.drawIcon(ctx);
      btn.appendChild(c);

      btn.addEventListener('click', () => {
        musicWs.setEraseMode(false);
        musicEraseBtn.classList.remove('selected');
        musicEraseBtn.setAttribute('aria-pressed', 'false');
        musicWs.setVoice(inst.id);
        voiceName.textContent = btn.getAttribute('aria-label');
        reveal(btn);
        for (const el of musicDockEl.children) {
          const on = el.dataset.voice === inst.id;
          el.tabIndex = on ? 0 : -1;
          el.classList.toggle('selected', on);
          el.setAttribute('aria-checked', on ? 'true' : 'false');
        }
      });
      musicDockEl.appendChild(btn);
    }
  }

  function syncMusicTransport() {
    const song = songCtrl.getSong();
    const is4 = song.timeSig === '4/4';
    musicSig4Btn.classList.toggle('selected', is4);
    musicSig4Btn.setAttribute('aria-pressed', is4 ? 'true' : 'false');
    musicSig3Btn.classList.toggle('selected', !is4);
    musicSig3Btn.setAttribute('aria-pressed', !is4 ? 'true' : 'false');
    musicLoopBtn.classList.toggle('selected', song.loop);
    musicLoopBtn.setAttribute('aria-pressed', song.loop ? 'true' : 'false');
    musicBpmInput.value = String(song.bpm);
    musicBpmVal.textContent = `${song.bpm} BPM`;
    musicUndoBtn.disabled = !songCtrl.canUndo();
  }

  async function renderSongsDrawer() {
    const saved = await store.listSongs();
    songsListEl.textContent = '';

    const appendSongRow = (song, removable) => {
      const row = document.createElement('div');
      row.className = 'pt-song-row';
      const meta = document.createElement('div');
      meta.className = 'pt-song-meta';
      const title = document.createElement('span');
      title.className = 'pt-song-title';
      title.textContent = song.title;
      const sub = document.createElement('span');
      sub.className = 'pt-song-sub';
      sub.textContent = `${song.timeSig} · ${song.bpm} BPM · ${song.notes.length}`;
      meta.append(title, sub);

      const btns = document.createElement('div');
      btns.className = 'pt-song-btns';
      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'pt-chip-btn';
      loadBtn.textContent = t('paint.gallery.open');
      loadBtn.addEventListener('click', () => {
        musicWs.stop();
        songCtrl.loadSong(song);
        syncMusicTransport();
        musicWs.render();
        closeAllPopovers();
        Sound.play('toolPick');
        announce(t('paint.status.songLoaded'));
      });
      btns.appendChild(loadBtn);

      if (removable) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'pt-chip-btn';
        delBtn.textContent = '×';
        delBtn.setAttribute('aria-label', t('paint.select.delete'));
        delBtn.addEventListener('click', async () => {
          try {
            await store.deleteSong(song.id);
          } catch {
            announce(t('paint.status.saveFailed'));
          }
          renderSongsDrawer();
        });
        btns.appendChild(delBtn);
      }

      row.append(meta, btns);
      songsListEl.appendChild(row);
    };

    for (const demo of MusicMod.DEMO_SONGS) appendSongRow(demo, false);
    for (const item of saved) appendSongRow(item, true);
  }

  musicPlayBtn.addEventListener('click', () => {
    if (musicWs.isPlaying()) musicWs.stop({ keepScroll: true });
    else musicWs.play();
  });
  musicStopBtn.addEventListener('click', () => musicWs.stop());
  musicLoopBtn.addEventListener('click', () => {
    const song = songCtrl.getSong();
    songCtrl.setLoop(!song.loop);
    syncMusicTransport();
    Sound.play('toggle');
  });
  musicSig4Btn.addEventListener('click', () => {
    musicWs.stop();
    songCtrl.setTimeSig('4/4');
    syncMusicTransport();
    musicWs.render();
    Sound.play('toggle');
  });
  musicSig3Btn.addEventListener('click', () => {
    musicWs.stop();
    songCtrl.setTimeSig('3/4');
    syncMusicTransport();
    musicWs.render();
    Sound.play('toggle');
  });
  musicAccBtn.addEventListener('click', () => {
    const cur = musicWs.getAccidental();
    const next = cur === 0 ? 1 : cur === 1 ? -1 : 0;
    musicWs.setAccidental(next);
    musicAccBtn.textContent = next === 1 ? '♯' : next === -1 ? '♭' : '♯ / ♭';
    musicAccBtn.classList.toggle('selected', next !== 0);
    Sound.play('toggle');
  });
  musicEraseBtn.addEventListener('click', () => {
    const next = !musicWs.isEraseMode();
    musicWs.setEraseMode(next);
    musicEraseBtn.classList.toggle('selected', next);
    musicEraseBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
    Sound.play('toolPick');
  });
  musicBpmInput.addEventListener('input', () => {
    const bpm = songCtrl.setBpm(Number(musicBpmInput.value));
    musicBpmVal.textContent = `${bpm} BPM`;
  });
  musicUndoBtn.addEventListener('click', () => {
    if (songCtrl.undo()) {
      syncMusicTransport();
      musicWs.render();
      Sound.play('undoDog');
      announce(t('paint.status.undone'));
    }
  });
  musicClearBtn.addEventListener('click', () => {
    if (songCtrl.clearStaff()) {
      musicWs.stop();
      syncMusicTransport();
      musicWs.render();
      Sound.play('clear');
      announce(t('paint.status.staffCleared'));
    }
  });
  songsBtn.addEventListener('click', () => {
    if (togglePopover(songsPopover)) renderSongsDrawer();
  });
  songSaveBtn.addEventListener('click', async () => {
    const song = songCtrl.getSong();
    const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    try {
      await store.saveSong({
        ...song,
        id: undefined,
        title: `${t('paint.studio.music')} · ${stamp}`,
      });
    } catch {
      announce(t('paint.status.saveFailed'));
      return;
    }
    Sound.play('saveDone');
    renderSongsDrawer();
    announce(t('paint.status.songSaved'));
  });
  musicExportWavBtn.addEventListener('click', async () => {
    const { blob } = await MusicMod.renderSongToWav(songCtrl.getSong());
    if (!blob) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    downloadBlob(blob, `blanc-canvas-song-${stamp}.wav`);
    Sound.play('exportDone');
    announce(t('paint.status.wavExported'));
  });
  musicSoundBtn.addEventListener('click', () => {
    const enabled = Sound.setEnabled(!Sound.isEnabled());
    syncSoundButton();
    if (enabled) Sound.play('toggle');
  });

  // --- Phase 2: Flipbook Animation & Motion-Path Theater Wiring ------------
  const animViewEditorBtn = document.getElementById('ptAnimViewEditor');
  const animViewTheaterBtn = document.getElementById('ptAnimViewTheater');
  const animFrameControlsEl = document.getElementById('ptAnimFrameControls');
  const animTheaterControlsEl = document.getElementById('ptAnimTheaterControls');
  const animEditorPaneEl = document.getElementById('ptAnimEditorPane');
  const animTheaterPaneEl = document.getElementById('ptAnimTheaterPane');
  const animEditorCanvas = document.getElementById('ptAnimEditorCanvas');
  const animTheaterCanvas = document.getElementById('ptAnimTheaterCanvas');
  const animFilmstripEl = document.getElementById('ptAnimFilmstrip');
  const animSwatchesEl = document.getElementById('ptAnimSwatches');
  const animOnionBtn = document.getElementById('ptAnimOnion');
  const animDupBtn = document.getElementById('ptAnimDup');
  const animFromPaintBtn = document.getElementById('ptAnimFromPaint');
  const animClearCelBtn = document.getElementById('ptAnimClearCel');
  const animUndoBtn = document.getElementById('ptAnimUndo');
  const animUseBackdropBtn = document.getElementById('ptAnimUseBackdrop');
  const animClearBackdropBtn = document.getElementById('ptAnimClearBackdrop');
  const animSyncMusicBtn = document.getElementById('ptAnimSyncMusic');
  const animClearPathBtn = document.getElementById('ptAnimClearPath');
  const animScaleInput = document.getElementById('ptAnimScale');
  const animPlayBtn = document.getElementById('ptAnimPlay');
  const animFpsInput = document.getElementById('ptAnimFps');
  const animFpsVal = document.getElementById('ptAnimFpsVal');
  const animExportGifBtn = document.getElementById('ptAnimExportGif');
  const animExportWebmBtn = document.getElementById('ptAnimExportWebm');

  let animTool = 'brush';

  const animWs = AnimMod.createFlipbookWorkspace({
    editorCanvas: animEditorCanvas,
    theaterCanvas: animTheaterCanvas,
    getToolState: () => ({
      tool: animTool,
      color: state.color,
      size: state.size,
      patternId: state.patternId,
      stamp: state.activeStamp,
      stampSize: state.stampSize,
      stampRotation: state.stampRotation,
    }),
    getSound: () => Sound,
    getMusicWorkspace: () => musicWs,
    onFramesChange: () => renderFilmstrip(),
    onPlayStateChange: (isPlaying) => {
      animPlayBtn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
    },
  });

  function renderAnimSwatches() {
    animSwatchesEl.textContent = '';
    const picks = ['#2c2a26', '#e04f33', '#df9b30', '#3f7d58', '#2f6b97', '#bf517b', '#805d28', '#ffffff'];
    for (const hex of picks) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pt-anim-sw';
      btn.style.backgroundColor = hex;
      btn.classList.toggle('selected', state.color.toLowerCase() === hex);
      btn.setAttribute('aria-label', hex);
      btn.addEventListener('click', () => {
        selectColor(hex);
        for (const el of animSwatchesEl.children) el.classList.toggle('selected', el === btn);
      });
      animSwatchesEl.appendChild(btn);
    }
  }

  function renderFilmstrip() {
    const focused = animFilmstripEl.contains(document.activeElement);
    animFilmstripEl.textContent = '';
    const list = animWs.getFrames();
    const cur = animWs.getCurrentFrame();
    list.forEach((cel, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pt-frame-thumb';
      btn.tabIndex = idx === cur ? 0 : -1;
      btn.setAttribute('role', 'option');
      btn.classList.toggle('selected', idx === cur);
      btn.setAttribute('aria-selected', idx === cur ? 'true' : 'false');
      btn.setAttribute('aria-label', t('paint.anim.frameIndex', { index: idx + 1 }));

      const thumb = document.createElement('canvas');
      thumb.width = 64;
      thumb.height = 64;
      const tctx = thumb.getContext('2d');
      tctx.fillStyle = '#fffdf9';
      tctx.fillRect(0, 0, 64, 64);
      tctx.drawImage(cel, 0, 0, 64, 64);

      const badge = document.createElement('span');
      badge.className = 'pt-frame-num';
      badge.textContent = String(idx + 1);

      btn.append(thumb, badge);
      btn.addEventListener('click', () => {
        animWs.selectFrame(idx);
        Sound.play('swatchPick');
      });
      animFilmstripEl.appendChild(btn);
    });
    const current = animFilmstripEl.children[cur];
    if (focused) current.focus({ preventScroll: true });
    reveal(current);
  }

  function setAnimView(view) {
    const isTheater = view === 'theater';
    animWs.setSubMode(isTheater ? 'theater' : 'editor');
    animViewEditorBtn.classList.toggle('selected', !isTheater);
    animViewEditorBtn.setAttribute('aria-selected', !isTheater ? 'true' : 'false');
    animViewTheaterBtn.classList.toggle('selected', isTheater);
    animViewTheaterBtn.setAttribute('aria-selected', isTheater ? 'true' : 'false');
    animFrameControlsEl.hidden = isTheater;
    animTheaterControlsEl.hidden = !isTheater;
    animEditorPaneEl.hidden = isTheater;
    animTheaterPaneEl.hidden = !isTheater;
  }

  animViewEditorBtn.addEventListener('click', () => { setAnimView('editor'); Sound.play('modeSwitch'); });
  animViewTheaterBtn.addEventListener('click', () => { setAnimView('theater'); Sound.play('modeSwitch'); });

  for (const btn of document.querySelectorAll('[data-anim-frames]')) {
    btn.addEventListener('click', () => {
      const count = Number(btn.dataset.animFrames);
      animWs.setFrameCount(count);
      for (const b of document.querySelectorAll('[data-anim-frames]')) {
        b.classList.toggle('selected', Number(b.dataset.animFrames) === count);
      }
      Sound.play('toggle');
    });
  }

  for (const btn of document.querySelectorAll('[data-anim-tool]')) {
    btn.addEventListener('click', () => {
      animTool = btn.dataset.animTool;
      for (const b of document.querySelectorAll('[data-anim-tool]')) {
        const on = b.dataset.animTool === animTool;
        b.classList.toggle('selected', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      Sound.play('toolPick');
    });
  }

  animOnionBtn.addEventListener('click', () => {
    const next = !animWs.getOnionSkin();
    animWs.setOnionSkin(next);
    animOnionBtn.classList.toggle('selected', next);
    animOnionBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
    Sound.play('toggle');
  });
  animDupBtn.addEventListener('click', () => { animWs.duplicateFrame(); Sound.play('stamp'); });
  animFromPaintBtn.addEventListener('click', () => {
    animWs.importCanvasToFrame(docCanvas);
    Sound.play('stamp');
    announce(t('paint.status.importedFrame'));
  });
  animClearCelBtn.addEventListener('click', () => { animWs.clearFrame(); Sound.play('clear'); });
  animUndoBtn.addEventListener('click', () => {
    if (animWs.undoCel()) {
      Sound.play('undoDog');
      announce(t('paint.status.undone'));
    }
  });
  animUseBackdropBtn.addEventListener('click', () => {
    animWs.setBackdropCanvas(docCanvas);
    Sound.play('coloring');
    announce(t('paint.status.backdropSet'));
  });
  animClearBackdropBtn.addEventListener('click', () => {
    animWs.setBackdropCanvas(null);
    Sound.play('clear');
  });
  animSyncMusicBtn.addEventListener('click', () => {
    const next = !animWs.getSyncMusic();
    animWs.setSyncMusic(next);
    animSyncMusicBtn.classList.toggle('selected', next);
    animSyncMusicBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
    Sound.play('toggle');
  });
  animClearPathBtn.addEventListener('click', () => { animWs.clearMotionPath(); Sound.play('clear'); });
  animScaleInput.addEventListener('input', () => animWs.setSpriteScale(Number(animScaleInput.value) / 100));
  animPlayBtn.addEventListener('click', () => {
    if (animWs.isPlaying()) animWs.stop();
    else animWs.play();
  });
  animFpsInput.addEventListener('input', () => {
    const fps = animWs.setFps(Number(animFpsInput.value));
    animFpsVal.textContent = `${fps} FPS`;
  });
  animExportGifBtn.addEventListener('click', () => {
    const blob = animWs.exportGifBlob();
    if (!blob) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    downloadBlob(blob, `blanc-canvas-flipbook-${stamp}.gif`);
    Sound.play('exportDone');
    announce(t('paint.status.gifExported'));
  });
  animExportWebmBtn.addEventListener('click', async () => {
    if (animWs.getSubMode() !== 'theater') setAnimView('theater');
    const blob = await animWs.exportWebmBlob();
    if (!blob) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    downloadBlob(blob, `blanc-canvas-theater-${stamp}.webm`);
    Sound.play('exportDone');
    announce(t('paint.status.webmExported'));
  });

  // --- Phase 3: Studio Swat & Interactive Welcome Title Toybox -------------
  const swatCanvas = document.getElementById('ptSwatCanvas');
  const swatBestChip = document.getElementById('ptSwatBestChip');
  const swatTitleBtn = document.getElementById('ptSwatTitleBtn');
  const swatSoundBtn = document.getElementById('ptSwatSoundBtn');
  const swatWaveVal = document.getElementById('ptSwatWaveVal');
  const swatScoreVal = document.getElementById('ptSwatScoreVal');
  const swatComboBadge = document.getElementById('ptSwatComboBadge');
  const swatLivesEl = document.getElementById('ptSwatLives');
  const swatTitleOverlay = document.getElementById('ptSwatTitleOverlay');
  const swatResultOverlay = document.getElementById('ptSwatResultOverlay');
  const swatResultTitle = document.getElementById('ptSwatResultTitle');
  const swatResultScore = document.getElementById('ptSwatResultScore');
  const swatStartBtn = document.getElementById('ptSwatStartBtn');
  const swatEncoreBtn = document.getElementById('ptSwatEncoreBtn');
  const swatAgainBtn = document.getElementById('ptSwatAgainBtn');
  const titleToyboxEl = document.getElementById('ptTitleToybox');
  const toyFxLayerEl = document.getElementById('ptToyFxLayer');

  let swatBest = { bestScore: 0, bestWave: 1 };
  let paletteShiftIdx = 0;

  function updateBestChip() {
    swatBestChip.textContent = t('paint.swat.best', { score: swatBest.bestScore });
  }

  function spawnToyParticles(originBtn, glyphs, spreadX = 90) {
    if (prefersReducedMotion()) return;
    const cardRect = swatTitleOverlay.getBoundingClientRect();
    const btnRect = originBtn.getBoundingClientRect();
    const ox = btnRect.left - cardRect.left + btnRect.width / 2;
    const oy = btnRect.top - cardRect.top + btnRect.height / 2;
    glyphs.forEach((glyph, i) => {
      const span = document.createElement('span');
      span.className = 'pt-toy-particle';
      span.textContent = glyph;
      span.style.left = `${ox}px`;
      span.style.top = `${oy}px`;
      span.style.setProperty('--tx', `${(i - (glyphs.length - 1) / 2) * (spreadX / Math.max(1, glyphs.length - 1))}px`);
      span.style.setProperty('--ty', `${-56 - (i % 3) * 24}px`);
      span.style.setProperty('--tr', `${(i % 2 === 0 ? 1 : -1) * 32}deg`);
      toyFxLayerEl.appendChild(span);
      setTimeout(() => span.remove(), 950);
    });
  }

  function renderTitleToybox() {
    titleToyboxEl.textContent = '';
    let word;
    SwatMod.TITLE_TOYS.forEach((item, idx) => {
      if (idx === 0 || idx === 5) {
        word = document.createElement('span');
        word.className = 'pt-toy-word';
        titleToyboxEl.appendChild(word);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pt-toy-letter';
      btn.textContent = item.letter;
      btn.style.setProperty('--toy-color', item.color);
      btn.setAttribute('aria-label', item.letter);

      btn.addEventListener('click', () => {
        Sound.play(item.cue);
        btn.dataset.toyAnim = '';
        void btn.offsetWidth;

        if (item.toy === 'bounce') {
          btn.dataset.toyAnim = 'bounce';
        } else if (item.toy === 'glow') {
          btn.dataset.toyAnim = 'pop';
          if (!prefersReducedMotion()) {
            const halo = document.createElement('span');
            halo.className = 'pt-toy-halo';
            toyFxLayerEl.appendChild(halo);
            setTimeout(() => halo.remove(), 760);
          }
        } else if (item.toy === 'origami') {
          btn.dataset.toyAnim = 'origami';
        } else if (item.toy === 'stars') {
          btn.dataset.toyAnim = 'pop';
          spawnToyParticles(btn, ['✦', '★', '✧', '✦'], 110);
        } else if (item.toy === 'palette') {
          btn.dataset.toyAnim = 'pop';
          paletteShiftIdx = (paletteShiftIdx + 3) % T.CURATED_PALETTE.length;
          const letterBtns = [...titleToyboxEl.querySelectorAll('.pt-toy-letter')];
          letterBtns.forEach((el, i) => {
            el.style.setProperty('--toy-color', T.CURATED_PALETTE[(paletteShiftIdx + i * 2) % T.CURATED_PALETTE.length]);
          });
        } else if (item.toy === 'plane') {
          btn.dataset.toyAnim = 'bounce';
          spawnToyParticles(btn, ['✈'], 180);
        } else if (item.toy === 'petals') {
          btn.dataset.toyAnim = 'pop';
          spawnToyParticles(btn, ['✿', '❀', '✦', '✿'], 130);
        } else if (item.toy === 'bubble') {
          btn.dataset.toyAnim = 'bounce';
          spawnToyParticles(btn, ['○', '◌', '◦'], 70);
        } else if (item.toy === 'melody') {
          btn.dataset.toyAnim = 'pop';
          spawnToyParticles(btn, ['♪', '♫', '♩'], 90);
          if (Sound.isEnabled()) {
            [4, 3, 2, 0].forEach((slot, stepIdx) => {
              setTimeout(() => musicWs.previewVoice(stepIdx % 2 === 0 ? 'marimba' : 'musicbox'), stepIdx * 85);
            });
          }
        } else if (item.toy === 'ink') {
          btn.dataset.toyAnim = 'bounce';
          spawnToyParticles(btn, ['●', '•', '◍', '•'], 120);
        } else if (item.toy === 'dog') {
          btn.dataset.toyAnim = 'bounce';
          spawnToyParticles(btn, ['🐾', '✦'], 60);
        }
      });
      word.appendChild(btn);
    });
  }

  function renderSwatHud(st) {
    swatWaveVal.textContent = `${st.wave}`;
    swatScoreVal.textContent = `${st.score}`;
    swatComboBadge.hidden = st.combo < 2;
    if (st.combo >= 2) swatComboBadge.textContent = `×${st.combo}`;

    if (swatLivesEl.childElementCount !== st.maxLives) {
      swatLivesEl.textContent = '';
      for (let i = 0; i < st.maxLives; i += 1) {
        const heart = document.createElement('span');
        heart.className = 'pt-swat-heart';
        swatLivesEl.appendChild(heart);
      }
    }
    const livesLabel = `${t('paint.swat.lives')} ${st.lives}/${st.maxLives}`;
    if (swatLivesEl.getAttribute('aria-label') !== livesLabel) swatLivesEl.setAttribute('aria-label', livesLabel);
    [...swatLivesEl.children].forEach((el, i) => el.classList.toggle('lost', i >= st.lives));

    swatTitleOverlay.hidden = st.status !== 'title';
    const done = st.status === 'victory' || st.status === 'gameover';
    swatResultOverlay.hidden = !done;
    if (done) {
      swatResultTitle.textContent = st.status === 'victory' ? t('paint.swat.victory') : t('paint.swat.gameover');
      swatResultScore.textContent = t('paint.swat.finalScore', { score: st.score, wave: st.wave });
      swatEncoreBtn.hidden = st.status !== 'victory';
    }
  }

  const swatWs = SwatMod.createSwatWorkspace({
    canvas: swatCanvas,
    getSound: () => Sound,
    isReducedMotion: prefersReducedMotion,
    onHudChange: renderSwatHud,
    onScoreFinish: async (st) => {
      swatBest = await store.saveSwatScore(st.score, st.wave).catch(() => swatBest);
      updateBestChip();
      announce(st.status === 'victory' ? t('paint.swat.victory') : t('paint.swat.gameover'));
    },
  });

  swatStartBtn.addEventListener('click', () => {
    Sound.play('modeSwitch');
    swatWs.startGame();
  });
  swatEncoreBtn.addEventListener('click', () => {
    Sound.play('modeSwitch');
    swatWs.continueEncore();
  });
  swatAgainBtn.addEventListener('click', () => {
    Sound.play('modeSwitch');
    swatWs.startGame();
  });
  document.getElementById('ptReturnTitle').addEventListener('click', () => swatTitleBtn.click());
  swatTitleBtn.addEventListener('click', () => {
    Sound.play('toolPick');
    swatWs.showTitle();
  });
  swatSoundBtn.addEventListener('click', () => {
    const enabled = Sound.setEnabled(!Sound.isEnabled());
    syncSoundButton();
    if (enabled) Sound.play('toggle');
  });

  function switchStudio(next) {
    closeAllPopovers();
    if (next === activeStudio) return;
    if (activeStudio === 'music') musicWs.stop({ keepScroll: true });
    if (activeStudio === 'flipbook') animWs.stop();
    if (activeStudio === 'swat') swatWs.pause();

    activeStudio = next;
    appEl.dataset.studio = next;
    syncStudioTabs();

    paintWorkspaceEl.hidden = next !== 'paint';
    flipbookWorkspaceEl.hidden = next !== 'flipbook';
    musicWorkspaceEl.hidden = next !== 'music';
    swatWorkspaceEl.hidden = next !== 'swat';
    paintModePillEl.hidden = next !== 'paint';
    paintActionsEl.hidden = next !== 'paint';
    flipbookActionsEl.hidden = next !== 'flipbook';
    musicActionsEl.hidden = next !== 'music';
    swatActionsEl.hidden = next !== 'swat';

    Sound.play('modeSwitch');
    if (next === 'music') requestAnimationFrame(() => {
      musicWs.resize();
      reveal(musicDockEl.querySelector('.selected'));
    });
    else if (next === 'flipbook') {
      renderAnimSwatches();
      renderFilmstrip();
      animWs.renderEditor();
    } else if (next === 'swat') {
      renderSwatHud(swatWs.getState());
      swatWs.resume();
    }
  }

  for (const btn of studioBtns) {
    btn.addEventListener('click', () => switchStudio(btn.dataset.studio));
  }
  new ResizeObserver(() => {
    if (activeStudio === 'music') musicWs.resize();
  }).observe(musicWorkspaceEl.querySelector('.pt-music-staff-card'));
  new MutationObserver(() => {
    if (activeStudio === 'music') musicWs.render();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // Scroll the strip only, never the enclosing page.
  function reveal(btn) {
    if (!btn || !btn.offsetWidth) return;
    const strip = btn.parentElement;
    const item = btn.getBoundingClientRect();
    const bounds = strip.getBoundingClientRect();
    if (item.left < bounds.left + 8) strip.scrollLeft += item.left - bounds.left - 8;
    else if (item.right > bounds.right - 8) strip.scrollLeft += item.right - bounds.right + 8;
  }
  for (const strip of [animFilmstripEl, musicDockEl]) {
    const [prev, next] = strip.parentElement.querySelectorAll('.pt-scroll-btn');
    const update = () => {
      const max = strip.scrollWidth - strip.clientWidth;
      prev.disabled = strip.scrollLeft <= 1;
      next.disabled = strip.scrollLeft >= max - 1;
      strip.parentElement.classList.toggle('fits', max <= 1);
    };
    for (const btn of [prev, next]) {
      btn.addEventListener('click', () => {
        strip.scrollBy({ left: Number(btn.dataset.step) * strip.clientWidth * 0.75,
          behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
      });
    }
    strip.addEventListener('scroll', update);
    new ResizeObserver(() => {
      reveal(strip.querySelector('.selected'));
      update();
    }).observe(strip);
    new MutationObserver(update).observe(strip, { childList: true });
  }

  // Arrow keys select within tab lists, instrument radios and frame options.
  for (const group of [studios, musicDockEl, animFilmstripEl, animViewEditorBtn.parentElement]) {
    group.addEventListener('keydown', event => {
      const items = [...group.children];
      const index = items.indexOf(event.target);
      if (index < 0) return;
      const last = items.length - 1;
      const target = { ArrowLeft: index ? index - 1 : last, ArrowRight: index === last ? 0 : index + 1,
        ArrowUp: index ? index - 1 : last, ArrowDown: index === last ? 0 : index + 1,
        Home: 0, End: last }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      const btn = items[target];
      btn.focus({ preventScroll: true });
      if (group !== studios || !compact.matches) btn.click();
    });
  }
  compact.addEventListener('change', layoutStudio);
  split.addEventListener('change', layoutStudio);

  // --- Keyboard Shortcuts --------------------------------------------------
  const FOCUSED_CONTROL = 'button, a[href], summary, [role="button"], [role="tab"], [role="checkbox"], ' +
    '[role="switch"], [role="radio"], [role="menuitem"], [role="option"], [contenteditable]:not([contenteditable="false"])';
  window.addEventListener('keydown', (event) => {
    if (panel) return;
    if (event.key === 'Shift') canvas.setShiftHeld(true);
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    // Space presses a focused control; it is a studio shortcut only elsewhere.
    if (event.code === 'Space' && event.target instanceof Element &&
        event.target.closest(FOCUSED_CONTROL)) return;

    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();

    if (mod && key === 'z') {
      event.preventDefault();
      if (activeStudio === 'music') {
        if (event.shiftKey ? songCtrl.redo() : songCtrl.undo()) {
          syncMusicTransport();
          musicWs.render();
          Sound.play(event.shiftKey ? 'redo' : 'undoDog');
        }
      } else if (activeStudio === 'flipbook') {
        if (!event.shiftKey && animWs.undoCel()) Sound.play('undoDog');
      } else if (activeStudio === 'paint') {
        if (event.shiftKey) performRedo();
        else performUndo();
      }
      return;
    }
    if (mod && key === 'y') {
      event.preventDefault();
      if (activeStudio === 'music') {
        if (songCtrl.redo()) { syncMusicTransport(); musicWs.render(); Sound.play('redo'); }
      } else if (activeStudio === 'paint') performRedo();
      return;
    }
    if (mod) return;

    if (event.code === 'Space') {
      event.preventDefault();
      if (activeStudio === 'music') {
        if (musicWs.isPlaying()) musicWs.stop({ keepScroll: true });
        else musicWs.play();
      } else if (activeStudio === 'flipbook') {
        if (animWs.isPlaying()) animWs.stop();
        else animWs.play();
      } else {
        canvas.setSpaceHeld(true);
      }
      return;
    }
    if (key === 'escape') {
      if (state.zen) setZen(false);
      else closeAllPopovers();
      return;
    }
    if (activeStudio !== 'paint') return;
    if (key === 'p') selectTool('pen');
    else if (key === 'b') selectTool('brush');
    else if (key === 'a') selectTool('spray');
    else if (key === 'g') selectTool('bucket');
    else if (key === 'u') selectTool('shape');
    else if (key === 's') selectTool('stamp', { openDrawer: true });
    else if (key === 'm') selectTool('select');
    else if (key === 't') selectTool('text');
    else if (key === 'i') selectTool('eyedropper');
    else if (key === 'e') selectTool('eraser');
    else if (key === 'c') { if (togglePopover(coloringPopover)) renderColoringDrawer(); }
    else if (key === 'x') {
      canvas.setMode(canvas.getMode() === 'smooth' ? 'pixel' : 'smooth', { fit: true });
      Sound.play('modeSwitch');
    } else if (key === 'f') { setZen(!state.zen); Sound.play('toggle'); }
    else if (key === '0') canvas.fitToStage();
    else if (key === '[' || key === ']') {
      sizeInput.value = String(state.size + (key === '[' ? -2 : 2));
      syncSize();
    } else if ((key === 'backspace' || key === 'delete') && canvas.hasSelection()) {
      event.preventDefault();
      canvas.transformSelection('delete');
      Sound.play('clear');
    }
  });

  window.addEventListener('keyup', (event) => {
    if (event.code === 'Space') canvas.setSpaceHeld(false);
    if (event.key === 'Shift') canvas.setShiftHeld(false);
  });
  window.addEventListener('blur', () => {
    canvas.setSpaceHeld(false);
    canvas.setShiftHeld(false);
  });

  // --- Initial Boot --------------------------------------------------------
  layoutStudio();
  renderSwatches();
  syncSwatches();
  renderPatterns();
  renderWipesGrid();
  renderMusicDock();
  syncMusicTransport();
  renderAnimSwatches();
  renderFilmstrip();
  renderTitleToybox();
  renderSwatHud(swatWs.getState());
  updateBestChip();
  syncToolButtons();
  syncPatternButtons();
  syncHandedness();
  syncFingerMode();
  syncSoundButton();
  scheduleDogRest();

  store.subscribe(async (kind) => {
    if (kind === 'stamps') {
      customStamps = await store.listCustomStamps();
      if (!stampPopover.hidden && !stampLibraryView.hidden) {
        renderStampCategories();
        renderStampGrid();
      }
    } else if (kind === 'artworks' && !galleryModal.hidden) {
      renderGallery();
    } else if (kind === 'songs' && !songsPopover.hidden) {
      renderSongsDrawer();
    }
  });

  (async () => {
    customStamps = await store.listCustomStamps();
    swatBest = await store.getSwatRecord();
    updateBestChip();
    if (!isPrivate) {
      // Each mode keeps its own draft. Restore both, the older first, so the
      // mode last drawn in is the one showing; stop if the person has already
      // started drawing.
      const drafts = (await Promise.all([store.loadDraft('smooth'), store.loadDraft('pixel')]))
        .filter((draft) => typeof draft?.dataUrl === 'string')
        .sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
      for (const draft of drafts) {
        if (pictureChanged) break;
        await canvas.loadDataUrl(draft.dataUrl, {
          mode: draft.mode,
          coloringId: draft.coloringId,
          recordUndo: false,
          shouldApply: () => !pictureChanged,
        });
      }
    }
  })();
})();
