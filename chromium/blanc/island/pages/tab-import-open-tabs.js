// Bring Your Tabs — direct open-tab migration and Named Group organization.
/** @typedef {'source' | 'tabs' | 'organize' | 'review'} TabImportStep */

const STEPS = /** @type {const} */ (['source', 'tabs', 'organize', 'review']);
const MAX_GROUP_NAME_LENGTH = 40;
// The import accepts this many Named Groups (tab-import-session.js's
// MAX_SESSION_GROUPS); the page refuses one more when it is made, so the
// last step never fails for it.
const MAX_GROUPS = 12;
const GENERIC_GROUP_NAMES = new Set([
  'misc', 'stuff', 'other', 'other 2', 'imported tabs', 'imported', 'tabs',
  'bookmarks', 'untitled', 'group', 'folder',
]);
const UNGROUPED_LANE = '__ungrouped__';
const EXCLUDED_LANE = '__excluded__';
const BROWSER_ORDER = ['brave', 'chrome', 'edge', 'opera', 'vivaldi', 'chromium'];
// Named in the empty state: the browser families first_run.inc's kBrowsers reads.
const SUPPORTED_BROWSER_NAMES = ['Google Chrome', 'Microsoft Edge', 'Brave', 'Opera', 'Chromium', 'Vivaldi'];
const BROWSER_META = Object.freeze({
  brave: { name: 'Brave', image: 'import-browser-brave.png' },
  chrome: { name: 'Google Chrome', image: 'import-browser-chrome.png' },
  edge: { name: 'Microsoft Edge', image: 'import-browser-edge.png' },
  opera: { name: 'Opera', image: 'import-browser-opera.png' },
  vivaldi: { name: 'Vivaldi', image: 'import-browser-vivaldi.png' },
  chromium: { name: 'Chromium', image: 'import-browser-chromium.png' },
});
const BROWSER_NAME_KEYS = new Map(Object.entries({
  Brave: 'brave',
  'Google Chrome': 'chrome',
  'Microsoft Edge': 'edge',
  Opera: 'opera',
  Vivaldi: 'vivaldi',
  Chromium: 'chromium',
}));

const { t } = blancI18n;
const api = window.bowserPages?.tabImport;
const el = (id) => document.getElementById(id);
const pageEl = document.querySelector('.tab-import-page');
const statusEl = el('tabImportStatus');
const announceEl = el('tabImportAnnounce');
const stepProgressEl = el('tabImportStepProgress');
const browserListEl = el('tabImportBrowserList');
const sourceRecoveryEl = el('tabImportSourceRecovery');
const profileSectionEl = el('tabImportProfileSection');
const profileTitleEl = el('tabImportProfileTitle');
const sourceListEl = el('tabImportSourceList');
const tabsListEl = el('tabImportTabsList');
const selectedCountEl = el('tabImportSelectedCount');
const continueToOrganizeBtn = el('tabImportContinueToOrganize');
const selectAllBtn = el('tabImportSelectAll');
const selectNoneBtn = el('tabImportSelectNone');
const newGroupNameEl = el('tabImportNewGroupName');
const organizeBoardEl = el('tabImportOrganizeBoard');
const continueToReviewBtn = el('tabImportContinueToReview');
const reviewSummaryEl = el('tabImportReviewSummary');
const applyBtn = el('tabImportApplyBtn');

/** @type {TabImportStep} */
let step = 'source';
let sessionId = null;
let generation = null;
let candidates = [];
let sourceWindowCount = 0;
let unsupportedCount = 0;
// Tabs beyond the 500 one import holds, when the browser has more.
let leftOutCount = 0;
let proposal = null;
let originalProposal = null;
let selectionSync = 0;
let pendingApplyPhase = null;
let selectedSourceBrowserKey = null;
let sourceBrowserGroups = [];

function setStatus(message = '') { statusEl.textContent = message; }
// Routine confirmations of an edit the person can already see. Spoken, but
// kept out of the visible status box so the board doesn't jump on every move.
function announce(message) {
  setStatus();
  // Clear first so a repeated message ("Tab placement updated.") is spoken again.
  announceEl.textContent = '';
  requestAnimationFrame(() => { announceEl.textContent = message; });
}

function cloneProposal(value) {
  return value ? {
    version: value.version,
    groups: (value.groups ?? []).map((group) => ({
      ...group,
      candidateIds: [...(group.candidateIds ?? [])],
    })),
    ungroupedCandidateIds: [...(value.ungroupedCandidateIds ?? [])],
  } : null;
}

/** Group names keep their case; checks compare them without it (spec
 * 2026-10-16-island-lower-section §9.1). */
