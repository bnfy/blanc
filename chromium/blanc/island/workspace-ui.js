'use strict';

// The Spaces menu. One action state owns the list, the in-place editor, the
// switch decision and recovery; address/search rendering never owns this
// surface or its errors. Shown from the Island's space mark (overlay mode
// 'spaces') and from the ⌘L footer (inside the panel).
(function (root) {
  // The interface language's translator: the overlay's blancI18n in the app,
  // the English catalog under Node (unit tests drive this module directly).
  const i18n = root.blancI18n || (() => {
    const { createTranslator } = require('./pages/i18n.js');
    const t = createTranslator({ locale: 'en', messages: require('./pages/strings.en.js').messages });
    return { t, formatLocale: () => 'en' };
  })();
  const Identity = root.SpaceIdentity || require('./space-identity.js');
  const Picker = root.SpacePicker || require('./space-picker.js');
  const t = i18n.t;
  const number = new Intl.NumberFormat(i18n.formatLocale());
  const graphemes = new Intl.Segmenter(i18n.formatLocale());
  const relativeDay = new Intl.RelativeTimeFormat(i18n.formatLocale(), { numeric: 'auto' });
  /** Whole local calendar days from `ms` to now ("today" is 0), never
   * negative; null when `ms` is not a usable time (NaN, or a finite number
   * outside the Date range such as 1e20, which makes an invalid Date). */
  function daysAgo(ms, now = Date.now()) {
    const day = (value) => { const d = new Date(value); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
    const days = Math.round((day(now) - day(ms)) / 86400000); // round: a DST day is 23 or 25 hours
    return Number.isFinite(days) ? Math.max(0, days) : null;
  }
  // The workspace and deleted-workspace cap: MAX_WORKSPACES in main's
  // workspaces-model.js (a unit test keeps the two equal).
  const WORKSPACE_LIMIT = 25;
  // A refused switch names this many blocking pages; the rest are counted.
  const BLOCKING_SHOWN = 3;
  // Why a page holds its window, from space-switch-guard.js in main.
  const BLOCKING_REASONS = {
    loading: 'ws.decision.blocked.loading',
    opener: 'ws.decision.blocked.opener',
    capture: 'ws.decision.blocked.capture',
    popup: 'ws.decision.blocked.popup',
  };
  const errors = {
    unmovable: t('ws.error.miniUnmovable'),
    'duplicate-name': t('ws.error.duplicateName'),
    'invalid-name': t('ws.error.invalidName'),
    'invalid-color': t('ws.error.invalidColor'),
    'invalid-symbol': t('ws.error.invalidSymbol'),
    'limit': t('ws.error.limit', { limit: number.format(WORKSPACE_LIMIT) }),
    'not-found': t('ws.error.notFound'),
    'read-failed': t('ws.error.readFailed'),
    'storage-failed': t('ws.error.storageFailed'),
    'future-format': t('ws.error.futureFormat'),
    'repair-failed': t('ws.error.repairFailed'),
    'busy': t('ws.error.busy'),
    'activation-failed': t('ws.error.activationFailed'),
    'saved-not-opened': t('ws.error.savedNotOpened'),
    'profile-unavailable': t('ws.error.profileUnavailable'),
  };
  // A profile whose saved Spaces can't be read (spaces-across-profiles.js).
  const UNREADABLE = ['read-failed', 'future-format', 'repair-failed'];
  const SVG = 'http://www.w3.org/2000/svg';
  // Interface glyphs: Hairline's, on its 16 grid, drawn like the symbols (fork, tools/hairline.mjs).
  const GLYPHS = {
    back: [['path', { d: 'M9.87 4.25 L7.30 6.82 C6.65 7.47 6.65 8.52 7.30 9.17 L9.87 11.74' }]],
    more: [['circle', { cx: 2.72, cy: 7.78, r: 1.4, fill: 'currentColor', stroke: 'none' }], ['circle', { cx: 8, cy: 7.78, r: 1.4, fill: 'currentColor', stroke: 'none' }], ['circle', { cx: 13.28, cy: 7.78, r: 1.4, fill: 'currentColor', stroke: 'none' }]],
    plus: [['path', { d: 'M8.25 3.25 L8.25 13.24 M3.25 8.25 L13.24 8.25' }]],
    recover: [['path', { d: 'M14.25 8 A6.38 6.38 0 0 0 8 1.60 A6.93 6.93 0 0 0 3.31 3.65 L2.22 4.76 M1.75 1.60 L1.75 3.60 C1.75 4.51 2.47 5.25 3.35 5.25 L5.32 5.25 M1.75 8 A6.38 6.38 0 0 0 8 14.39 A6.93 6.93 0 0 0 12.68 12.34 L13.77 11.23 M10.67 10.75 L12.64 10.75 C13.53 10.75 14.25 11.48 14.25 12.39 L14.25 14.39' }]],
    import: [['path', { d: 'M8.25 1.48 L8.25 8.93 M4.53 6.04 L6.93 8.4 C7.66 9.11 8.79 9.11 9.46 8.4 L11.67 6.04' }], ['path', { d: 'M1.75 9.69 L1.75 11.97 A2.28 2.28 0 0 0 4.07 14.25 L12.10 14.25 A2.28 2.28 0 0 0 14.25 11.97 L14.25 9.69' }]],
    trash: [['path', { d: 'M1.69 3.75 L14.81 3.75 M6.25 3.75 L6.25 3.25 A1.36 1.36 0 0 1 7.75 1.75 L8.75 1.75 A1.36 1.36 0 0 1 10.25 3.25 L10.25 3.75' }], ['path', { d: 'M3.28 3.75 L4.06 11.24 C4.37 14.25 4.92 14.75 8.09 14.75 L8.40 14.75 C11.57 14.75 12.12 14.25 12.43 11.24 L13.21 3.75' }], ['path', { d: 'M6.5 6.95 L6.75 11.54 M10 6.95 L9.75 11.54' }]],
  };
  const SPACE_NAME_DATA = 'data-i18n-ignore';
  /** An inline SVG from a [tag, attributes] list on a 24×24 grid. */
  function svgFrom(doc, elements, className) {
    const svg = doc.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('data-hl', '16'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', className);
    for (const [tag, attrs] of elements) {
      const node = doc.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      svg.append(node);
    }
    return svg;
  }
  // A space's colour fills its tile exactly; the symbol on it is white or
  // black (--space-on); data-edge adds a hairline where the fill would vanish
  // into the surface behind it (styles.css).
  function paintIdentity(node, color, theme) {
    const painted = Identity.paint(color, theme) ?? Identity.paint(Identity.PRESETS[0].hex, theme);
    node.style.setProperty('--space-fill', painted.fill);
    node.style.setProperty('--space-on', painted.on);
    node.dataset.edge = String(painted.edge);
  }
  /** A space's symbol on its colour: rows, the editor, Quick Switcher results. */
  function makeTile(doc, identity, theme, className = 'ws-tile') {
    const node = doc.createElement('span'); node.className = className;
    paintIdentity(node, identity.color, theme);
    node.append(svgFrom(doc, Identity.SYMBOLS[Identity.isSymbol(identity.symbol) ? identity.symbol : Identity.SYMBOL_IDS[0]], 'ws-symbol'));
    return node;
  }

  function create({ document: doc, window: win, api, popup, list, commands, trigger, feedback, onOpenChange, theme = () => 'light', placement = () => 'anchored' }) {
    let data = { items: [], deleted: [], status: 'saved', windowTabCount: 0 };
    let state = { kind: 'list' };
    let opened = false;
    let generation = 0;
    let undo = null;
    let invoker = trigger;
    let drag = null;
    let suppressClick = false;
    // Opened from a mini window (#1734): choosing a Space moves the window's
    // tabs there, so the menu lists only this profile's and edits nothing.
    let moveMode = false;
    let moveTabCount = 0;
    let updateTimer = null;
    let pendingPatch = null;
    // Live edits write in order; each link resolves true when its write saved.
    let saving = Promise.resolve(true);
    let inflight = 0;
    // An edit that failed to save: kept, whether or not its editor is still
    // open, until a later write for the same space saves it or the space is
    // deleted. Every later write for that space carries it along (spec §6).
    let failedEdit = null;
    const el = (tag, className, text) => {
      const node = doc.createElement(tag); if (className) node.className = className;
      if (text != null) node.textContent = text; return node;
    };
    // Space names are the user's own text, never translated.
    const dataEl = (tag, className, text) => { const node = el(tag, className, text); node.setAttribute(SPACE_NAME_DATA, ''); return node; };
    const glyph = (name) => svgFrom(doc, GLYPHS[name], 'ws-glyph');
    const tile = (identity, className) => makeTile(doc, identity, theme(), className);
    const paint = (node, color) => paintIdentity(node, color, theme());
    // key names the button for focus restoration (and tests), whatever its text.
    const button = (text, key, action, className = 'ws-cmd') => {
      const node = el('button', className, text); node.type = 'button'; node.dataset.focusKey = key;
      node.disabled = !!state.pending; node.addEventListener('click', action); return node;
    };
    const current = () => data.items.find((w) => w.active) ?? null;

    // In the panel the menu hangs below the ⌘L footer button, so it never
    // covers the Island above it, and scrolls within the room there. Only a
    // window too short for a few rows below lets it open upward instead.
    const MIN_ROOM_BELOW = 180;
    function layout() {
      if (!opened) return;
      if (placement() !== 'anchored') { // the 'spaces' overlay view is sized to the menu; CSS places it
        delete popup.dataset.side;
        // 16px of the view above the menu, and 44px below it for its shadow.
        popup.style.setProperty('--ws-max-height', `${Math.max(100, win.innerHeight - 16 - 44)}px`);
        return;
      }
      const anchor = trigger.getBoundingClientRect();
      // Inside the Island, hang from its bottom edge so no row of it is covered.
      const edge = trigger.closest?.('#islandPanel')?.getBoundingClientRect().bottom ?? anchor.bottom;
      const below = win.innerHeight - edge - 14;
      const above = anchor.top - 14;
      const side = below >= MIN_ROOM_BELOW || below >= above ? 'below' : 'above';
      const room = Math.max(100, side === 'below' ? below : above);
      popup.dataset.side = side;
      popup.style.setProperty('--ws-max-height', `${room}px`);
      // Below, the top edge hangs from the Island; above, the bottom edge sits
      // just over the button, so a menu that grows (the editor) grows upward
      // and never over the button, whatever height it is mid-animation.
      if (side === 'below') popup.style.setProperty('--ws-top', `${edge + 6}px`);
      else popup.style.setProperty('--ws-bottom', `${win.innerHeight - (anchor.top - 6)}px`);
      popup.style.setProperty('--ws-right', `${Math.max(8, Math.min(win.innerWidth - anchor.right, win.innerWidth - popup.offsetWidth - 8))}px`);
    }
    // The footer button's own glyph (the Spaces planet), shown in no space.
    const planet = [...trigger.children];
    function syncIdentity() {
      const bound = current();
      trigger.dataset.tooltip = bound ? t('ws.trigger.current', { name: bound.name }) : t('footer.workspaces');
      trigger.setAttribute('aria-label', trigger.dataset.tooltip);
      trigger.setAttribute('aria-expanded', String(opened));
      trigger.classList.toggle('bound', !!bound);
      // In a space the button shows that space's tile, painted for the
      // current theme: the resting Island carries no Space mark (owner,
      // November 11, 2026), so this is where the open Island says which
      // space the window is in. The name stays in the tooltip.
      trigger.replaceChildren(...(bound ? [tile(bound, 'ws-tile ws-trigger-tile')] : planet));
    }
    const saveError = () => (state.kind === 'edit' && failedEdit?.id === state.id ? failedEdit.message : '');
    function open() {
      if (!opened) invoker = doc.activeElement || trigger;
      opened = true; popup.hidden = false; onOpenChange(true);
      recoverFailedEdit();
      syncIdentity(); render();
      (popup.querySelector('input') || popup.querySelector('[data-current="true"]') || popup.querySelector('button'))?.focus();
    }
    /** An edit that failed after the menu was dismissed reopens in its editor,
     * showing what the person chose, the error and Try again. */
    function recoverFailedEdit() {
      if (!failedEdit || state.kind !== 'list') return;
      const workspace = data.items.find((w) => w.id === failedEdit.id);
      if (!workspace) { failedEdit = null; return; }
      generation += 1;
      state = { kind: 'edit', id: workspace.id, draft: { name: workspace.name, color: workspace.color, symbol: workspace.symbol, ...failedEdit.patch }, error: '', touched: true, picker: false };
    }
    function close({ force = false } = {}) {
      // An editor's name error is only ever shown, never written, so it does
      // not hold the menu open; a failed save, a decision or Save first does.
      const blockingError = state.error && !['new', 'edit'].includes(state.kind);
      if (!force && (state.pending || state.kind === 'decision' || state.original || blockingError || saveError())) return false;
      // An edit still saving: close once it has saved, or stay on its error.
      if (!force && state.kind === 'edit' && (pendingPatch || inflight)) { closeAfterSave(); return false; }
      flushUpdate();
      // A reshape still running would leave only its height transition, and
      // the menu would vanish instead of fading back into its trigger.
      popup.classList.remove('morphing');
      const wasOpen = opened;
      opened = false; popup.hidden = true; onOpenChange(false); syncIdentity();
      if (state.kind !== 'decision' && !state.original) state = { kind: 'list' };
      undo = null;
      // Only a menu that was showing hands focus back to its trigger. The
      // panel closes the menu on every tab switch, and taking focus there
      // when it was never open pulled it off the address field (#1505).
      if (wasOpen) (invoker?.isConnected ? invoker : trigger)?.focus();
      return true;
    }
    function toList() { flushUpdate(); state = { kind: 'list' }; render(); popup.querySelector('[data-current="true"]')?.focus(); }

    // ---- editing state ----
    /** New: { kind, draft, start, original? } · Edit: { kind, id, draft }.
     * `thisProfile` leaves out the Profile choice: `/space <name>` stays within
     * this window's profile (spec 2026-11-19-spaces-across-profiles §4.5). */
    function beginNew({ name = '', start = null, original = null, tabId = null, tabTitle = '', thisProfile = false } = {}) {
      if (state.pending) return;
      generation += 1;
      const identity = Identity.defaultsFor(data.items);
      state = { kind: 'new', draft: { name, ...identity }, start: start ?? (current() ? 'empty' : 'window'), fixedStart: !!original || ['tab', 'tabs', 'link', 'mini'].includes(start), thisProfile, tabId, tabTitle, original, error: '', touched: false, picker: false };
      open();
    }
    function beginEdit(workspace) {
      if (state.pending) return;
      if (!workspace) { state = { kind: 'list', error: errors['not-found'] }; open(); return; }
      generation += 1;
      const kept = failedEdit?.id === workspace.id ? failedEdit.patch : {};
      state = { kind: 'edit', id: workspace.id, draft: { name: workspace.name, color: workspace.color, symbol: workspace.symbol, ...kept }, error: '', touched: false, picker: false };
      open();
    }
    /** The Spaces of the profile a new Space goes to: this window's, or the
     * one chosen in the editor's Profile row. Names are unique per profile. */
    function draftProfileItems() {
      const chosen = state.kind === 'new' && state.draft?.profileId;
      return chosen ? (data.otherProfiles ?? []).find((p) => p.id === chosen)?.items ?? [] : data.items;
    }
    function nameProblem(name, exceptId = null) {
      const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
      if (!clean) return 'invalid-name';
      if (draftProfileItems().some((w) => w.id !== exceptId && w.name.toLowerCase() === clean.toLowerCase())) return 'duplicate-name';
      return null;
    }
    // Edits apply live: a patch waits briefly so typing and dragging write once.
    function queueUpdate(patch, delay = 250) {
      if (state.kind !== 'edit') return;
      pendingPatch = { id: state.id, ...(pendingPatch?.id === state.id ? pendingPatch : {}), ...patch };
      clearTimeout(updateTimer);
      updateTimer = setTimeout(flushUpdate, delay);
    }
    // While a colour is being dragged the space is written every so often, not
    // once at the end, so the Island's mark follows the drag; the release
    // still writes the final colour through queueUpdate.
    const DRAG_WRITE_MS = 120;
    function throttleUpdate(patch) {
      if (state.kind !== 'edit') return;
      pendingPatch = { id: state.id, ...(pendingPatch?.id === state.id ? pendingPatch : {}), ...patch };
      if (!updateTimer) updateTimer = setTimeout(flushUpdate, DRAG_WRITE_MS);
    }
    /** Send the waiting edit; resolves true when it saved. Writes run one at a
     * time, and a failed edit for the same space rides along with the next. */
    function flushUpdate() {
      clearTimeout(updateTimer); updateTimer = null;
      if (!pendingPatch) return saving;
      const { id, ...fresh } = pendingPatch; pendingPatch = null;
      inflight += 1;
      saving = saving.then(() => {
        const kept = failedEdit?.id === id ? failedEdit.patch : null;
        const patch = { ...kept, ...fresh };
        const done = (ok, message) => {
          inflight -= 1;
          if (ok) { if (failedEdit?.id === id) failedEdit = null; }
          else failedEdit = { id, patch, message };
          if (state.kind === 'edit' && state.id === id) renderEditorError();
          // Reopened on the list before a dismissed edit failed: show it now.
          else if (!ok && opened && state.kind === 'list') { recoverFailedEdit(); render(); popup.querySelector('input')?.focus(); }
          return ok;
        };
        return Promise.resolve().then(() => api.updateWorkspace(id, patch)).then((result) => {
          if (result?.items) data = { ...data, otherProfiles: undefined, profileName: undefined, ...result };
          return result?.ok ? done(true) : done(false, errors[result?.error] || t('ws.error.generic'));
        }, () => done(false, errors['storage-failed']));
      });
      return saving;
    }
    /** Send a failed edit again (Try again, Done, closing). */
    function retryEdit() {
      if (failedEdit && pendingPatch?.id !== failedEdit.id) pendingPatch = { ...(pendingPatch ?? {}), id: failedEdit.id };
      return flushUpdate();
    }
    /** Done, back and Escape: leave the editor once every edit has saved. */
    async function finishEdit() {
      const id = state.id;
      const saved = await (failedEdit?.id === id ? retryEdit() : flushUpdate());
      if (state.kind !== 'edit' || state.id !== id) return; // already moved on
      if (saved && !pendingPatch && !inflight && !saveError()) toList();
    }
    /** Closing the menu from the editor waits the same way, then closes. */
    async function closeAfterSave() {
      const id = state.id;
      const saved = await flushUpdate();
      if (state.kind === 'edit' && state.id === id && saved && !pendingPatch && !inflight && !saveError()) close();
    }
    function cancel() {
      if (state.pending) return true;
      if (state.kind === 'decision') api.cancelWorkspaceAction?.();
      if (['tab', 'tabs', 'link'].includes(state.start)) { state = { kind: 'list' }; close({ force: true }); }
      else if (state.original) { state = state.original; render(); }
      else if (state.kind === 'edit') { finishEdit(); }
      else if (state.kind !== 'list') { toList(); }
      else if (opened) { state.error = ''; close(); }
      else return false;
      return true;
    }
    // A success callback may name where focus goes next (Undo: the restored row).
    let focusAfter = null;
    async function run(operation, success, action = null) {
      if (state.pending) return;
      const stamp = ++generation;
      // The pending render disables every button, which drops keyboard focus;
      // it is put back once the action settles.
      const keep = popup.contains(doc.activeElement) ? doc.activeElement.dataset.focusKey : null;
      state.pending = true; state.error = ''; render();
      let result;
      try { result = await operation(); } catch { result = { ok: false, error: 'storage-failed' }; }
      if (stamp !== generation) return;
      state.pending = false;
      if (result?.items) data = { ...data, otherProfiles: undefined, profileName: undefined, ...result };
      if (!result?.ok) {
        if (['saved-not-opened', 'saved-not-moved'].includes(result?.error)) {
          // Creation already committed. Leave the user on the list containing
          // that saved row; keeping the editor alive would turn a retry into a
          // misleading duplicate-name failure.
          const batch = state.start === 'tabs';
          state = { kind: 'list', error: batch ? t('ws.error.movedPartly', { name: data.items.find(item => item.id === result.workspaceId)?.name ?? '', count: result.movedCount ?? 0 }) : result.error === 'saved-not-moved'
            ? t('ws.error.savedNotMoved', { name: data.items.find((item) => item.id === result.workspaceId)?.name ?? '' })
            : errors[result.error] };
          render();
        } else if (result?.error === 'moved-partly') {
          // A mini window's move that stopped partway (#1734): the rest stay.
          state = { kind: 'list', error: t('ws.error.movedPartly', { name: action?.name ?? '', count: result.movedCount ?? 0 }) };
          if (!opened) open(); else render();
        } else if (['unsaved-scratch', 'protected-pages'].includes(result?.error) && action) {
          state = { kind: 'decision', action, result, error: '' }; open();
        } else {
          // The other profile went away (deleted meanwhile): forget it in the
          // editor and fetch the current list, so a retry can't fail the same way.
          if (result?.error === 'profile-unavailable') {
            if (state.kind === 'new' && state.draft) state.draft.profileId = null;
            Promise.resolve(api.listWorkspaces?.()).then((fresh) => {
              if (!fresh?.items || stamp !== generation) return;
              data = { ...data, otherProfiles: undefined, profileName: undefined, ...fresh }; render();
            }).catch(() => {});
          }
          state.error = state.kind === 'recovery' && result?.error === 'duplicate-name' ? t('ws.error.recoveryDuplicate') : errors[result?.error] || t('ws.error.generic');
          // An open started with the menu closed (the Quick Switcher) shows
          // its error in the Spaces list, which opens for it.
          if (!opened) open(); else render();
          const input = popup.querySelector('input');
          if (input) { input.focus(); if (state.editSelection) input.setSelectionRange(...state.editSelection); }
        }
        return;
      }
      state.error = ''; success?.(result); syncIdentity(); render();
      const key = focusAfter ?? keep; focusAfter = null;
      if (key && opened) [...popup.querySelectorAll('button')].find((b) => b.dataset.focusKey === key && !b.disabled)?.focus();
    }
    function openAction(action, options = {}) {
      // Another profile's Space opens (or is created) in a window of that
      // profile (spec 2026-11-19-spaces-across-profiles §4.3).
      const where = action.profileId ? { ...options, profileId: action.profileId } : options;
      run(() => action.kind === 'open' ? api.openWorkspace(action.id, where) : api.createBlankWorkspace(action.name, { ...where, ...action.identity }), () => {
        state = { kind: 'list' }; close({ force: true }); api.closeOverlay();
      }, action);
    }
    function submitNew() {
      if (state.pending || state.kind !== 'new') return;
      const input = popup.querySelector('#workspaceName');
      if (input) state.editSelection = [input.selectionStart, input.selectionEnd];
      const problem = nameProblem(state.draft.name);
      state.touched = true;
      if (problem) { state.error = errors[problem]; renderEditorError(); popup.querySelector('#workspaceName')?.focus(); return; }
      const name = state.draft.name.trim().replace(/\s+/g, ' ');
      const identity = { color: state.draft.color, symbol: state.draft.symbol };
      // A mini window's tabs go to the new Space through create-blank (#1734).
      if (state.start === 'mini') { openAction({ kind: 'create', name, identity }, { move: true }); return; }
      if (['tab', 'tabs', 'link'].includes(state.start)) {
        const isTabs = state.start === 'tabs';
        const isLink = state.start === 'link';
        const tabId = state.tabId;
        run(() => isLink ? api.createSpaceWithLink(name, identity) : isTabs ? api.createSpaceWithTabs(name, identity, tabId) : api.createSpaceWithTab(name, identity, tabId), () => {
          state = { kind: 'list' }; close({ force: true }); api.closeOverlay();
        });
        return;
      }
      if (state.draft.profileId && !state.fixedStart) { openAction({ kind: 'create', name, identity, profileId: state.draft.profileId }); return; }
      if (state.start === 'empty' && !state.fixedStart) { openAction({ kind: 'create', name, identity }); return; }
      const original = state.original;
      run(() => api.saveWorkspaceAs(name, identity), () => {
        if (original) { state = original; openAction(original.action); }
        else { state = { kind: 'list' }; }
      });
    }
    function removeNow(workspace) {
      if (!workspace) return;
      // A deleted space's waiting or failed edits have nothing left to save.
      if (pendingPatch?.id === workspace.id) { clearTimeout(updateTimer); pendingPatch = null; }
      if (failedEdit?.id === workspace.id) failedEdit = null;
      run(() => api.removeWorkspace(workspace.id), () => { undo = { id: workspace.id, name: workspace.name }; state = { kind: 'list' }; });
    }

    // ---- rendering ----
    function spaceRow(workspace, index) {
      const row = el('div', 'workspace-row ws-row'); row.dataset.workspaceId = workspace.id; row.dataset.index = String(index);
      const main = button('', `open:${workspace.id}`, () => {
        if (suppressClick) { suppressClick = false; return; }
        openAction({ kind: 'open', id: workspace.id, name: workspace.name }, moveMode ? { move: true } : {});
      }, 'ws-row-main' + (workspace.active ? ' on' : ''));
      main.dataset.current = String(workspace.active);
      // In move mode every row moves the window's tabs there (#1734).
      const showsWindow = workspace.openElsewhere && !moveMode;
      const context = moveMode ? t('mini.moveToSpace.menu') : t(workspace.active ? 'ws.row.current' : workspace.openElsewhere ? 'ws.row.showWindow' : workspace.resident ? 'ws.row.retained' : 'ws.row.open');
      main.title = t('ws.row.title', { name: workspace.name, context, count: workspace.tabCount });
      main.setAttribute('aria-label', main.title);
      if (workspace.active) main.setAttribute('aria-current', 'true');
      // A shared Space's sync status is a second line under its name, so the
      // name keeps the row's width beside the count or Show window.
      let label = dataEl('span', 'ws-row-name', workspace.name);
      if(workspace.sharedSync){const mark=dataEl('span','ws-sync-mark',t('sharedSpaces.'+({full:'fullState',unavailable:'unavailableState'}[workspace.sharedSync.state]??workspace.sharedSync.state),{time:new Date(workspace.sharedSync.lastSyncedAt??0).toLocaleString()}));mark.setAttribute('role','status');if(workspace.sharedSync.reason)mark.title=t(workspace.sharedSync.reason==='tombstones'?'sharedSpaces.tombstones':'sharedSpaces.capacity');const text=el('span','ws-row-text');text.append(label,mark);label=text;}
      main.append(tile(workspace), label, el('span', 'ws-row-count', showsWindow ? t('ws.row.showWindow') : number.format(workspace.tabCount)));
      if (moveMode) { row.append(main); return row; }
      main.addEventListener('keydown', (event) => {
        if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        const target = index + (event.key === 'ArrowUp' ? -1 : 1);
        if (target < 0 || target >= data.items.length) return;
        run(() => api.moveWorkspaceTo(workspace.id, target), () => {});
      });
      main.addEventListener('pointerdown', (event) => startDrag(event, workspace, index, row));
      const more = button('', `edit:${workspace.id}`, () => beginEdit(workspace), 'ws-row-more');
      more.setAttribute('aria-label', t('ws.row.edit', { name: workspace.name }));
      more.append(glyph('more'));
      row.append(main, more);
      return row;
    }
    /** Another profile's Space: it only opens, in a window of its profile.
     * Editing, reordering and deleting stay in that profile's own windows
     * (spec 2026-11-19-spaces-across-profiles §4.2). */
    function otherProfileRow(workspace, profile) {
      const row = el('div', 'workspace-row ws-row ws-row-elsewhere'); row.dataset.workspaceId = workspace.id; row.dataset.profileId = profile.id;
      const main = button('', `open:${profile.id}:${workspace.id}`, () => {
        openAction({ kind: 'open', id: workspace.id, name: workspace.name, profileId: profile.id });
      }, 'ws-row-main');
      const context = workspace.openElsewhere ? t('ws.row.showWindow') : t('ws.row.openInProfile', { profile: profile.name });
      main.title = workspace.openElsewhere
        ? t('ws.row.titleProfileShown', { name: workspace.name, profile: profile.name, context })
        : t('ws.row.titleProfile', { name: workspace.name, profile: profile.name, context, count: workspace.tabCount });
      main.setAttribute('aria-label', main.title);
      main.append(tile(workspace), dataEl('span', 'ws-row-name', workspace.name), el('span', 'ws-row-count', workspace.openElsewhere ? t('ws.row.showWindow') : number.format(workspace.tabCount)));
      row.append(main);
      return row;
    }
    // Drag to reorder: the row follows the pointer 1:1 from where it was
    // grabbed; past a small threshold it commits to dragging. It captures the
    // pointer only then: a captured pointer retargets the click to the row, so
    // capturing on press would stop the row's button from ever switching.
    function startDrag(event, workspace, index, row) {
      if (event.button !== 0 || state.pending) return;
      const rect = row.getBoundingClientRect();
      drag = { id: workspace.id, index, startY: event.clientY, rowHeight: rect.height + 3, moved: false, row, target: index };
      const move = (e) => {
        if (!drag) return;
        const dy = e.clientY - drag.startY;
        if (!drag.moved && Math.abs(dy) < 6) return;
        if (!drag.moved) row.setPointerCapture?.(event.pointerId);
        drag.moved = true;
        drag.target = Math.max(0, Math.min(data.items.length - 1, drag.index + Math.round(dy / drag.rowHeight)));
        row.classList.add('dragging');
        row.style.setProperty('--drag-y', `${dy}px`);
        partRows(row, drag.index, drag.target, drag.rowHeight);
      };
      const end = () => {
        row.removeEventListener('pointermove', move);
        row.classList.remove('dragging'); row.style.setProperty('--drag-y', '0px');
        partRows(row, 0, 0, 0);
        const finished = drag; drag = null;
        if (!finished?.moved) return;
        // The click that ends a drag is not a switch. A captured pointer sends
        // it to the row anyway, so the guard lasts only for this input task and
        // can never swallow a later click.
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
        if (finished.target !== finished.index) run(() => api.moveWorkspaceTo(finished.id, finished.target), () => {});
      };
      row.addEventListener('pointermove', move);
      row.addEventListener('pointerup', end, { once: true });
      row.addEventListener('pointercancel', end, { once: true });
    }
    // The rows between where a dragged row started and where it would land
    // slide over by one row to open its slot; everything else stays put.
    function partRows(dragged, from, to, rowHeight) {
      for (const other of list.querySelectorAll('.ws-row')) {
        if (other === dragged) continue;
        const i = Number(other.dataset.index);
        const shift = to > from && i > from && i <= to ? -rowHeight
          : to < from && i >= to && i < from ? rowHeight : 0;
        other.style.setProperty('--shift-y', `${shift}px`);
      }
    }
    function renderList() {
      const nodes = [];
      if (!moveMode) {
        // Scroll the heading away with the list when the Island has little room.
        const header = el('div', 'ws-heading');
        const mark = el('img'); mark.src = 'icons/blanc-2.svg'; mark.alt = '';
        header.append(mark, el('h2', '', t('footer.workspaces')));
        nodes.push(header);
      }
      if(data.sharedSync){nodes.push(el('p','ws-sync-status',t('sharedSpaces.count',data.sharedSync)));if(data.sharedSync.busy)nodes.push(el('p','ws-sync-status',t('sharedSpaces.busy')));else if(data.sharedSync.slowed)nodes.push(el('p','ws-sync-status',t('sharedSpaces.slowed')));}
      if(data.recoveryNotice){nodes.push(el('p','ws-sync-status',t('sharedSpaces.recoveryNote')));nodes.push(button(t('sharedSpaces.cancel'),'dismiss-recovery',()=>run(()=>api.updateWorkspace('',{ackRecovery:true}),()=>{})));}
      // Other profiles with something to show: Spaces, or a file that can't be read.
      // Tabs can't change profile, so moving lists only this profile's Spaces.
      const others = moveMode ? [] : (data.otherProfiles ?? []).filter((profile) => profile.items?.length || UNREADABLE.includes(profile.status));
      // Keep the profile name intact for assistive technology. The monogram
      // is decorative and never enters the keyboard or drag order.
      const heading = (name) => {
        const group = el('div', 'ws-profile-group');
        const initial = graphemes.segment(name.trim()).containing(0)?.segment;
        const badge = dataEl('span', 'ws-profile-badge', initial);
        badge.setAttribute('aria-hidden', 'true');
        const label = dataEl('p', 'ws-profile-heading', name);
        label.title = name;
        group.append(badge, label);
        nodes.push(group);
      };
      if (moveMode) nodes.push(el('p', 'ws-profile-heading', t('ws.moveMode.header')));
      if (others.length) heading(data.profileName ?? '');
      if (!data.items.length) nodes.push(el('p', 'ws-empty', t('ws.list.emptyHint')));
      data.items.forEach((workspace, index) => nodes.push(spaceRow(workspace, index)));
      for (const profile of others) {
        heading(profile.name ?? '');
        if (UNREADABLE.includes(profile.status)) nodes.push(el('p', 'ws-empty', t('ws.profile.unreadable')));
        else for (const workspace of profile.items) nodes.push(otherProfileRow(workspace, profile));
      }
      if (undo && data.deleted?.some((d) => d.id === undo.id)) {
        const row = el('div', 'ws-undo');
        row.append(dataEl('span', 'ws-undo-text', t('ws.undo.deleted', { name: undo.name })),
          button(t('ws.undo.button'), 'undo', () => { const id = undo.id; run(() => api.undoRemoveWorkspace(id), () => { undo = null; focusAfter = `open:${id}`; }); }, 'ws-pill'));
        nodes.push(row);
      }
      // F45: anyone starting from nothing can bring Spaces over from Arc.
      if (!data.items.length && !others.length && !moveMode) {
        const arc = button(t('ws.list.importArc'), 'import-arc', () => { close({ force: true }); api.openPage('tab-import'); });
        arc.prepend(glyph('import')); nodes.push(arc);
      }
      return nodes;
    }
    // Pinned below the scrolling list so creating stays one click away
    // however many spaces there are.
    function renderCommands() {
      const nodes = [];
      if (!errors[data.status]) {
        const add = button(t('ws.new'), 'new', () => moveMode
          ? beginNew({ start: 'mini', thisProfile: true, tabTitle: t('tabsMenu.header', { count: moveTabCount }) })
          : beginNew()); add.prepend(glyph('plus')); nodes.push(add);
      }
      if (data.deleted?.length && !moveMode) {
        const recent = button(t('ws.list.recentlyDeleted', { count: data.deleted.length }), 'recently-deleted', () => { state = { kind: 'recovery' }; render(); }, 'ws-cmd quiet');
        recent.prepend(glyph('recover')); nodes.push(recent);
      }
      return nodes;
    }
    function setColor(color, { commit = true } = {}) {
      state.draft.color = color;
      const preview = popup.querySelector('.ws-editor-tile');
      if (preview) paint(preview, color);
      const editor = popup.querySelector('.ws-editor');
      if (editor) paint(editor, color); // the selected symbol takes the space's colour
      for (const sw of popup.querySelectorAll('.ws-swatch')) sw.setAttribute('aria-checked', String(sw.dataset.color ? sw.dataset.color === color : !Identity.presetFor(color)));
      if (commit) queueUpdate({ color }); else throttleUpdate({ color });
    }
    function renderEditor() {
      const isNew = state.kind === 'new';
      const form = el('form', 'ws-editor'); form.id = 'workspaceEditor';
      paint(form, state.draft.color);
      const head = el('div', 'ws-editor-head');
      const back = button('', 'back', cancel, 'ws-icon-button'); back.setAttribute('aria-label', t('ws.recovery.back')); back.append(glyph('back'));
      head.append(back, el('h2', 'ws-editor-title', t(isNew ? 'ws.editor.newTitle' : 'ws.editor.editTitle')));
      const ident = el('div', 'ws-editor-ident');
      const preview = tile(state.draft, 'ws-tile ws-editor-tile');
      const input = el('input', 'ws-name'); input.id = 'workspaceName'; input.type = 'text'; input.maxLength = 60;
      input.value = state.draft.name; input.readOnly = !!state.pending; input.placeholder = t('ws.editor.name');
      input.setAttribute('aria-label', t('ws.editor.name'));
      input.setAttribute('aria-invalid', String(!!state.error)); input.setAttribute('aria-describedby', 'workspaceEditorError');
      input.addEventListener('input', () => {
        state.draft.name = input.value; state.touched = true;
        const problem = nameProblem(input.value, isNew ? null : state.id);
        state.error = problem ? errors[problem] : '';
        renderEditorError();
        if (!isNew && !problem) queueUpdate({ name: input.value.trim().replace(/\s+/g, ' ') }, 400);
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.isComposing) { event.preventDefault(); event.stopPropagation(); }
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); }
      });
      ident.append(preview, input);
      const error = el('p', 'ws-error', (state.touched ? state.error : '') || saveError()); error.id = 'workspaceEditorError'; error.setAttribute('role', 'alert');
      const retry = button(t('ws.editor.retry'), 'retry', () => { retryEdit(); }, 'ws-pill');
      retry.hidden = !saveError();
      const status = el('div', 'ws-editor-status'); status.append(error, retry);

      const colorLabel = el('p', 'ws-label', t('ws.editor.color'));
      const swatches = el('div', 'ws-swatches'); swatches.setAttribute('role', 'radiogroup'); swatches.setAttribute('aria-label', t('ws.editor.color'));
      for (const preset of Identity.PRESETS) {
        const sw = button('', `color:${preset.id}`, () => { state.picker = false; setColor(preset.hex); picker?.setHex(preset.hex); renderPicker(); }, 'ws-swatch');
        sw.dataset.color = preset.hex; sw.setAttribute('role', 'radio'); sw.setAttribute('aria-label', t(`spaces.color.${preset.id}`));
        sw.setAttribute('aria-checked', String(preset.hex === state.draft.color)); sw.style.setProperty('--swatch', preset.hex);
        swatches.append(sw);
      }
      const custom = button('', 'color:custom', () => { state.picker = !state.picker; renderPicker(); }, 'ws-swatch custom');
      custom.setAttribute('role', 'radio'); custom.setAttribute('aria-label', t('spaces.color.custom'));
      custom.setAttribute('aria-checked', String(!Identity.presetFor(state.draft.color))); custom.setAttribute('aria-expanded', String(!!state.picker));
      swatches.append(custom);
      const pickerSlot = el('div', 'ws-picker-slot');
      let picker = null;
      function renderPicker() {
        custom.setAttribute('aria-expanded', String(!!state.picker));
        pickerSlot.replaceChildren();
        if (!state.picker) { picker = null; return; }
        picker = Picker.create({ document: doc, hex: state.draft.color, t,
          onInput: (hex) => setColor(hex, { commit: false }),
          onCommit: (hex) => setColor(hex) });
        pickerSlot.append(picker.element);
      }
      renderPicker();

      const symbolLabel = el('p', 'ws-label', t('ws.editor.symbol'));
      const symbols = el('div', 'ws-symbols'); symbols.setAttribute('role', 'radiogroup'); symbols.setAttribute('aria-label', t('ws.editor.symbol'));
      for (const id of Identity.SYMBOL_IDS) {
        const sy = button('', `symbol:${id}`, () => {
          state.draft.symbol = id;
          for (const other of symbols.querySelectorAll('button')) other.setAttribute('aria-checked', String(other === sy));
          preview.replaceChildren(svgFrom(doc, Identity.SYMBOLS[id], 'ws-symbol'));
          queueUpdate({ symbol: id }, 0);
        }, 'ws-symbol-button');
        sy.setAttribute('role', 'radio'); sy.setAttribute('aria-label', t(`spaces.symbol.${id}`)); sy.setAttribute('aria-checked', String(id === state.draft.symbol));
        sy.append(svgFrom(doc, Identity.SYMBOLS[id], 'ws-symbol'));
        symbols.append(sy);
      }
      form.append(head, ident, status, colorLabel, swatches, pickerSlot, symbolLabel, symbols);

      if (isNew && ['tab', 'tabs', 'link', 'mini'].includes(state.start)) {
        form.append(el('p', 'ws-label', t(state.start === 'link' ? 'ws.new.withLink' : ['tabs', 'mini'].includes(state.start) ? 'ws.new.withTabs' : 'ws.new.withTab')), dataEl('p', 'ws-help', state.tabTitle));
      }
      if (isNew && !state.fixedStart) {
        const seg = el('div', 'ws-segmented'); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', t('ws.editor.startWith'));
        const otherProfile = () => (data.otherProfiles ?? []).find((p) => p.id === state.draft.profileId) ?? null;
        const syncStart = () => {
          for (const o of seg.querySelectorAll('button')) {
            o.setAttribute('aria-checked', String(o.dataset.focusKey === `start:${state.start}`));
            // Tabs stay in their own profile: another profile starts empty.
            if (o.dataset.focusKey === 'start:window') o.disabled = !!state.pending || !!otherProfile();
          }
        };
        for (const [value, text] of [['window', t('ws.editor.thisWindow', { count: data.windowTabCount ?? 0 })], ['empty', t('ws.editor.empty')]]) {
          const opt = button(text, `start:${value}`, () => { state.start = value; syncStart(); }, 'ws-segment');
          opt.setAttribute('role', 'radio'); seg.append(opt);
        }
        const helpLine = el('p', 'ws-help');
        const syncHelp = () => { const other = otherProfile(); helpLine.textContent = other ? t('ws.editor.helpOtherProfile', { profile: other.name }) : t('ws.editor.help'); };
        // With two or more profiles, which one the new Space belongs to
        // (spec 2026-11-19-spaces-across-profiles §4.4).
        if (data.otherProfiles?.length && !state.thisProfile) {
          const picker = el('select', 'ws-select'); picker.id = 'workspaceProfile';
          picker.setAttribute('aria-label', t('ws.editor.profile'));
          for (const profile of [{ id: '', name: data.profileName ?? '', full: false }, ...data.otherProfiles]) {
            // A full profile, or one whose Spaces can't be read, can't take a
            // new Space; its tooltip says why.
            const reason = profile.full ? errors.limit : UNREADABLE.includes(profile.status) ? t('ws.profile.unreadable') : '';
            const option = dataEl('option', null, reason ? t('ws.editor.profileDisabled', { profile: profile.name }) : profile.name);
            option.value = profile.id; option.disabled = !!reason; if (reason) option.title = reason;
            picker.append(option);
          }
          picker.value = state.draft.profileId ?? ''; picker.disabled = !!state.pending;
          picker.addEventListener('change', () => {
            state.draft.profileId = picker.value || null;
            if (otherProfile()) state.start = 'empty';
            syncStart(); syncHelp();
            const problem = state.touched ? nameProblem(state.draft.name) : null;
            state.error = problem ? errors[problem] : ''; renderEditorError();
          });
          form.append(el('p', 'ws-label', t('ws.editor.profile')), picker);
        }
        syncStart(); syncHelp();
        form.append(el('p', 'ws-label', t('ws.editor.startWith')), seg, helpLine);
      }
      const actions = el('div', 'ws-editor-actions');
      if (isNew) {
        const submit = button(state.pending ? t('ws.editor.saving') : t('ws.editor.createButton'), 'create', () => {}, 'ws-pill primary'); submit.type = 'submit';
        actions.append(button(t('common.cancel'), 'cancel', cancel, 'ws-pill'), submit);
      } else {
        const workspace = data.items.find((w) => w.id === state.id);
        actions.append(button(t('ws.delete.button'), 'delete', () => removeNow(workspace), 'ws-pill danger-text'), button(t('ws.editor.done'), 'done', finishEdit, 'ws-pill primary'));
      }
      form.append(actions);
      form.addEventListener('submit', (event) => { event.preventDefault(); if (isNew) submitNew(); else finishEdit(); });
      return form;
    }
    /** Create/Done stay disabled while the name is empty or already used. */
    function syncPrimary() {
      const primary = [...popup.querySelectorAll('button')].find((b) => b.dataset.focusKey === 'create' || b.dataset.focusKey === 'done');
      if (primary) primary.disabled = !!state.pending || !!nameProblem(state.draft?.name, state.kind === 'edit' ? state.id : null);
    }
    function renderEditorError() {
      const shown = state.touched ? state.error : '';
      const error = popup.querySelector('#workspaceEditorError'); if (error) error.textContent = shown || saveError();
      popup.querySelector('#workspaceName')?.setAttribute('aria-invalid', String(!!shown));
      const retry = [...popup.querySelectorAll('button')].find((b) => b.dataset.focusKey === 'retry');
      if (retry) retry.hidden = !saveError();
      syncPrimary();
    }
    function renderDecision() {
      const box = el('section', 'ws-decision'); box.setAttribute('aria-label', t('ws.decision.label'));
      const { result, action } = state;
      const protectedPages = result.error === 'protected-pages';
      const target = data.items.find((w) => w.id === action.id) ?? action.identity ?? Identity.defaultsFor(data.items);
      const head = el('div', 'ws-decision-head');
      const text = el('div', 'ws-decision-text');
      const blocking = protectedPages && Array.isArray(result.blockingTabs) ? result.blockingTabs : [];
      text.append(dataEl('h2', 'ws-decision-title', t('ws.decision.title', { name: action.name })),
        el('p', 'ws-switcher-confirm-msg', !protectedPages
          ? t(result.privateCount === result.tabCount ? 'ws.decision.closePrivate' : 'ws.decision.closeUnsaved', { count: result.tabCount })
          : blocking.length ? t('ws.decision.blockedHint', { count: blocking.length }) : t('ws.decision.protected')));
      head.append(tile(target), text);
      box.append(head);
      if (blocking.length) box.append(renderBlockingTabs(blocking));
      const actions = el('div', 'ws-decision-actions');
      if (!protectedPages && result.tabCount > result.privateCount) actions.append(button(t('ws.decision.saveThenSwitch'), 'save-first', () => beginNew({ start: 'window', original: state }), 'ws-pill primary'));
      actions.append(button(t('ws.decision.newWindow'), 'new-window', () => openAction(action, { newWindow: true }), 'ws-pill'));
      if (!protectedPages) actions.append(button(t('ws.decision.closeAndSwitch'), 'close-and-switch', () => openAction(action, { decision: result.decision }), 'ws-pill danger-text'));
      actions.append(button(t('common.cancel'), 'cancel', cancel, 'ws-pill quiet'));
      box.append(actions); return box;
    }
    // The pages holding this window (#1140), each with a way to go to it.
    function renderBlockingTabs(blocking) {
      const rows = el('ul', 'ws-blocking');
      for (const page of blocking.slice(0, BLOCKING_SHOWN)) {
        const row = el('li', 'ws-blocking-row');
        const show = button(t('ws.decision.showTab'), `show-tab:${page.id}`, () => {
          api.switchTab(page.id); state = { kind: 'list' }; close({ force: true }); api.closeOverlay();
        }, 'ws-pill');
        show.setAttribute('aria-label', t('ws.decision.showTabLabel', { title: page.title }));
        row.append(el('span', 'ws-blocking-text', t(BLOCKING_REASONS[page.reason] ?? 'ws.decision.blocked.loading', { title: page.title })), show);
        rows.append(row);
      }
      if (blocking.length > BLOCKING_SHOWN) rows.append(el('li', 'ws-blocking-more', t('ws.decision.blockedMore', { count: blocking.length - BLOCKING_SHOWN })));
      return rows;
    }
    function renderRecovery() {
      const box = el('section', 'ws-recovery');
      const head = el('div', 'ws-editor-head');
      const back = button('', 'recovery-back', () => { state = { kind: 'list' }; render(); }, 'ws-icon-button'); back.setAttribute('aria-label', t('ws.recovery.back')); back.append(glyph('back'));
      head.append(back, el('h2', 'ws-editor-title', t('ws.list.recentlyDeleted', { count: data.deleted.length })));
      box.append(head, el('p', 'ws-help', t('ws.recovery.help', { limit: number.format(WORKSPACE_LIMIT) })));
      for (const entry of data.deleted || []) {
        // As the space was (its tile and name), when it went, Restore, and a
        // trash button for the permanent delete, which still asks first.
        const row = el('div', 'ws-recovery-row');
        const text = el('div', 'ws-recovery-text');
        const name = dataEl('span', 'ws-row-name', entry.name); name.title = entry.name;
        text.append(name);
        // A date that cannot be read is left out rather than breaking the view.
        const days = daysAgo(entry.deletedAt);
        if (days !== null) text.append(el('span', 'ws-recovery-when', t('ws.recovery.deletedWhen', { when: relativeDay.format(-days, 'day') })));
        // Named for screen readers, so each row's buttons are distinct.
        const restore = button(t('ws.recovery.restore'), `restore:${entry.id}`, () => run(() => api.restoreWorkspace(entry.id), () => { if (undo?.id === entry.id) undo = null; }), 'ws-pill');
        restore.setAttribute('aria-label', t('ws.recovery.restoreNamed', { name: entry.name }));
        const forget = button('', `forget:${entry.id}`, () => { state = { kind: 'forget', id: entry.id, name: entry.name }; render(); }, 'ws-icon-button ws-recovery-forget');
        forget.setAttribute('aria-label', t('ws.recovery.forgetNamed', { name: entry.name })); forget.dataset.tooltip = t('ws.recovery.forget'); forget.append(glyph('trash'));
        const actions = el('div', 'ws-recovery-actions');
        actions.append(restore, forget);
        row.append(tile({ color: entry.color, symbol: entry.symbol }), text, actions);
        box.append(row);
      }
      return box;
    }
    function renderForget() {
      const id = state.id;
      const box = el('section', 'ws-decision');
      box.append(el('p', 'ws-switcher-confirm-msg', t('ws.forget.confirm', { name: state.name })));
      const actions = el('div', 'ws-decision-actions');
      actions.append(button(t('ws.forget.button'), 'forget', () => run(() => api.forgetWorkspace(id), () => { state = { kind: 'recovery' }; }), 'ws-pill danger-text'),
        button(t('common.cancel'), 'cancel', () => { state = { kind: 'recovery' }; render(); }, 'ws-pill quiet'));
      box.append(actions); return box;
    }
    function render() {
      syncIdentity();
      const errorText = errors[data.status];
      feedback.replaceChildren(); feedback.hidden = !errorText;
      if (errorText) { feedback.append(el('p', 'ws-error', errorText)); feedback.setAttribute('role', 'status'); }
      if (!opened) return;
      const active = doc.activeElement;
      const focusKey = popup.contains(active) ? active.dataset.focusKey : null;
      const selection = active?.id === 'workspaceName' ? [active.selectionStart, active.selectionEnd] : null;
      const scroll = list.scrollTop;
      const nodes = [];
      const viewChanged = popup.dataset.view !== state.kind;
      const before = popup.offsetHeight;
      popup.dataset.view = state.kind;
      const editing = state.kind === 'new' || state.kind === 'edit';
      if (editing) nodes.push(renderEditor());
      else if (state.kind === 'decision') nodes.push(renderDecision());
      else if (state.kind === 'recovery') nodes.push(renderRecovery());
      else if (state.kind === 'forget') nodes.push(renderForget());
      else nodes.push(...renderList());
      if (state.error && !['new', 'edit'].includes(state.kind)) { const error = el('p', 'ws-error', state.error); error.setAttribute('role', 'alert'); nodes.push(error); }
      list.replaceChildren(...nodes); list.scrollTop = scroll;
      list.classList.toggle('ws-view-enter', viewChanged); // a refresh never re-fades the list
      if (editing) renderEditorError();
      const pinned = state.kind === 'list' ? renderCommands() : [];
      commands.replaceChildren(...pinned); commands.hidden = !pinned.length;
      if (viewChanged) morph(before);
      if (selection) { const input = popup.querySelector('#workspaceName'); input?.focus(); input?.setSelectionRange(...selection); }
      else if (focusKey) [...popup.querySelectorAll('button')].find((b) => b.dataset.focusKey === focusKey)?.focus();
      else if (state.kind === 'new' || state.kind === 'edit') popup.querySelector('#workspaceName')?.focus();
      layout();
    }
    // The menu reshapes into the editor (and back) by animating its height
    // from the old view's to the new one's while the contents cross-fade.
    function morph(before) {
      const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      // The whole box, border included, as `before` is: a pinned height even
      // 2px short makes the list overflow, which on Windows shows a scrollbar
      // until the morph ends and moves every row's Edit button when it goes.
      // A morph still running holds the old height, so measure without it.
      popup.classList.remove('morphing');
      const after = popup.offsetHeight;
      if (reduced || !before || !Number.isFinite(after) || before === after) return;
      popup.style.setProperty('--ws-height', `${before}px`);
      popup.classList.add('morphing');
      void popup.offsetHeight; // commit the starting height before the transition target
      popup.style.setProperty('--ws-height', `${after}px`);
      const done = () => { popup.classList.remove('morphing'); popup.removeEventListener('transitionend', done); };
      popup.addEventListener('transitionend', done);
      setTimeout(done, 400);
    }
    popup.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); return; }
      if (['INPUT', 'SELECT'].includes(event.target.tagName) || event.target.closest?.('.space-picker')) return;
      const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End']; if (!keys.includes(event.key) || event.altKey) return;
      const buttons = [...popup.querySelectorAll('button')].filter((b) => !b.disabled && !b.hidden && b.getClientRects().length);
      const at = buttons.indexOf(doc.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (at + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      event.preventDefault(); buttons[next]?.focus();
    });
    win.addEventListener('resize', layout);
    return {
      apply(payload) {
        const same = JSON.stringify(payload) === JSON.stringify(data); data = { windowTabCount: 0, ...payload }; syncIdentity();
        if (!same && !state.pending && !['new', 'edit'].includes(state.kind)) render();
      },
      open, close, cancel, render, layout,
      // The theme the tile is painted for changed (a private tab, dark mode).
      repaintTrigger: syncIdentity,
      showLinkError(name, error) {
        state = { kind: 'list', error: `${t('ws.error.openLinkFailed', { name })} ${errors[error] || t('ws.error.generic')}` };
        open();
      },
      showMoveError(name, error, movedCount = 0) {
        state = { kind: 'list', error: error === 'moved-partly' ? t('ws.error.movedPartly', { name, count: movedCount }) : `${t('ws.error.moveFailed', { name })} ${errors[error] || t('ws.error.generic')}` };
        open();
      },
      /** 'new' (optionally { name, start }), 'edit' a workspace, or 'delete' one at once. */
      begin(kind, workspace = null, options = {}) {
        if (kind === 'new') beginNew(options);
        else if (kind === 'edit') beginEdit(workspace);
        else if (kind === 'delete') { open(); removeNow(workspace); }
      },
      toggle() { opened ? close() : open(); },
      setMoveMode(on, { tabCount = 0 } = {}) {
        moveTabCount = tabCount;
        if (moveMode === !!on) return;
        moveMode = !!on;
        // Open in Blanc while New space… is open: that editor moved tabs.
        if (!moveMode && state.kind === 'new' && state.start === 'mini' && !state.pending) state = { kind: 'list' };
        if (!state.pending && state.kind === 'list') render();
      },
      switchTo(workspace) { openAction({ kind: 'open', id: workspace.id, name: workspace.name, ...(workspace.profileId ? { profileId: workspace.profileId } : {}) }); },
      command(name) { const existing = data.items.find((w) => w.name.toLowerCase() === name.toLowerCase()); if (existing) this.switchTo(existing); else beginNew({ name, thisProfile: true }); },
      get opened() { return opened; }, get editing() { return state.kind !== 'list'; },
      reset() { if (!state.pending) { api.cancelWorkspaceAction?.(); flushUpdate(); state = { kind: 'list' }; close({ force: true }); } },
      get state() { return state; },
    };
  }
  const exports = { create, errors, WORKSPACE_LIMIT, makeTile };
  if (typeof module !== 'undefined') module.exports = exports;
  else root.WorkspaceUI = exports;
})(typeof window !== 'undefined' ? window : globalThis);
