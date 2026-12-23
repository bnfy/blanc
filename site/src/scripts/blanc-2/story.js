(() => {
  const one = (s) => document.querySelector(s);
  const root = document.documentElement;
  const demo = one('.island'),
    flight = one('.flight'),
    start = one('#start'),
    slot = one('.slot'),
    rest = one('#resting');
  const motion = matchMedia('(prefers-reduced-motion: reduce)'),
    pause = one('.pause'),
    switcher = one('#island-toggle');
  const pins = [...document.querySelectorAll('.pin')];
  const moving = one('.rail').src,
    quiet = '/blanc-2/Rest.svg';
  let paused = motion.matches,
    open = true;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const smooth = (x) => x * x * (3 - 2 * x);
  function choose(pin) {
    pins.forEach((p) => p.setAttribute('aria-pressed', String(p === pin)));
    one('output').textContent = pin.dataset.site;
  }
  pins.forEach((p) => p.addEventListener('click', () => choose(p)));
  function setOpen(value) {
    open = value;
    demo.classList.toggle('closed', !open);
    switcher.setAttribute('aria-expanded', String(open));
    switcher.querySelector('span').textContent = open ? 'Close Island' : 'Open Island';
    render();
  }
  switcher.addEventListener('click', () => setOpen(!open));
  rest.addEventListener('click', () => {
    setOpen(true);
    switcher.focus({ preventScroll: true });
  });
  const a = one('.skate'),
    front = one('.front'),
    back = one('.back'),
    t0 = one('.t0'),
    t2 = one('.t2');
  const dancer = one('.bounce'),
    postage = one('.post-inner');
  document.body.append(flight);
  flight.classList.add('moving');
  function render() {
    const view = window.innerHeight;
    const r = start.getBoundingClientRect(),
      end = slot.getBoundingClientRect();
    const dist = Math.max(1, end.top - r.top);
    const from = Math.min(view * 0.73, r.top + window.scrollY - 10);
    const reach = Math.min(view * 0.54, dist + from - 55);
    const raw = paused
      ? Number(!open && end.top < view * 0.85)
      : clamp((from - r.top) / (dist + from - reach));
    const t = smooth(clamp(raw / 0.97));
    const x = r.left + (end.left - r.left) * t,
      y = r.top + (end.top - r.top) * t;
    const w = r.width + (end.width - r.width) * t;
    const arrived =
      paused ||
      raw >= 0.976 ||
      end.top < view * 0.48 ||
      (demo.matches(':focus-within') && end.top < view * 0.65);
    const hideBar = open && arrived && !paused;
    const exit = paused ? 0 : smooth(clamp(raw * 2.65));
    const d = dancer.getBoundingClientRect();
    // Bring the stamps in from the edges, then follow the /mail exit as the section scrolls away.
    const post = postage.getBoundingClientRect();
    const center = Math.max(0, (view - post.height) / 2);
    const travel = paused
      ? 0
      : clamp(Math.max((post.top - center) / (view - center), -post.top / (post.height * 0.85)));
    const fan = paused ? 0 : smooth(clamp((d.top + d.height * 0.8 - view * 0.78) / (0.42 * view)));
    flight.style.width = r.width + 'px';
    flight.style.transform =
      'translate3d(' +
      x +
      'px,' +
      y +
      'px,0) scale(' +
      w / Math.max(1, r.width) +
      ') rotate(' +
      -8.1 * (1 - t) +
      'deg)';
    flight.style.transformOrigin = '0 0';
    const correction = (1 - t) * 0.07045 * r.width;
    flight.style.top = correction + 'px';
    flight.style.visibility = hideBar || y + w * 0.2 < 0 ? 'hidden' : 'visible';
    rest.classList.toggle('hide', open || t < 0.99);
    demo.classList.toggle('waiting', !arrived && open);
    a.style.translate = exit * 9 + '% ' + -exit * 12 + '%';
    for (const part of [a, back, front]) part.style.opacity = 1 - exit;
    if (postage.style.getPropertyValue('--travel') !== String(travel))
      postage.style.setProperty('--travel', travel);
    t0.style.translate = fan * 85 + '% ' + -fan * 38 + '%';
    t2.style.translate = -fan * 85 + '% ' + -fan * 25 + '%';
  }
  function mode() {
    pause.setAttribute('aria-pressed', String(paused));
    pause.setAttribute('aria-label', paused ? 'Play motion' : 'Pause motion');
    pause.title = pause.getAttribute('aria-label');
    root.classList.toggle('still', paused);
    document.dispatchEvent(new CustomEvent('blanc-motion', { detail: paused }));
    document.querySelectorAll('.rail').forEach((img) => (img.src = paused ? quiet : moving));
    render();
  }
  pause.addEventListener('click', () => {
    paused = !paused;
    mode();
  });
  motion.addEventListener('change', (e) => {
    paused = e.matches;
    mode();
  });
  let frame = false;
  function queue() {
    if (!frame) {
      frame = true;
      requestAnimationFrame(() => {
        frame = false;
        render();
      });
    }
  }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  addEventListener('pageshow', queue);
  document.fonts.ready.then(queue);

  mode();
})();