function normalizeReviewGroupName(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

function reviewGroupNameError(value, reviewProposal, currentId = '') {
  const name = normalizeReviewGroupName(value);
  if (!name) return t('tabImport.groupName.empty');
  if ([...name].length > MAX_GROUP_NAME_LENGTH) return t('tabImport.groupName.tooLong', { max: MAX_GROUP_NAME_LENGTH });
  if (GENERIC_GROUP_NAMES.has(name.toLowerCase())) return t('tabImport.groupName.generic');
  if ((reviewProposal?.groups ?? []).some((group) =>
    group.suggestionId !== currentId && normalizeReviewGroupName(group.name).toLowerCase() === name.toLowerCase())) {
    return t('tabImport.groupName.taken');
  }
  return '';
}

function proposalLaneFor(value, candidateId) {
  for (const group of value?.groups ?? []) {
    if (group.candidateIds.includes(candidateId)) return group.suggestionId;
  }
  return value?.ungroupedCandidateIds?.includes(candidateId) ? UNGROUPED_LANE : null;
}

function removeCandidateFromProposal(reviewProposal, candidateId) {
  for (const group of reviewProposal.groups) {
    group.candidateIds = group.candidateIds.filter((id) => id !== candidateId);
  }
  reviewProposal.ungroupedCandidateIds = reviewProposal.ungroupedCandidateIds
    .filter((id) => id !== candidateId);
}

function moveCandidateInProposal(reviewProposal, candidateId, lane) {
  removeCandidateFromProposal(reviewProposal, candidateId);
  if (lane === EXCLUDED_LANE) return true;
  if (lane === UNGROUPED_LANE) {
    reviewProposal.ungroupedCandidateIds.push(candidateId);
    return true;
  }
  const group = reviewProposal.groups.find((item) => item.suggestionId === lane);
  if (!group) return false;
  group.candidateIds.push(candidateId);
  return true;
}

function reviewProposalIssue(reviewProposal, reviewCandidates) {
  if (!reviewProposal || reviewProposal.version !== 1) return t('tabImport.issue.unavailable');
  const expected = reviewCandidates.filter((candidate) => candidate.selected && !candidate.excluded)
    .map((candidate) => candidate.candidateId);
  if (!expected.length) return t('tabImport.issue.noTabs');
  const expectedSet = new Set(expected);
  const seen = new Set();
  const names = new Set();
  if ((reviewProposal.groups ?? []).length > MAX_GROUPS) return t('tabImport.groupName.limit', { max: MAX_GROUPS });
  for (const group of reviewProposal.groups ?? []) {
    const issue = reviewGroupNameError(group.name, reviewProposal, group.suggestionId);
    if (issue) return issue;
    const name = normalizeReviewGroupName(group.name).toLowerCase();
    if (names.has(name)) return t('tabImport.issue.duplicateName');
    names.add(name);
    if (!Array.isArray(group.candidateIds) || group.candidateIds.length < 2) {
      return t('tabImport.issue.groupTooSmall', { group: group.name });
    }
    for (const id of group.candidateIds) {
      if (!expectedSet.has(id) || seen.has(id)) return t('tabImport.issue.placement');
      seen.add(id);
    }
  }
  for (const id of reviewProposal.ungroupedCandidateIds ?? []) {
    if (!expectedSet.has(id) || seen.has(id)) return t('tabImport.issue.placement');
    seen.add(id);
  }
  return seen.size === expectedSet.size ? '' : t('tabImport.issue.placement');
}

function reviewCounts(reviewProposal) {
  const grouped = (reviewProposal?.groups ?? []).reduce((sum, group) => sum + group.candidateIds.length, 0);
  const ungrouped = reviewProposal?.ungroupedCandidateIds?.length ?? 0;
  return { tabs: grouped + ungrouped, groups: reviewProposal?.groups?.length ?? 0, ungrouped };
}

function tabImportApplyLabel({ tabs }) {
  return t('tabImport.review.applyCount', { count: tabs });
}

function tabImportApplyRequest(reviewProposal = proposal, currentGeneration = generation) {
  return {
    generation: currentGeneration,
    groups: reviewProposal.groups.map((group) => ({
      name: normalizeReviewGroupName(group.name),
      candidateIds: [...group.candidateIds],
    })),
    ungroupedCandidateIds: [...reviewProposal.ungroupedCandidateIds],
  };
}

function groupNameError(value, currentId = '') {
  return reviewGroupNameError(value, proposal, currentId);
}

function dispositionIssue() {
  return reviewProposalIssue(proposal, candidates);
}

function setStep(next) {
  if (!STEPS.includes(next)) return;
  const changed = step !== next;
  step = next;
  const number = STEPS.indexOf(step) + 1;
  stepProgressEl.textContent = t('tabImport.step', { step: number, total: STEPS.length });
  stepProgressEl.style.setProperty('--progress', `${100 * number / STEPS.length}%`);
  for (const panel of document.querySelectorAll('[data-step-panel]')) {
    panel.hidden = panel.dataset.stepPanel !== step;
  }
  // Each wizard step starts at its own heading. A long Tabs or Organize
  // panel can leave the sheet scrollport near the bottom; carrying that
  // position into the next panel clips its heading beneath the sticky nav.
  if (pageEl) {
    const resetScroll = () => {
      pageEl.scrollTop = 0;
      pageEl.scrollLeft = 0;
    };
    resetScroll();
    // A clicked CTA can keep focus until the old panel is hidden. Chromium
    // may then perform its own focus reveal after this handler returns, so
    // reassert the step origin once the new panel has laid out.
    requestAnimationFrame(resetScroll);
  }
  if (changed) {
    const heading = document.querySelector(`[data-step-panel="${step}"] h2`);
    if (heading) {
      heading.tabIndex = -1;
      requestAnimationFrame(() => heading.focus({ preventScroll: true }));
    }
  }
}

function clearRecovery() {
  sourceRecoveryEl.hidden = true;
  sourceRecoveryEl.replaceChildren();
  for (const button of sourceListEl.querySelectorAll('.tab-import-source-btn')) {
    button.classList.remove('waiting');
    button.removeAttribute('aria-busy');
  }
}

function clearImport() {
  sessionId = null;
  generation = null;
  candidates = [];
  sourceWindowCount = 0;
  unsupportedCount = 0;
  leftOutCount = 0;
  proposal = null;
  originalProposal = null;
  pendingApplyPhase = null;
  tabsListEl.replaceChildren();
  organizeBoardEl.replaceChildren();
  reviewSummaryEl.replaceChildren();
}

async function cancelSession() {
  if (!sessionId || !api) return;
  try { await api.cancel(sessionId); } catch { /* expiry and close may race */ }
}

async function returnToSource() {
  await cancelSession();
  clearImport();
  clearRecovery();
  setStatus();
  setStep('source');
}

function browserKey(entry) {
  return BROWSER_META[entry?.browserId] ? entry.browserId : BROWSER_NAME_KEYS.get(entry?.browser);
}

function groupedSources(result) {
  const groups = new Map(BROWSER_ORDER.map((key) => [key, {
    key,
    name: BROWSER_META[key].name,
    sources: [],
    unavailable: null,
  }]));
  for (const source of result?.sources ?? []) {
    const key = browserKey(source);
    if (key) groups.get(key).sources.push(source);
  }
  for (const unavailable of result?.unavailable ?? []) {
    const key = browserKey(unavailable);
    if (key) groups.get(key).unavailable = unavailable;
  }
  return BROWSER_ORDER.map((key) => groups.get(key))
    .filter((group) => group.sources.length || group.unavailable);
}

function renderProfiles() {
  sourceListEl.replaceChildren();
  const group = sourceBrowserGroups.find((item) => item.key === selectedSourceBrowserKey);
  profileSectionEl.hidden = !group;
  if (!group) return;
  const name = BROWSER_META[group.key].name;
  const unavailable = !group.sources.length && group.unavailable;
  profileTitleEl.textContent = unavailable
    ? t('tabImport.source.needsAccess', { browser: name })
    : t('tabImport.source.chooseProfileFrom', { browser: name });
  if (unavailable) {
    const row = document.createElement('div');
    row.className = 'tab-import-source-unavailable';
    const title = document.createElement('span');
    title.className = 'tab-import-source-unavailable-name';
    title.textContent = t('tabImport.source.permissionNeeded');
    const hint = document.createElement('p');
    hint.className = 'tab-import-source-unavailable-hint';
    hint.textContent = group.unavailable.guidance ?? '';
    row.append(title, hint);
    sourceListEl.append(row);
    return;
  }
  for (const source of group.sources) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tab-import-source-btn';
    button.dataset.sourceLabel = source.label;
    button.setAttribute('aria-label', t('tabImport.source.read', { source: source.label }));
    const copy = document.createElement('span');
    copy.className = 'tab-import-source-copy';
    const profile = document.createElement('span');
    profile.className = 'tab-import-source-name';
    // One browser's card lists every install of it: a channel or packaging
    // (Beta, Canary, Flatpak…) is named beside the profile.
    profile.textContent = typeof source.variant === 'string' && source.variant
      ? `${source.profile} (${source.variant})` : source.profile;
    profile.dataset.i18nIgnore = ''; // the profile's own name
    copy.append(profile);
    const arrow = document.createElement('img');
    arrow.className = 'tab-import-source-arrow';
    arrow.src = 'import-chevron-right.svg';
    arrow.alt = '';
    const waiting = document.createElement('span');
    waiting.className = 'tab-import-source-waiting';
    waiting.textContent = t('tabImport.source.waiting');
    button.dataset.sourceId = source.id;
    button.append(copy, arrow, waiting);
    button.addEventListener('click', () => openSource(source.id, source.label, {
      browserName: source.browser,
    }));
    sourceListEl.append(button);
  }
}

