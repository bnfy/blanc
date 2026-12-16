// Streamlined interactive filtering (All / Email services / Email apps) with
// gliding hairline indicator, plus head-to-head focus via clickable column
// headings or ?vs=<id>. Without script, the full 8-column table renders cleanly.

const table = document.querySelector('[data-mc-table]');
const controls = document.querySelector('[data-mc-controls]');
const filterGroup = document.querySelector('[data-mc-filter-group]');
const indicator = document.querySelector('[data-mc-indicator]');
const hint = document.querySelector('[data-mc-hint]');
const resetBtn = document.querySelector('[data-mc-reset]');

if (table instanceof HTMLTableElement) {
  if (controls) controls.hidden = false;
  if (hint) hint.hidden = false;

  const filterButtons = [...document.querySelectorAll('[data-mc-filter]')];
  const colButtons = [...table.querySelectorAll('[data-mc-col-btn]')];
  const cells = [...table.querySelectorAll('[data-col]')];
  const groupHeaders = [...table.querySelectorAll('.mc-group th')];
  const validVs = new Set(colButtons.map((btn) => btn.getAttribute('data-mc-col-btn')).filter(Boolean));

  let activeFilter = 'all';
  let activeVs = '';

  const syncIndicator = () => {
    if (!(filterGroup instanceof HTMLElement) || !(indicator instanceof HTMLElement)) return;
    if (activeVs) {
      filterGroup.dataset.inactive = 'true';
      return;
    }
    delete filterGroup.dataset.inactive;
    const activeBtn = filterButtons.find((btn) => btn.getAttribute('data-mc-filter') === activeFilter);
    if (!(activeBtn instanceof HTMLElement)) return;
    const hostRect = filterGroup.getBoundingClientRect();
    const rect = activeBtn.getBoundingClientRect();
    indicator.style.width = `${rect.width}px`;
    indicator.style.transform = `translateX(${rect.left - hostRect.left}px)`;
    filterGroup.dataset.ready = 'true';
  };

  const applyState = ({ syncUrl = false } = {}) => {
    let visibleCount = 0;

    for (const cell of cells) {
      const col = cell.getAttribute('data-col') || '';
      const cats = (cell.getAttribute('data-categories') || '').split(',');
      let show = true;

      if (activeVs) {
        show = col === 'blancmail' || col === activeVs;
      } else if (activeFilter !== 'all') {
        show = col === 'blancmail' || cats.includes(activeFilter);
      }

      cell.hidden = !show;
      cell.classList.toggle('is-vs-target', Boolean(activeVs) && col === activeVs);
      if (cell.tagName === 'TH' && show) visibleCount += 1;
    }

    for (const th of groupHeaders) {
      th.setAttribute('colspan', String(visibleCount + 1));
    }

    table.dataset.mode = activeVs ? 'vs' : activeFilter;

    filterButtons.forEach((btn) => {
      const id = btn.getAttribute('data-mc-filter');
      btn.setAttribute('aria-pressed', String(!activeVs && id === activeFilter));
    });

    colButtons.forEach((btn) => {
      const id = btn.getAttribute('data-mc-col-btn');
      btn.setAttribute('aria-pressed', String(id === activeVs));
    });

    if (resetBtn) resetBtn.hidden = !activeVs;
    syncIndicator();

    if (syncUrl && typeof history !== 'undefined' && history.replaceState) {
      const url = new URL(location.href);
      if (activeVs) url.searchParams.set('vs', activeVs);
      else url.searchParams.delete('vs');
      history.replaceState(null, '', url.toString());
    }
  };

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.getAttribute('data-mc-filter') || 'all';
      activeVs = '';
      applyState({ syncUrl: true });
    });
  });

  const toggleVs = (id) => {
    if (!validVs.has(id)) return;
    activeVs = activeVs === id ? '' : id;
    applyState({ syncUrl: true });
  };

  colButtons.forEach((btn) => {
    btn.addEventListener('click', () => toggleVs(btn.getAttribute('data-mc-col-btn') || ''));
  });

  resetBtn?.addEventListener('click', () => {
    activeVs = '';
    activeFilter = 'all';
    applyState({ syncUrl: true });
  });

  window.addEventListener('resize', syncIndicator, { passive: true });
  document.fonts?.ready.then(syncIndicator);

  const initialVs = new URLSearchParams(location.search).get('vs') || '';
  if (validVs.has(initialVs)) {
    activeVs = initialVs;
  }
  applyState();
}
