(async () => {
  const { t } = blancI18n;
  const list = document.getElementById('list');
  const search = document.getElementById('search');
  const clearAll = document.getElementById('clearAll');
  const clearArchive = document.getElementById('clearArchive');
  const viewVisits = document.getElementById('viewVisits');
  const viewArchived = document.getElementById('viewArchived');
  // F52: /archive opens this sheet on the Archived view.
  // Tab Archive is desktop-only; Blanc for iPhone always shows the visits.
  let archivedView = document.documentElement.dataset.platform !== 'ios'
    && new URLSearchParams(location.search).get('view') === 'archived';

  function historyRow(e) {
    const row = document.createElement('div');
    row.className = 'row';

    const main = document.createElement('div');
    main.className = 'main';
    main.dataset.i18nIgnore = ''; // the page's title and address
    const title = document.createElement('a');
    title.className = 'title';
    title.href = e.url;
    title.textContent = e.title;
    const url = document.createElement('div');
    url.className = 'url';
    url.textContent = e.url;
    main.append(title, url);

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = window.blancHistoryGroups.timeLabel(e.visitedAt, blancI18n.formatLocale());
    meta.dataset.i18nIgnore = ''; // the locale's own time format

    const actions = document.createElement('div');
    actions.className = 'actions';
    const remove = document.createElement('button');
    remove.className = 'danger';
    remove.textContent = t('history.remove');
    remove.setAttribute('aria-label', t('history.removeLabel', { title: e.title }));
    remove.addEventListener('click', async () => {
      await window.bowserPages.history.remove(e.url, e.visitedAt);
      refresh();
    });
    actions.append(remove);

    row.append(window.blancRowIcon.rowIcon(document, e.url, e.favicon), main, meta, actions);
    return row;
  }

  function archivedRow(e) {
    const row = document.createElement('div');
    row.className = 'row archived-row';

    const main = document.createElement('div');
    main.className = 'main';
    main.dataset.i18nIgnore = ''; // the page's title and address
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = e.title || e.url;
    const url = document.createElement('div');
    url.className = 'url';
    url.textContent = e.url;
    main.append(title, url);

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.dataset.i18nIgnore = ''; // a Space name and the locale's own time format
    if (e.spaceName) {
      const space = document.createElement('bdi');
      space.className = 'archive-space';
      space.textContent = e.spaceName;
      space.title = e.spaceName;
      meta.append(space);
    }
    const time = document.createElement('span');
    time.textContent = window.blancHistoryGroups.timeLabel(e.archivedAt, blancI18n.formatLocale());
    meta.append(time);

    const actions = document.createElement('div');
    actions.className = 'actions';
    const restore = document.createElement('button');
    restore.className = 'archived-restore';
    restore.textContent = t('history.archived.restore');
    restore.setAttribute('aria-label', t('history.archived.restoreLabel', { title: e.title || e.url }));
    restore.addEventListener('click', async () => {
      await window.bowserPages.archive.restore(e.id);
      refresh();
    });
    const forget = document.createElement('button');
    forget.className = 'danger';
    forget.title = t('history.remove');
    forget.setAttribute('aria-label', t('history.archived.forgetLabel', { title: e.title || e.url }));
    forget.addEventListener('click', async () => {
      await window.bowserPages.archive.forget(e.id);
      refresh();
    });
    actions.append(restore, forget);

    row.append(window.blancRowIcon.rowIcon(document, e.url, e.favicon), main, meta, actions);
    return row;
  }

  function dayHeading(group) {
    const heading = document.createElement('h2');
    heading.className = 'day-heading';
    heading.textContent = group.label;
    // Today and Yesterday come from the catalog; other days are locale dates.
    if (!group.relative) heading.dataset.i18nIgnore = '';
    if (archivedView) {
      const count = document.createElement('span');
      count.className = 'archive-count';
      count.textContent = String(group.entries.length);
      heading.append(count);
    }
    return heading;
  }

  function emptyState(message, detail) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.setAttribute('role', 'status');
    empty.textContent = message;
    if (detail) {
      const hint = document.createElement('span');
      hint.className = 'archive-hint';
      hint.textContent = detail;
      empty.append(hint);
    }
    list.append(empty);
  }

  function applyView() {
    viewVisits.setAttribute('aria-pressed', String(!archivedView));
    viewArchived.setAttribute('aria-pressed', String(archivedView));
    clearAll.hidden = archivedView;
    clearArchive.hidden = true;
    const label = t(archivedView ? 'history.archived.search' : 'history.search');
    search.placeholder = label;
    search.setAttribute('aria-label', label);
  }

  // A slow History reply must not replace the Archive after switching views.
  let requestId = 0;
  async function refresh() {
    const id = ++requestId;
    const query = search.value;
    const entries = archivedView
      ? await window.bowserPages.archive.list({ query })
      : await window.bowserPages.history.list({ query, limit: 500 });
    if (id !== requestId || query !== search.value) return;
    list.replaceChildren();
    // Clear Archive acts on every entry, even when only a few results match.
    clearArchive.hidden = !archivedView || !!query || !entries.length;
    if (entries.length === 0) {
      if (query) emptyState(t('history.noMatches'));
      else if (archivedView) emptyState(t('history.archive.empty'), t('history.archive.settings'));
      else emptyState(t('history.empty'));
      return;
    }
    // Day headings, like the visit list, keyed by when each tab was archived.
    const dated = archivedView ? entries.map((e) => ({ ...e, visitedAt: e.archivedAt })) : entries;
    for (const group of window.blancHistoryGroups.groupByDay(dated, new Date(), blancI18n.formatLocale())) {
      list.append(dayHeading(group));
      for (const e of group.entries) list.append(archivedView ? archivedRow(e) : historyRow(e));
    }
  }

  let debounce = null;
  search.addEventListener('input', () => {
    clearArchive.hidden = true;
    clearTimeout(debounce);
    debounce = setTimeout(refresh, 150);
  });

  clearAll.addEventListener('click', async () => {
    await window.bowserPages.history.clear();
    refresh();
  });

  clearArchive.addEventListener('click', async () => {
    await window.bowserPages.archive.clear();
    refresh();
  });

  function showView(archived) {
    clearTimeout(debounce);
    archivedView = archived;
    applyView();
    refresh();
  }
  viewVisits.addEventListener('click', () => showView(false));
  viewArchived.addEventListener('click', () => showView(true));

  applyView();
  refresh();
})();