function selectBrowser(key) {
  clearRecovery();
  selectedSourceBrowserKey = key;
  for (const card of browserListEl.querySelectorAll('[role="radio"]')) {
    const selected = card.dataset.browser === key;
    card.tabIndex = selected ? 0 : -1;
    card.classList.toggle('selected', selected);
    card.setAttribute('aria-checked', String(selected));
  }
  renderProfiles();
}

function renderBrowserCards() {
  browserListEl.replaceChildren();
  for (const group of sourceBrowserGroups) {
    const meta = BROWSER_META[group.key];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'tab-import-browser-btn';
    card.dataset.browser = group.key;
    card.classList.toggle('unavailable', !group.sources.length);
    card.setAttribute('role', 'radio');
    const logo = document.createElement('img');
    logo.className = 'tab-import-browser-logo';
    logo.src = meta.image;
    logo.alt = '';
    const name = document.createElement('span');
    name.className = 'tab-import-browser-name';
    name.textContent = meta.name;
    name.dataset.i18nIgnore = ''; // a browser's name
    const count = document.createElement('span');
    count.className = 'tab-import-browser-count';
    count.textContent = group.sources.length
      ? t('tabImport.source.profiles', { count: group.sources.length })
      : t('tabImport.source.permissionNeeded');
    card.append(logo, name, count);
    card.addEventListener('click', () => selectBrowser(group.key));
    browserListEl.append(card);
  }
}

