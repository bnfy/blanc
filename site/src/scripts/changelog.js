const page = document.querySelector('.changelog-page');
const input = page.querySelector('#changelog-search');
if (input) {
  const releases = [...page.querySelectorAll('.release')].map((article) => ({
    article,
    notes: article.querySelector('details'),
    text: article.textContent.toLowerCase(),
  }));
  const filters = [...page.querySelectorAll('[data-product-filter]')];
  const tools = page.querySelector('.changelog-tools');
  const list = page.querySelector('#release-list');
  const features = page.querySelector('[data-features-toggle]');
  const expand = page.querySelector('[data-expand-releases]');
  const results = page.querySelector('#changelog-results');
  const reset = page.querySelector('.changelog-reset');
  const names = { stable: 'stable releases', desktop: 'desktop releases', iphone: 'iPhone and iPad releases', beta: 'Blanc 2 beta releases', all: 'releases' };
  const filterFor = (value) => filters.find((el) => el.dataset.productFilter === value);
  let selected = filterFor(new URLSearchParams(location.search).get('product')?.toLowerCase()) || filterFor('stable');
  let onlyFeatures = false;
  let visible = [];

  function syncExpand() {
    const label = visible.every(({ notes }) => notes.open) ? 'Collapse all' : 'Expand all';
    if (expand.textContent !== label) expand.textContent = label;
  }

  function apply(fromTools = false) {
    const belowStart = fromTools && list.getBoundingClientRect().top < tools.offsetHeight;
    const query = input.value.trim().toLowerCase();
    const products = selected.dataset.products.split(' ');
    visible = releases.filter(({ article, text }) => {
      const match = products.includes(article.dataset.product)
        && (!onlyFeatures || article.dataset.hasFeatures === 'true') && text.includes(query);
      article.hidden = !match;
      return match;
    });
    // Read the latest entry right away, or see the context of every search hit.
    visible.forEach(({ notes }, index) => { notes.open = index === 0 || !!query; });
    filters.forEach((button) => button.setAttribute('aria-pressed', String(button === selected)));
    features.setAttribute('aria-pressed', String(onlyFeatures));
    expand.hidden = !visible.length;
    syncExpand();
    reset.hidden = !!visible.length;
    reset.querySelector('p').textContent = query ? 'No releases match your search.' : 'No feature releases found.';
    const name = names[selected.dataset.productFilter];
    const noun = visible.length === 1 ? name.replace(/releases$/, 'release') : name;
    results.textContent = 'Showing ' + visible.length + ' ' + noun + (onlyFeatures ? ' with new features' : '');
    if (belowStart) list.scrollIntoView();
  }

  function remember(hash = '') {
    const url = new URL(location.href);
    const product = selected.dataset.productFilter;
    if (product === 'stable') url.searchParams.delete('product');
    else url.searchParams.set('product', product);
    url.hash = hash;
    history.replaceState(null, '', url);
  }

  function reveal() {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
    const release = releases.find(({ article }) => article.id === id);
    if (!release) return;
    if (release.article.hidden) {
      selected = filterFor('all');
      input.value = '';
      onlyFeatures = false;
      apply();
      remember(location.hash);
    }
    release.notes.open = true;
    release.article.scrollIntoView();
  }

  // A single toggle listener also covers notes opened via browser Find.
  list.addEventListener('toggle', syncExpand, true);
  expand.addEventListener('click', () => {
    const open = visible.some(({ notes }) => !notes.open);
    visible.forEach(({ notes }) => { notes.open = open; });
  });
  input.addEventListener('input', () => {
    apply(true);
    if (location.hash) remember();
  });
  filters.forEach((button) => button.addEventListener('click', () => {
    selected = button;
    apply(true);
    remember();
  }));
  features.addEventListener('click', () => {
    onlyFeatures = !onlyFeatures;
    apply();
    remember();
  });
  reset.querySelector('button').addEventListener('click', () => {
    onlyFeatures = false;
    input.value = '';
    apply();
    input.focus({ preventScroll: true });
  });

  const sheets = [...page.querySelectorAll('.calendar-sheet')];
  const latest = sheets.find((sheet) => !sheet.hidden);
  function preview(anchor) {
    for (const sheet of sheets) sheet.hidden = sheet.dataset.date !== anchor;
  }
  for (const link of page.querySelectorAll('.changelog-latest li a')) {
    const show = () => preview(link.hash.slice(1));
    const restore = () => preview(latest.dataset.date);
    link.addEventListener('pointerenter', show);
    link.addEventListener('pointerleave', restore);
    link.addEventListener('focus', show);
    link.addEventListener('blur', restore);
    link.addEventListener('click', () => {
      if (location.hash === link.hash) reveal();
    });
  }

  apply();
  reveal();
  window.addEventListener('hashchange', reveal);
  document.documentElement.dataset.changelogReady = 'true';
}
