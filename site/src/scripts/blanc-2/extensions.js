import { bmx } from './bmx.js';

(() => {
  const root = document.querySelector('#extensions');
  const q = (s) => root.querySelector(s),
    panel = q('#extensionsPanel'),
    scene = q('.scene'),
    reel = q('#extReel'),
    cursor = q('#extCursor'),
    pulse = q('#extPulse');
  const list = q('#extensionList'),
    detail = q('#extensionContent'),
    empty = q('#extensionEmpty'),
    search = q('#extensionSearch');
  const source = '/blanc-2/icon-sunrise-gold.png',
    clipper = '/blanc-2/notion.so.png';
  const installed = [
    ['Notion Web Clipper', 'notion', 'Save a page to your Notion workspace.'],
    ['Focus Timer', 'timer', 'Start a short focus session from any tab.'],
    ['Reading List', 'bookmark', 'Keep articles together for later.'],
  ];
  const results = [
    ['Color Picker', 'picker', 'Pick a color from a page and copy its hex value.'],
    ['Color Palette', 'palette', 'Collect colors from a page and save them as a palette.'],
    ['Contrast Check', 'contrast', 'Compare two colors to check text contrast.'],
    ['Color Notes', 'notes', 'Keep color swatches and notes together.'],
    ['Color Lens', 'lens', 'Zoom in to inspect a color on a page.'],
  ];
  function icon(key) {
    if (key === 'notion') return '<img class="extension-icon" src="' + clipper + '" alt="">';
    const art = {
      timer:
        '<rect width="48" height="48" rx="13" fill="#ff6740"/><circle cx="24" cy="26" r="14" fill="none" stroke="white" stroke-width="4"/><path d="M24 18v9l6 3M20 6h8" stroke="white" stroke-linecap="round" stroke-width="4" fill="none"/>',
      bookmark:
        '<rect width="48" height="48" rx="12" fill="#88d1a9"/><path d="M14 11h20v27l-10-7-10 7z" fill="#174c36"/>',
      picker:
        '<circle cx="24" cy="24" r="23" fill="#ffd342"/><path d="M1 24A23 23 0 0 1 24 1v23" fill="#fa6d24"/><path d="M24 24V1a23 23 0 0 1 23 23" fill="#ff4770"/><path d="M24 24h23a23 23 0 0 1-23 23" fill="#ae69fb"/><path d="M24 24v23A23 23 0 0 1 1 24" fill="#74e3ad"/><circle cx="24" cy="24" r="14" fill="white"/><path d="M28 15c5-5 10 0 5 5l-3 3 1.6 1.6-2.7 2.7-1.6-1.6-8 8-5 1 1-5 8-8-1.6-1.6 2.7-2.7L26 19Z" fill="#241d18"/>',
      palette:
        '<rect x="3" y="3" width="19" height="42" rx="6" fill="#ffd245"/><rect x="3" y="3" width="19" height="42" rx="6" fill="#ff8036" transform="rotate(38 12 36)"/><rect x="3" y="3" width="19" height="42" rx="6" fill="#f24067" transform="rotate(78 12 36)"/><circle cx="12" cy="36" r="4" fill="#ffffff"/>',
      contrast:
        '<circle cx="24" cy="24" r="22" fill="white"/><path d="M24 4a20 20 0 0 1 0 40Z" fill="#15141a"/><circle cx="24" cy="24" r="9" fill="#15141a"/><path d="M24 15a9 9 0 0 1 0 18Z" fill="white"/>',
      notes:
        '<rect x="3" y="2" width="42" height="44" rx="11" fill="#f9bd45"/><path d="M11 15h27M11 23h27M11 31h18" stroke="#382012" stroke-width="4" stroke-linecap="round"/>',
      lens: '<circle cx="20" cy="20" r="15" fill="#b1fbc8" stroke="#4ab782" stroke-width="5"/><path d="M32 32l11 11" stroke-linecap="round" stroke="#4ab782" stroke-width="8"/>',
    };
    return '<svg class="extension-icon" aria-hidden="true" viewBox="0 0 48 48">' + art[key] + '</svg>';
  }
  const settings =
    '<div class="extension-card"><div class="extension-setting">Turned on<button role="switch" aria-checked="true"></button></div><div class="extension-setting">Site access<span class="extension-access-holder"><span class="extension-access">When you click it</span></span></div><div class="extension-setting">Allow in private windows<button role="switch" aria-checked="false"></button></div></div>';
  function showDetail(item, store) {
    const [name, key, desc] = item;
    const hero =
      '<div class="extension-hero"><img class="extension-sunrise" alt="" src="' +
      source +
      '">' +
      icon(key) +
      '</div>';
    const label = '<h2>' + name + '</h2>';
    const title =
      '<div class="extension-title">' +
      (store ? label : '<div>' + label + '<span class="extension-status">On</span></div>') +
      '<button class="extension-primary">' +
      (store ? 'Open in Chrome Web Store' : 'Open') +
      '</button></div>';
    const note = store
      ? 'Chromium asks before adding an extension.'
      : 'Changes apply to every window in this profile.<br>Version 1.0 · <button class="extension-link">Chrome Web Store</button> · <button class="extension-link">See in Chrome</button>';
    detail.innerHTML =
      hero +
      title +
      (store ? '' : settings) +
      '<p class="extension-card">' +
      desc +
      '</p><div class="extension-footnote">' +
      note +
      '</div>' +
      (store
        ? ''
        : '<div class="extension-actions"><button class="extension-remove">Remove…</button></div>');
  }
  const narrow = matchMedia('(width < 760px)'),
    reduced = matchMedia('(prefers-reduced-motion:reduce)');
  let cache = '',
    zoom = 1,
    now = 0,
    playing = false,
    entered = false,
    visible = false,
    frame = 0,
    stamp = null;
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const ease = (x) => x * x * (3 - 2 * x);
  const envelope = (t, center, spread) => Math.max(0, 1 - Math.abs(t - center) / spread);
  const opener = q('#launchExtensions'),
    poster = q('#bmxScene'),
    stage = q('.ride');
  const dismiss = q('#dismissFilm'),
    esc = q('#extensionsEscape'),
    arc = q('.arc');
  const ride = bmx(q('.wheel'));
  let ridingTime = 0;
  const duration = 14000,
    riderHold = 3000,
    prelude = 3000,
    clickAt = 2380,
    escapeAt = 12860,
    landAt = 13520,
    openAt = clickAt + 55,
    openTime = 620,
    closeTime = 540;
  // A real Esc press closes the current view, even halfway through a search.
  let closingView = null,
    restoreFocus = false,
    focusDismiss = false;
  const isQuiet = () => reduced.matches || document.documentElement.classList.contains('still');
  const between = (ms, a, b) => ease(clamp((ms - a) / (b - a)));
  function draw(ms) {
    const t = Math.max(0, (closingView ?? ms) - prelude);
    const store = t >= 1940,
      typed = store ? 'color'.slice(0, Math.min(5, Math.max(0, Math.floor((t - 2870) / 137) + 1))) : '',
      loaded = t >= 3840;
    const items = store ? (loaded ? results : []) : installed;
    const selection = t >= 7350 ? 0 : t >= 5150 ? 1 : 0;
    const mobile = narrow.matches;
    const detailed = mobile && ((t >= 5150 && t < 6600) || t >= 7350);
    const signature = [store, typed, loaded, selection, detailed, mobile].join('/');
    if (cache !== signature) {
      cache = signature;
      panel.classList.toggle('show-detail', detailed);
      q('#extensionListBack').hidden = !detailed;
      q('#extensionsDiscover').setAttribute('aria-selected', String(store));
      q('#extensionsInstalled').setAttribute('aria-selected', String(!store));
      search.textContent = typed;
      search.dataset.placeholder = store ? 'Search the Chrome Web Store' : 'Search your extensions';
      q('.extension-search').classList.toggle('filled', !!typed);
      empty.hidden = !!items.length;
      empty.innerHTML =
        typed.length >= 2
          ? 'Searching Chrome Web Store…'
          : (typed
              ? 'Type at least two characters to search the Chrome Web Store.'
              : 'Search the Chrome Web Store') +
            '<br><button class="extension-link">Browse the Chrome Web Store</button>';
      list.innerHTML =
        (store ? '' : '<div class="extension-section">Extensions</div>') +
        items
          .map(
            ([name, key, desc], i) =>
              '<div class="extension-row" aria-selected="' +
              String(i === selection) +
              '">' +
              icon(key) +
              '<span class="extension-text"><span class="extension-name">' +
              name +
              '</span><span class="extension-status">' +
              (store ? desc : 'On') +
              '</span></span>' +
              (store ? '' : '<button class="extension-row-open">Open</button>') +
              '</div>',
          )
          .join('');
      q('#extensionDetail').hidden = !items.length;
      if (items.length) showDetail(items[selection], store);
    }
    q('.extension-search').classList.toggle('active-field', t >= 2740 && t < 5010);
    const bounds = reel.getBoundingClientRect();
    const W = bounds.width / zoom,
      H = bounds.height / zoom;
    const button = opener.getBoundingClientRect();
    const size = button.width / zoom;
    const launch = [
      (button.x + button.width / 2 - bounds.x) / zoom,
      (button.y + button.height / 2 - bounds.y) / zoom,
    ];

    // Read targets before writing transforms. Normalizing against the
    // panel keeps the cursor on Esc while the panel travels back.
    const windowBox = panel.getBoundingClientRect();
    function center(el, fx = 0.5, fy = 0.54) {
      const box = el?.getBoundingClientRect();
      if (!box?.width) return null;
      return [
        W * (box.x - windowBox.x + box.width * fx) / windowBox.width,
        H * (box.y - windowBox.y + box.height * fy) / windowBox.height,
      ];
    }
    const exitPoint = center(esc, 0.5, 0.5);
    const dismissWidth = esc.offsetWidth + 8;
    const dismissHeight = esc.offsetHeight + 8;
    const discover = center(q('#extensionsDiscover')),
      field = center(q('.extension-search'), 0.46),
      primary = center(q('.extension-primary'), 0.7);
    const detailPoint = primary || [W * 0.73, H * 0.52];
    const listRect = center(q('.extension-catalog'), 0.34, 0) || [W * 0.24, mobile ? 150 : 70];
    const row = (i) => center(list.children[i], 0.54) || [listRect[0], listRect[1] + 36 + 56 * i];
    const second = row(1),
      first = row(0);
    const backPoint = center(q('#extensionListBack')) || [28, 29];

    // A single path in both directions, from the exact bounds of the
    // puzzle button to the full window. Let its contents follow the edges.
    const opening = clamp((ms - openAt) / openTime);
    const progress = Math.min(opening, clamp((landAt - ms) / closeTime));
    const unfold = ease(1 - (1 - progress) ** 1.8);
    const folded = 1 - unfold;
    const sx = unfold + folded * size / W;
    const sy = unfold + folded * size / H;
    const offsetX = (launch[0] - W / 2) * folded;
    const offsetY = (launch[1] - H / 2) * folded;
    const fade = between(progress, 0.06, 0.47);
    const escPress = envelope(ms, escapeAt, 118);
    const escHover =
      between(ms, escapeAt - 360, escapeAt - 215) * (1 - between(ms, escapeAt + 70, escapeAt + 250));
    const landed = between(ms, landAt - 210, landAt - 35) * (1 - between(ms, landAt - 35, landAt + 250));
    esc.style.transform = 'scale(' + (1 - 0.115 * escPress) + ')';
    esc.style.backgroundColor = 'rgba(240,213,159,' + (0.14 * escHover + 0.15 * escPress) + ')';
    esc.style.borderColor = 'rgba(229,197,123,' + (0.16 + 0.64 * escHover) + ')';
    const fresh = loaded ? clamp((t - (t >= 7350 ? 7350 : t >= 5150 ? 5150 : 3840)) / 310) : 1;
    const impact = envelope(ms, clickAt, 125);
    const hover = between(ms, 1660, 1870) * (1 - between(ms, clickAt + 45, clickAt + 190));
    const tooltip = between(ms, 1830, 2010) * (1 - between(ms, clickAt - 20, clickAt + 50));
    opener.style.setProperty('--press', String(1 - 0.21 * impact + 0.095 * landed));
    opener.style.setProperty('--light', String(0.15 * hover + 0.19 * impact + 0.21 * landed));
    opener.style.setProperty('--tip', String(tooltip));
    poster.style.opacity = 1 - fade;
    const covered = fade >= 0.5 || (ms >= escapeAt && ms < landAt);
    if (poster.inert !== covered) poster.inert = covered;
    arc.style.opacity = between(progress, 0.4, 0.87);
    panel.style.opacity = between(progress, 0, 0.17);
    panel.style.transform = `translateX(-50%) translate(${offsetX}px, ${offsetY}px) scale(${sx}, ${sy})`;
    panel.style.borderRadius = 18 + 66 * folded + 'px';
    panel.style.setProperty('--reveal', between(progress, 0.115, 0.595));
    detail.style.opacity = 0.3 + 0.7 * ease(fresh);
    detail.style.transform = 'translateY(' + (1 - ease(fresh)) * 6 + 'px)';
    const hideDismiss = opening < 1 || ms >= escapeAt;
    if (dismiss.hidden !== hideDismiss) dismiss.hidden = hideDismiss;
    if (!dismiss.hidden) {
      if (focusDismiss) {
        dismiss.focus({ preventScroll: true });
        focusDismiss = false;
      }
      dismiss.style.left = exitPoint[0] - dismissWidth / 2 + 'px';
      dismiss.style.top = exitPoint[1] - dismissHeight / 2 + 'px';
      dismiss.style.width = dismissWidth + 'px';
      dismiss.style.height = dismissHeight + 'px';
    }
    const leadIn = between(ms, 1010, 1820);
    const target = [launch[0] + size * 0.13, launch[1] + size * 0.12];
    const startX = launch[0] + Math.min(W * 0.16, 124 / zoom),
      startY = launch[1] + Math.min(H * 0.09, 50 / zoom);
    const handoff = between(ms, clickAt + 195, prelude + 420);
    const rest = [
      target[0] + (W * 0.55 - target[0]) * handoff,
      target[1] + (H * 0.49 - target[1]) * handoff,
    ];
    const keys = [
      [0, rest],
      [795, rest],
      [1800, discover],
      [2050, discover],
      [2610, field],
      [3790, field],
      [3990, field],
      [4920, second],
      [5150, second],
      [5270, second],
      [5900, mobile ? backPoint : [W * 0.54, H * 0.64]],
      [6600, mobile ? backPoint : [W * 0.54, H * 0.64]],
      [7260, first],
      [7420, first],
      [8520, detailPoint],
      [9000, detailPoint],
      [9590, exitPoint],
      [duration - prelude, exitPoint],
    ];
    let j = 1;
    while (j < keys.length - 1 && keys[j][0] < t) j++;
    const [a, p] = keys[j - 1],
      [b, n] = keys[j],
      f = ease(clamp((t - a) / (b - a)));
    let x = p[0] + (n[0] - p[0]) * f,
      y = p[1] + (n[1] - p[1]) * f;
    if (ms < clickAt) {
      x = startX + (target[0] - startX) * leadIn;
      y = startY + (target[1] - startY) * leadIn - 15 * Math.sin(leadIn * Math.PI);
    }
    if (t >= 9000 && t < 9590) x += Math.sin(f * Math.PI) * Math.min(23, W * 0.04);
    const clicks = mobile ? [1940, 2740, 5150, 6600, 7350] : [1940, 2740, 5150, 7350];
    const push = Math.max(impact, escPress, ...clicks.map((c) => envelope(t, c, 115)));
    const recent = clicks.filter((c) => t >= c).pop();
    const isLaunch = recent === undefined;
    const ripple =
      ms >= escapeAt
        ? clamp((ms - escapeAt) / 270)
        : clamp((isLaunch ? ms - clickAt : t - recent) / 356);
    const pointerSize = Math.min(1, 0.83 / zoom) * (mobile ? 0.85 : 1);
    cursor.style.transform =
      'translate(' + (x - 3) + 'px,' + (y - 3) + 'px) scale(' + pointerSize * (1 - 0.2 * push) + ')';
    cursor.style.opacity =
      closingView !== null || (!playing && isQuiet())
        ? 0
        : between(ms, 920, 1170) *
          (1 - between(ms, escapeAt + 92, escapeAt + 300)) *
          (mobile
            ? Math.min(1, Math.abs(t - 5150) / 170, Math.abs(t - 6600) / 170, Math.abs(t - 7350) / 170)
            : 1);
    const hit = ms >= escapeAt ? exitPoint : isLaunch ? launch : [x, y];
    pulse.style.transform =
      'translate(' +
      (hit[0] - 25) +
      'px,' +
      (hit[1] - 25) +
      'px) scale(' +
      (0.12 + ripple * (isLaunch ? 0.92 : 0.8)) +
      ')';
    pulse.style.opacity = ms < clickAt ? 0 : (1 - ripple) ** 2 * 0.72;
  }

  function measure() {
    zoom = narrow.matches ? 1 : scene.clientWidth / 880;
    reel.style.setProperty('--zoom', zoom);
    cache = '';
    draw(Math.min(now, duration));
  }
  function tick(ts) {
    if (!playing || !visible || document.hidden || isQuiet()) {
      stamp = null;
      return;
    }
    const before = now;
    const delta = stamp === null ? 0 : Math.min(ts - stamp, 80);
    now += delta;
    stamp = ts;
    // The rider settles through the hold and cursor lead-in as one shot.
    if (now >= duration + riderHold) now %= duration + riderHold;
    if (now < duration) draw(now);
    else if (before < duration) {
      draw(duration);
      if (restoreFocus) opener.focus({ preventScroll: true });
      closingView = null;
      restoreFocus = false;
    }
    if (poster.style.opacity !== '0') {
      ridingTime += delta / 1000;
      ride(ridingTime);
    } else {
      // Reset the approach only when the rider is completely covered.
      ridingTime = 0;
    }
    frame = requestAnimationFrame(tick);
  }
  function animate(run) {
    cancelAnimationFrame(frame);
    stamp = null;
    playing = run && !isQuiet();
    if (playing && visible && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function seek(value, run) {
    closingView = null;
    restoreFocus = false;
    focusDismiss = false;
    if (value === 0 || isQuiet()) {
      ridingTime = isQuiet() ? 1.6 : 0;
      ride(ridingTime, true);
    }
    now = value;
    animate(run);
    draw(now);
  }
  function keepInView() {
    const r = stage.getBoundingClientRect();
    if (r.top >= -1 && r.bottom <= innerHeight + 2) return;
    const offset = r.top - Math.max(8, (innerHeight - r.height) / 2);
    if (Math.abs(offset) > 2)
      window.scrollBy({ top: offset, behavior: isQuiet() ? 'instant' : 'smooth' });
  }
  function startHere() {
    keepInView();
    entered = true;
    if (isQuiet()) {
      seek(prelude + 8900, false);
      dismiss.focus({ preventScroll: true });
    } else {
      seek(clickAt, true);
      focusDismiss = true;
    }
  }
  function returnToBMX(restore) {
    if (now >= escapeAt) return;
    if (isQuiet() || now <= openAt) {
      seek(duration, !isQuiet());
      if (restore) opener.focus({ preventScroll: true });
      return;
    }
    closingView = now;
    restoreFocus = restore;
    // Esc during expansion reverses from the currently visible size.
    now = now < openAt + openTime
      ? landAt - closeTime * ((now - openAt) / openTime)
      : escapeAt;
    draw(now);
    animate(true);
  }
  opener.addEventListener('click', startHere);
  dismiss.addEventListener('click', () => returnToBMX(true));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && visible && now > clickAt && now < escapeAt) {
      e.preventDefault();
      returnToBMX(root.contains(document.activeElement));
    }
  });
  function motionSetting(quiet) {
    if (quiet) {
      const showDetail = now >= openAt + openTime && now < escapeAt;
      seek(showDetail ? prelude + 8900 : 0, false);
    } else if (entered && visible) seek(0, true);
    else visibility();
  }
  document.addEventListener('blanc-motion', (e) => motionSetting(e.detail));
  reduced.addEventListener('change', (e) => motionSetting(e.matches));
  document.addEventListener('visibilitychange', () => animate(playing));
  ride(isQuiet() ? 1.6 : 0, true);
  new ResizeObserver(measure).observe(stage);
  measure();
  document.fonts.ready.then(measure);
  function visibility() {
    const area = stage.getBoundingClientRect(),
      puzzle = opener.getBoundingClientRect();
    const amount = Math.min(innerHeight, area.bottom) - Math.max(0, area.top);
    const onScreen = amount > Math.min(area.height, innerHeight) * 0.28;
    const ready =
      amount >= Math.min(area.height, innerHeight) * 0.7 &&
      puzzle.bottom < innerHeight * 0.97 &&
      puzzle.top > 0;
    if (visible !== onScreen) {
      visible = onScreen;
      animate(playing);
    }
    if (!visible && entered && amount <= 0) {
      entered = false;
      seek(0, false);
    }
    if (!entered && ready && !isQuiet()) {
      entered = true;
      animate(true);
    }
  }
  addEventListener('scroll', visibility, { passive: true });
  addEventListener('resize', visibility);
  document.querySelectorAll('a[href="#extensions"],a[href="#chromium"]').forEach((link) =>
    link.addEventListener('click', () => {
      entered = false;
      seek(0, false);
      requestAnimationFrame(visibility);
    }),
  );
  visibility();
})();