// Roving focus keeps the next Tab on the selected browser's profiles.
browserListEl.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const keys = {ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1};
  const delta = keys[event.key];
  if (!delta) return;
  const cards = [...browserListEl.querySelectorAll('[role="radio"]')];
  const index = cards.indexOf(event.target);
  if (index < 0) return;
  event.preventDefault();
  const next = cards[(index + delta + cards.length) % cards.length];
  next.focus();
  next.click();
});

async function loadSources() {
  if (!api) return;
  browserListEl.replaceChildren();
  profileSectionEl.hidden = true;
  const loading = document.createElement('p');
  loading.className = 'section-hint';
  loading.textContent = t('tabImport.source.loading');
  browserListEl.append(loading);
  try {
    sourceBrowserGroups = groupedSources(await api.sources());
    if (!sourceBrowserGroups.length) {
      const browsers = new Intl.ListFormat(blancI18n.formatLocale(), { style: 'long', type: 'conjunction' })
        .format(SUPPORTED_BROWSER_NAMES);
      loading.textContent = t('tabImport.source.none', { browsers });
      return;
    }
    renderBrowserCards();
    selectBrowser((sourceBrowserGroups.find(group => group.sources.length) ?? sourceBrowserGroups[0]).key);
  } catch {
    loading.textContent = t('tabImport.source.loadFailed');
  }
}

function showQuitGate(id, label, result, browserName = label) {
  clearRecovery();
  sourceRecoveryEl.hidden = false;
  for (const button of sourceListEl.querySelectorAll('.tab-import-source-btn')) {
    const waiting = button.dataset.sourceId === String(id);
    button.disabled = true;
    button.classList.toggle('waiting', waiting);
    if (waiting) button.setAttribute('aria-busy', 'true');
  }
  const title = document.createElement('strong');
  title.textContent = t('tabImport.quit.title', { browser: browserName });
  const count = Number(result.recoverableTabCount) || 0;
  const copy = document.createElement('p');
  copy.textContent = count
    ? t('tabImport.quit.body', { count, browser: browserName })
    : t('tabImport.quit.bodyNoCount', { browser: browserName });
  const note = document.createElement('p');
  note.className = 'section-hint';
  note.textContent = t('tabImport.quit.note', { browser: browserName });
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'tab-import-primary';
  retry.textContent = t('tabImport.quit.retry', { browser: browserName });
  retry.addEventListener('click', () => openSource(id, label, {
    afterQuit: true,
    browserName,
  }));
  sourceRecoveryEl.append(title, copy, note, retry);
  retry.focus();
  setStatus();
}

function sourceError(result, label, afterQuit, browserName = label) {
  if (afterQuit && ['source-locked', 'source-saving', 'incomplete-session', 'missing-session-marker', 'invalid-session', 'invalid-session-header', 'invalid-session-command', 'unsupported-session-version', 'unreadable', 'permission'].includes(result.error)) {
    return t('tabImport.error.notReadable', { source: label, browser: browserName });
  }
  const source = { source: label };
  return ({
    'source-unavailable': t('tabImport.error.sourceGone'),
    permission: t('tabImport.error.permission'),
    'session-too-large': t('tabImport.error.sessionTooLarge'),
    'too-many-candidates': t('tabImport.error.tooManyTabs', { limit: 500 }),
    'encrypted-session': t('tabImport.error.encrypted', source),
    empty: t('tabImport.error.empty', source),
    unreadable: t('tabImport.error.unreadable', source),
  })[result.error] ?? t('tabImport.error.readFailed', source);
}

