// The shared pages still own all edits, navigation and History queries.
(() => {
  const list = document.getElementById('list');
  const field = document.createElement('div');
  field.className = 'library-search';
  const visits = document.getElementById('search');
  if (visits) {
    visits.before(field);
    field.append(visits);
    visits.type = 'search';
    visits.enterKeyHint = 'search';
    return;
  }

  const {t} = blancI18n;
  const search = document.createElement('input');
  search.id = 'search';
  search.type = 'search';
  search.enterKeyHint = 'search';
  search.autocomplete = 'off';
  search.placeholder = t('favorites.manager.search');
  search.setAttribute('aria-label', search.placeholder);
  field.append(search);
  document.getElementById('favTop').after(field);

  const noMatches = document.createElement('div');
  noMatches.className = 'empty';
  noMatches.setAttribute('role', 'status');
  noMatches.textContent = t('favorites.manager.noResults');
  noMatches.hidden = true;
  list.after(noMatches);

  // Keep the original rows and their edit handlers. A refresh replaces the
  // sections (also after a sync), so reapply the current search at that point.
  function filter() {
    const query = search.value.trim().toLocaleLowerCase();
    let matches = 0;
    for (const section of list.querySelectorAll('.folder-section')) {
      const name = section.querySelector('.folder-name')?.textContent || '';
      const folderMatches = name.toLocaleLowerCase().includes(query);
      let count = 0;
      for (const row of section.querySelectorAll('.row')) {
        row.hidden = !folderMatches && !row.dataset.url.toLocaleLowerCase().includes(query)
          && !row.querySelector('.title').textContent.toLocaleLowerCase().includes(query);
        if (!row.hidden) count++;
      }
      section.hidden = !count;
      const badge = section.querySelector('.folder-count');
      if (badge) badge.textContent = String(count);
      matches += count;
    }
    const empty = list.querySelector('.empty');
    if (empty) empty.textContent = t('newtab.favorites.empty');
    noMatches.hidden = !query || matches > 0 || !!empty;
  }
  search.addEventListener('input', filter);
  new MutationObserver(filter).observe(list, {childList: true});
  filter();
})();
