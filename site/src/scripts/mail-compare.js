// The first view compares one pair. The full chart lets readers scan all
// products on one topic and open the original answers for each product.
const page = document.querySelector('.mail-compare');
const chooser = page.querySelector('[data-peer-select]');
const pair = page.querySelector('[data-mc-pair]');
const facts = page.querySelector('#mc-facts');
const chart = page.querySelector('#mc-chart');
const picker = page.querySelector('.mc-picker');
const list = picker.querySelector('[role=listbox]');
const options = [...list.querySelectorAll('[data-peer-option]')];
const url = new URL(location.href);

function showPair(option) {
  const id = option.dataset.peerOption;
  pair.dataset.peer = id;
  for (const item of options) item.setAttribute('aria-selected', String(item === option));
  for (const name of page.querySelectorAll('[data-peer-name]')) name.textContent = option.textContent.trim();
  for (const item of page.querySelectorAll('[data-service]')) {
    item.hidden = item.dataset.service !== 'blancmail' && item.dataset.service !== id;
  }
}

function topicButtons(attribute, select) {
  const buttons = [...page.querySelectorAll('[' + attribute + ']')];
  function choose(button) {
    for (const item of buttons) item.setAttribute('aria-pressed', String(item === button));
    select(button.getAttribute(attribute));
  }
  for (const button of buttons) button.addEventListener('click', () => choose(button));
  choose(buttons[0]);
}

topicButtons('data-topic', id => {
  for (const group of facts.querySelectorAll('[data-facts]')) group.hidden = group.dataset.facts !== id;
});

topicButtons('data-section', id => {
  for (const cell of chart.querySelectorAll('[data-field]')) cell.hidden = cell.dataset.field !== id;
  const count = chart.querySelectorAll('thead th:not([hidden])').length;
  for (const row of chart.querySelectorAll('.mc-expanded td')) row.colSpan = count;
});

function fitPicker() {
  if (list.hidden) return;
  // Leave room below the headline even on a phone in landscape.
  list.style.maxHeight = Math.max(112, window.innerHeight - chooser.getBoundingClientRect().bottom - 24) + 'px';
  const active = list.querySelector(':focus') ?? list.querySelector('[aria-selected=true]');
  list.scrollTop = active.offsetTop - (list.clientHeight - active.offsetHeight) / 2;
}
window.addEventListener('resize', fitPicker);

function setPickerOpen(open) {
  list.hidden = !open;
  chooser.setAttribute('aria-expanded', String(open));
  if (open) {
    fitPicker();
    list.querySelector('[aria-selected=true]').focus({preventScroll:true});
  }
}

chooser.addEventListener('click', () => setPickerOpen(list.hidden));
for (const option of options) {
  option.addEventListener('click', () => {
    showPair(option);
    setPickerOpen(false);
    chooser.focus({preventScroll:true});
    const next = new URL(location.href);
    next.searchParams.set('vs', pair.dataset.peer);
    next.hash = '';
    history.replaceState(history.state, '', next);
  });
}
picker.addEventListener('keydown', event => {
  const { key } = event;
  if ((key === 'Escape' || key === 'Tab') && !list.hidden) {
    if (key === 'Escape') event.preventDefault();
    setPickerOpen(false);
    chooser.focus({preventScroll:true});
    return;
  }
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const index = options.indexOf(document.activeElement);
  let target;
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const step = key === 'ArrowDown' ? 1 : -1;
    target = index < 0 ? list.querySelector('[aria-selected=true]') : options[(index + step + options.length) % options.length];
  } else if (key === 'Home') target = options[0];
  else if (key === 'End') target = options.at(-1);
  else if (/^[a-z]$/i.test(key)) {
    const ordered = [...options.slice(index + 1), ...options.slice(0, index + 1)];
    target = ordered.find(option => option.textContent.trim().toLowerCase().startsWith(key.toLowerCase()));
  }
  if (!target) return;
  event.preventDefault();
  if (list.hidden) setPickerOpen(true);
  target.focus();
});
function closeOutside(event) {
  if (!list.hidden && !picker.contains(event.target)) setPickerOpen(false);
}
document.addEventListener('pointerdown', closeOutside);
document.addEventListener('focusin', closeOutside);

const expanders = [...page.querySelectorAll('[data-expand]')];
for (const button of expanders) {
  button.addEventListener('click', () => {
    const expanded = facts.classList.toggle('is-detailed');
    for (const toggle of expanders) {
      toggle.setAttribute('aria-pressed', String(expanded));
      toggle.textContent = expanded ? 'Show less' : 'Show details';
    }
  });
}

for (const button of chart.querySelectorAll('[data-reveal]')) {
  const row = document.getElementById(button.getAttribute('aria-controls'));
  row.hidden = true;
  button.addEventListener('click', () => {
    row.hidden = !row.hidden;
    button.setAttribute('aria-expanded', String(!row.hidden));
  });
}
topicButtons('data-category', category => {
  for (const product of chart.tBodies) {
    product.hidden = category !== 'all' && !product.dataset.categories.split(',').includes(category);
  }
});

const requested = url.searchParams.get('vs');
showPair(options.find(option => option.dataset.peerOption === requested) ?? list.querySelector('[aria-selected=true]'));
page.classList.add('mc-ready');
if (requested === 'all' || url.hash === '#full-comparison') {
  const full = page.querySelector('#full-comparison');
  full.open = true;
  full.scrollIntoView({behavior:'instant'});
}