async function openSource(id, label, { afterQuit = false, browserName = label } = {}) {
  if (!api) return;
  clearRecovery();
  setStatus(afterQuit ? t('tabImport.status.checking', { source: label }) : t('tabImport.status.reading', { source: label }));
  for (const button of sourceListEl.querySelectorAll('button')) button.disabled = true;
  try {
    const result = await api.openSource(id, { afterQuit });
    if (result.error === 'source-locked' && !afterQuit && result.recoverable === true) {
      showQuitGate(id, label, result, browserName);
      return;
    }
    if (result.error) {
      setStatus(sourceError(result, label, afterQuit, browserName));
      return;
    }
    sessionId = result.sessionId;
    generation = result.generation;
    candidates = result.candidates ?? [];
    sourceWindowCount = Number(result.windowCount) || 0;
    unsupportedCount = Number(result.excludedCount) || 0;
    leftOutCount = Number(result.leftOutCount) || 0;
    proposal = null;
    originalProposal = null;
    renderTabs();
    setStep('tabs');
    setStatus();
  } catch {
    setStatus(t('tabImport.error.readFailed', { source: label }));
  } finally {
    const waitingForQuit = !sourceRecoveryEl.hidden;
    for (const button of sourceListEl.querySelectorAll('button')) {
      button.disabled = waitingForQuit;
    }
  }
}

function selectionPayload() {
  return {
    selectedIds: candidates.filter((candidate) => candidate.selected && !candidate.excluded)
      .map((candidate) => candidate.candidateId),
    excludedIds: candidates.filter((candidate) => candidate.excluded)
      .map((candidate) => candidate.candidateId),
  };
}

async function syncSelection({ keepProposal = false } = {}) {
  if (!api || !sessionId) return null;
  const ticket = ++selectionSync;
  try {
    const result = await api.setSelection(sessionId, selectionPayload());
    if (ticket !== selectionSync) return null;
    if (result.error) {
      setStatus(result.error === 'session-unavailable'
        ? t('tabImport.status.expired')
        : t('tabImport.status.selectionFailed'));
      return null;
    }
    generation = result.generation ?? generation;
    if (result.candidates) candidates = result.candidates;
    if (!keepProposal) {
      proposal = null;
      originalProposal = null;
    }
    return result;
  } catch {
    if (ticket === selectionSync) setStatus(t('tabImport.status.selectionFailed'));
    return null;
  }
}

function selectedCount() {
  return candidates.filter((candidate) => candidate.selected && !candidate.excluded).length;
}

function setCandidateMeta(el, candidate, { sourceGroup = true } = {}) {
  const parts = [candidate.hostname || t('tabImport.tab.site')];
  if (sourceGroup && candidate.sourceGroupName) parts.push(t('tabImport.tab.sourceGroup', { group: candidate.sourceGroupName }));
  if (candidate.pinned) parts.push(t('tabImport.tab.pinned'));
  el.textContent = parts.join(' · ');
  // A line that is only the tab's host is data.
  el.toggleAttribute('data-i18n-ignore', parts.length === 1 && !!candidate.hostname);
}

function candidateRow(candidate, selectable = true) {
  const row = document.createElement(selectable ? 'label' : 'div');
  row.className = `row ${selectable ? 'tab-import-preview-row' : 'tab-import-review-row'}`;
  if (selectable) {
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'tab-import-row-check';
    checkbox.dataset.candidate = candidate.candidateId;
    checkbox.checked = candidate.selected && !candidate.excluded;
    checkbox.setAttribute('aria-label', t('tabImport.tab.bring', { title: candidate.title || candidate.hostname || t('tabImport.tab.untitled') }));
    checkbox.addEventListener('change', async () => {
      candidate.selected = checkbox.checked;
      if (checkbox.checked) candidate.excluded = false;
      await syncSelection();
      renderTabs();
    });
    row.append(checkbox);
  }
  const main = document.createElement('div');
  main.className = 'main';
  const title = document.createElement('span');
  title.className = 'title';
  title.textContent = candidate.title || candidate.hostname || t('tabImport.tab.untitled');
  // The tab's own title or host.
  if (candidate.title || candidate.hostname) title.dataset.i18nIgnore = '';
  const meta = document.createElement('span');
  meta.className = 'meta';
  // Organize rows already show their group in the heading and the move menu.
  setCandidateMeta(meta, candidate, { sourceGroup: selectable });
  main.append(title, meta);
  row.append(main);
  return row;
}

