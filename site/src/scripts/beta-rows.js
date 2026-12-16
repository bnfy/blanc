// The Betas panel on /download: a click anywhere on a beta's row opens or closes
// its details (the chevron stays the keyboard and screen-reader control), and
// each beta's "Last updated" line says how long ago its release was published.
// Without scripting the line stays hidden and the details show the release day.

const DAY = 86400000;
const relative = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// The calendar day an instant falls on in timeZone (the viewer's when
// undefined), as a whole number of days.
function dayNumber(instant, timeZone) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(instant);
  return Date.parse(`${day}T00:00:00Z`) / DAY;
}

// published: the release's exact publish time (an ISO timestamp, the data
// files' publishedAt), counted in calendar days where the viewer is, or a
// YYYY-MM-DD day (UTC), counted in UTC days.
export function updatedText(published, now = new Date(), timeZone = undefined) {
  const dateOnly = DATE_ONLY.test(published ?? '');
  const then = dateOnly ? Date.parse(`${published}T00:00:00Z`) : Date.parse(published ?? '');
  if (Number.isNaN(then)) return null;
  const days = Math.max(0, dateOnly
    ? Math.round((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - then) / DAY)
    : dayNumber(now, timeZone) - dayNumber(new Date(then), timeZone));
  if (days < 7) return relative.format(-days, 'day');
  if (days < 30) return relative.format(-Math.floor(days / 7), 'week');
  if (days < 365) return relative.format(-Math.floor(days / 30), 'month');
  return relative.format(-Math.floor(days / 365), 'year');
}

const INTERACTIVE = 'a, button, input, label, select, textarea, summary, .dl-beta-arch, .dl-linux-packages';

export function initBetaRows(root = document) {
  for (const time of root.querySelectorAll('time[data-beta-updated]')) {
    const text = updatedText(time.dateTime);
    if (!text) continue;
    time.textContent = text;
    const dateOnly = DATE_ONLY.test(time.dateTime);
    time.title = new Date(dateOnly ? `${time.dateTime}T00:00:00Z` : time.dateTime)
      .toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: dateOnly ? 'UTC' : undefined });
    time.closest('.dl-beta-updated')?.removeAttribute('hidden');
  }
  for (const row of root.querySelectorAll('.dl-beta-row')) {
    const line = row.querySelector('.dl-beta-line');
    const details = row.querySelector(':scope > .dl-beta-more');
    if (!line || !details) continue;
    line.classList.add('dl-beta-line--toggle');
    line.addEventListener('click', (event) => {
      // The second click of a double-click (selecting a word) changes nothing.
      if (event.detail > 1 || event.target.closest(INTERACTIVE)) return;
      // Leave a text selection alone.
      if (String(globalThis.getSelection?.() ?? '')) return;
      details.open = !details.open;
    });
  }
}
