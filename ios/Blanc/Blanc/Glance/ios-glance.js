'use strict';

// Loaded in the head of the bundled event page, before any controls can paint.
// A Glance can stay alive in a background tab across launch day.
(() => {
  const root = document.documentElement;
  const launch = () => new Date(2027, 0, 19); // Midnight on the device, including after travel.
  let timer;

  function refresh() {
    clearTimeout(timer);
    const remaining = launch().getTime() - Date.now();
    root.toggleAttribute('data-teaser', remaining > 0);
    if (remaining > 0 && !document.hidden) {
      // Avoid the 32-bit timer limit for early builds. Wake at midnight on the last day.
      timer = setTimeout(refresh, Math.min(remaining, 24 * 60 * 60 * 1000));
    }
  }

  refresh();
  document.addEventListener('DOMContentLoaded', () => {
    const date = launch().toLocaleDateString(blancI18n.formatLocale(), {month: 'long', day: 'numeric'});
    document.getElementById('coming').textContent = blancI18n.t('ios.glanceIntro.coming', {date});
  });
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
})();