function renderTabs() {
  // Selection sync can replace the candidates. Keep keyboard focus on the
  // current row without pulling the sheet away from the user's scroll point.
  const focusedId = document.activeElement?.dataset.candidate;
  tabsListEl.replaceChildren();
  if (leftOutCount) {
    // Said first: with 500 rows below, a note under them would never be read.
    const note = document.createElement('p');
    note.className = 'section-hint tab-import-over-limit-note';
    note.textContent = t('tabImport.tabs.overLimit', { total: candidates.length + leftOutCount, limit: candidates.length });
    tabsListEl.append(note);
  }
  const windows = new Map();
  const ordered = [...candidates].sort((a, b) =>
    a.sourceWindow - b.sourceWindow || a.sourceTabOrder - b.sourceTabOrder);
  for (const candidate of ordered) {
    if (!windows.has(candidate.sourceWindow)) windows.set(candidate.sourceWindow, []);
    windows.get(candidate.sourceWindow).push(candidate);
  }
  for (const [windowNumber, tabs] of windows) {
    const section = document.createElement('section');
    section.className = 'tab-import-window';
    const heading = document.createElement('div');
    heading.className = 'tab-import-window-heading';
    const title = document.createElement('h3');
    title.textContent = sourceWindowCount > 1 ? t('tabImport.tabs.window', { number: windowNumber }) : t('tabImport.tabs.openTabs');
    const count = document.createElement('span');
    count.textContent = t('tabImport.tabs.count', { count: tabs.length });
    heading.append(title, count);
    const list = document.createElement('div');
    list.className = 'row-list';
    for (const candidate of tabs) list.append(candidateRow(candidate));
    section.append(heading, list);
    tabsListEl.append(section);
  }
  if (unsupportedCount) {
    const note = document.createElement('p');
    note.className = 'section-hint tab-import-unsupported-note';
    note.textContent = t('tabImport.tabs.unsupported', { count: unsupportedCount });
    tabsListEl.append(note);
  }
  const count = selectedCount();
  selectedCountEl.textContent = t('tabImport.tabs.selected', { selected: count, total: candidates.length });
  if (focusedId) {
    tabsListEl.querySelector(`[data-candidate="${CSS.escape(focusedId)}"]`)?.focus({ preventScroll: true });
  }
  const focused = document.activeElement;
  selectAllBtn.disabled = count === candidates.length;
  selectNoneBtn.disabled = count === 0;
  // Disabling the button that was just pressed would drop keyboard focus.
  if (focused?.disabled) (focused === selectAllBtn ? selectNoneBtn : selectAllBtn).focus();
  continueToOrganizeBtn.disabled = count < 1;
}

async function selectAll(value) {
  for (const candidate of candidates) {
    candidate.selected = value;
    candidate.excluded = false;
  }
  renderTabs();
  await syncSelection();
  renderTabs();
}

async function beginOrganize() {
  if (!sessionId || selectedCount() < 1) return;
  continueToOrganizeBtn.disabled = true;
  setStatus(t('tabImport.status.preparing'));
  try {
    const result = await api.suggestSourceGroups(sessionId);
    if (result.error) {
      setStatus(t('tabImport.status.prepareFailed'));
      return;
    }
    proposal = cloneProposal(result.proposal);
    originalProposal = cloneProposal(result.proposal);
    renderOrganize();
    setStep('organize');
    setStatus();
  } finally {
    continueToOrganizeBtn.disabled = selectedCount() < 1;
  }
}

function removeFromProposal(candidateId) {
  for (const group of proposal.groups) {
    group.candidateIds = group.candidateIds.filter((id) => id !== candidateId);
  }
  proposal.ungroupedCandidateIds = proposal.ungroupedCandidateIds.filter((id) => id !== candidateId);
}

async function moveCandidate(candidateId, lane, restoring = false) {
  const candidate = candidates.find((item) => item.candidateId === candidateId);
  if (!candidate || !proposal) return;
  const oldProposal = cloneProposal(proposal);
  const oldSelection = { selected: candidate.selected, excluded: candidate.excluded };
  removeFromProposal(candidateId);
  candidate.excluded = lane === EXCLUDED_LANE;
  candidate.selected = lane !== EXCLUDED_LANE;
  if (lane === UNGROUPED_LANE) proposal.ungroupedCandidateIds.push(candidateId);
  else if (lane !== EXCLUDED_LANE) {
    const group = proposal.groups.find((item) => item.suggestionId === lane);
    if (!group) {
      proposal = oldProposal;
      Object.assign(candidate, oldSelection);
      return;
    }
    group.candidateIds.push(candidateId);
  }
  if (!await syncSelection({ keepProposal: true })) {
    proposal = oldProposal;
    const current = candidates.find((item) => item.candidateId === candidateId);
    if (current) Object.assign(current, oldSelection);
  } else {
    announce(restoring ? t('tabImport.organize.restored') : t('tabImport.organize.moved'));
  }
  renderOrganize();
}

async function restoreCandidate(candidateId) {
  let lane = proposalLaneFor(originalProposal, candidateId) ?? UNGROUPED_LANE;
  if (lane !== UNGROUPED_LANE && !proposal.groups.some((group) => group.suggestionId === lane)) {
    const original = originalProposal?.groups?.find((group) => group.suggestionId === lane);
    if (original) proposal.groups.push({ ...original, candidateIds: [] });
    else lane = UNGROUPED_LANE;
  }
  await moveCandidate(candidateId, lane, true);
}

function moveSelect(candidate) {
  const select = document.createElement('select');
  select.className = 'tab-import-move-select';
  select.setAttribute('aria-label', t('tabImport.organize.move', { title: candidate.title || candidate.hostname || t('tabImport.tab.untitled') }));
  for (const group of proposal.groups) {
    const option = document.createElement('option');
    option.value = group.suggestionId;
    option.textContent = group.name;
    option.dataset.i18nIgnore = ''; // a group's name
    select.append(option);
  }
  for (const [value, label] of [[UNGROUPED_LANE, t('tabImport.organize.ungroupedOption')], [EXCLUDED_LANE, t('tabImport.organize.leaveOut')]]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.append(option);
  }
  select.value = candidate.excluded ? EXCLUDED_LANE : (proposalLaneFor(proposal, candidate.candidateId) ?? UNGROUPED_LANE);
  select.addEventListener('change', () => moveCandidate(candidate.candidateId, select.value));
  return select;
}

function organizeRow(candidate) {
  const row = candidateRow(candidate, false);
  const actions = document.createElement('div');
  actions.className = 'tab-import-review-actions';
  actions.append(moveSelect(candidate));
  const current = candidate.excluded ? EXCLUDED_LANE : proposalLaneFor(proposal, candidate.candidateId);
  const original = proposalLaneFor(originalProposal, candidate.candidateId) ?? UNGROUPED_LANE;
  if (current !== original) {
    if (candidate.sourceGroupName) setCandidateMeta(row.querySelector('.meta'), candidate);
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 'tab-import-restore-btn';
    restore.textContent = t('tabImport.organize.restore');
    restore.addEventListener('click', () => restoreCandidate(candidate.candidateId));
    actions.append(restore);
  }
  row.append(actions);
  return row;
}

function removeGroup(group) {
  proposal.groups = proposal.groups.filter((item) => item.suggestionId !== group.suggestionId);
  for (const id of group.candidateIds) {
    if (!proposal.ungroupedCandidateIds.includes(id)) proposal.ungroupedCandidateIds.push(id);
  }
  announce(t('tabImport.organize.removed', { group: group.name }));
  renderOrganize();
}

function groupSection(group, byId) {
  const section = document.createElement('section');
  section.className = 'tab-import-review-group';
  section.dataset.confidence = group.confidence === 'review' ? 'review' : 'solid';
  const heading = document.createElement('div');
  heading.className = 'tab-import-review-heading';
  const input = document.createElement('input');
  input.className = 'tab-import-group-name';
  input.value = group.name;
  input.maxLength = MAX_GROUP_NAME_LENGTH;
  input.setAttribute('aria-label', t('tabImport.organize.rename', { group: group.name }));
  const badge = document.createElement('span');
  badge.className = 'tab-import-confidence';
  badge.textContent = group.confidence === 'high' ? t('tabImport.organize.fromSource') : t('tabImport.organize.new');
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'tab-import-restore-btn';
  remove.textContent = t('tabImport.organize.removeGroup');
  remove.addEventListener('click', () => removeGroup(group));
  heading.append(input, badge, remove);
  const error = document.createElement('p');
  error.className = 'tab-import-name-error';
  input.addEventListener('input', () => {
    const issue = groupNameError(input.value, group.suggestionId);
    input.setCustomValidity(issue);
    error.textContent = issue;
    continueToReviewBtn.disabled = !!issue || !!dispositionIssue();
  });
  input.addEventListener('change', () => {
    const issue = groupNameError(input.value, group.suggestionId);
    if (issue) return;
    group.name = normalizeReviewGroupName(input.value);
    renderOrganize();
  });
  section.append(heading, error);
  if (group.candidateIds.length < 2) {
    const warning = document.createElement('p');
    warning.className = 'tab-import-group-warning';
    warning.textContent = t('tabImport.organize.tooSmall');
    section.append(warning);
  }
  const list = document.createElement('div');
  list.className = 'row-list';
  for (const id of group.candidateIds) {
    const candidate = byId.get(id);
    if (candidate) list.append(organizeRow(candidate));
  }
  section.append(list);
  return section;
}

function laneSection(title, ids, byId, className = '') {
  const section = document.createElement('section');
  section.className = `tab-import-review-group tab-import-review-lane ${className}`.trim();
  const headingRow = document.createElement('div');
  headingRow.className = 'tab-import-lane-heading';
  const heading = document.createElement('h3');
  heading.className = 'section-title';
  heading.textContent = title;
  const count = document.createElement('span');
  count.className = 'tab-import-lane-count';
  count.textContent = t('tabImport.tabs.count', { count: ids.length });
  headingRow.append(heading, count);
  section.append(headingRow);
  const list = document.createElement('div');
  list.className = 'row-list';
  if (!ids.length) {
    const empty = document.createElement('p');
    empty.className = 'section-hint';
    empty.textContent = t('tabImport.organize.empty');
    list.append(empty);
  } else {
    for (const id of ids) {
      const candidate = byId.get(id);
      if (candidate) list.append(organizeRow(candidate));
    }
  }
  section.append(list);
  return section;
}

function renderOrganize() {
  organizeBoardEl.replaceChildren();
  if (!proposal) return;
  const issue = dispositionIssue();
  continueToReviewBtn.disabled = !!issue;
  if (issue) {
    const warning = document.createElement('p');
    warning.className = 'tab-import-review-warning';
    warning.textContent = issue;
    organizeBoardEl.append(warning);
  }
  const byId = new Map(candidates.map((candidate) => [candidate.candidateId, candidate]));
  for (const group of proposal.groups) organizeBoardEl.append(groupSection(group, byId));
  organizeBoardEl.append(laneSection(t('tabImport.organize.ungrouped'), proposal.ungroupedCandidateIds, byId));
  const excluded = candidates.filter((candidate) => candidate.excluded)
    .map((candidate) => candidate.candidateId);
  if (excluded.length) organizeBoardEl.append(laneSection(t('tabImport.organize.leftOut'), excluded, byId, 'excluded'));
}

function createGroup(name) {
  const normalized = normalizeReviewGroupName(name);
  const issue = proposal.groups.length >= MAX_GROUPS
    ? t('tabImport.groupName.limit', { max: MAX_GROUPS })
    : groupNameError(normalized, '__new__');
  if (issue) {
    setStatus(issue);
    newGroupNameEl.focus();
    return;
  }
  proposal.groups.push({
    suggestionId: `manual-${crypto.randomUUID()}`,
    name: normalized,
    candidateIds: [],
    confidence: 'review',
  });
  newGroupNameEl.value = '';
  announce(t('tabImport.organize.created', { group: normalized }));
  renderOrganize();
}

function renderReview() {
  reviewSummaryEl.replaceChildren();
  const counts = reviewCounts(proposal);
  const metrics = document.createElement('div');
  metrics.className = 'tab-import-summary-metrics';
  // Each number is drawn large on its own; its caption still agrees with it.
  for (const [value, label] of [
    [counts.tabs, t('tabImport.review.quietTabs', { count: counts.tabs })],
    [counts.groups, t('tabImport.review.groups', { count: counts.groups })],
    [counts.ungrouped, t('tabImport.review.ungrouped', { count: counts.ungrouped })],
  ]) {
    const metric = document.createElement('div');
    const number = document.createElement('strong');
    number.textContent = String(value);
    const caption = document.createElement('span');
    caption.textContent = label;
    metric.append(number, caption);
    metrics.append(metric);
  }
  reviewSummaryEl.append(metrics);
  if (proposal.groups.length) {
    const list = document.createElement('ul');
    list.className = 'tab-import-summary-groups';
    for (const group of proposal.groups) {
      const item = document.createElement('li');
      item.textContent = t('tabImport.review.group', { group: group.name, count: group.candidateIds.length });
      list.append(item);
    }
    reviewSummaryEl.append(list);
  }
  applyBtn.textContent = tabImportApplyLabel(counts);
  applyBtn.disabled = !!dispositionIssue();
}

function continueToReview() {
  const issue = dispositionIssue();
  if (issue) {
    setStatus(issue);
    renderOrganize();
    return;
  }
  renderReview();
  setStep('review');
  setStatus();
}

async function applyImport() {
  if (!sessionId || !proposal || dispositionIssue()) return;
  applyBtn.disabled = true;
  setStatus(t('tabImport.status.opening'));
  try {
    const request = tabImportApplyRequest();
    if (pendingApplyPhase === 'activation') request.retryActivation = true;
    const result = await api.apply(sessionId, request);
    if (result.retryable && result.phase === 'activation') {
      pendingApplyPhase = 'activation';
      generation = result.generation ?? generation;
      setStatus(t('tabImport.status.focusFailed'));
      applyBtn.textContent = t('tabImport.review.focusFirst');
      applyBtn.disabled = false;
      return;
    }
    if (result.ok) {
      sessionId = null;
      proposal = null;
      originalProposal = null;
      setStatus();
      return;
    }
    setStatus(t('tabImport.status.openFailed'));
    applyBtn.disabled = false;
  } catch {
    setStatus(t('tabImport.status.openFailed'));
    applyBtn.disabled = false;
  }
}

selectAllBtn.addEventListener('click', () => selectAll(true));
selectNoneBtn.addEventListener('click', () => selectAll(false));
el('tabImportBackToSource').addEventListener('click', () => returnToSource());
continueToOrganizeBtn.addEventListener('click', () => beginOrganize());
el('tabImportNewGroupForm').addEventListener('submit', (event) => {
  event.preventDefault();
  createGroup(newGroupNameEl.value);
});
el('tabImportBackToTabs').addEventListener('click', () => {
  proposal = null;
  originalProposal = null;
  renderTabs();
  setStep('tabs');
  setStatus();
});
continueToReviewBtn.addEventListener('click', () => continueToReview());
el('tabImportBackToOrganize').addEventListener('click', () => {
  renderOrganize();
  setStep('organize');
  setStatus();
});
applyBtn.addEventListener('click', () => applyImport());

// Closing the sheet needs no page-side cleanup. Every close path (✕, scrim,
// Escape, tab switch) runs main's hideUtilitySheet, which destroys this
// window's import session, and reopening reloads this page from scratch.
// The bridge objects are frozen by contextBridge, so they cannot be wrapped.
setStep('source');
loadSources();
