import { dance } from './dancer.js';
import { ride } from './skater.js';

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
  const dismiss = demo.querySelector('.dismiss');
  const tabs = [...demo.querySelectorAll('[data-site]')];
  const address = demo.querySelector('output');
  const moving = one('.rail').src,
    quiet = '/blanc-2/Rest.svg';
  let paused = motion.matches,
    open = true;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const smooth = (x) => x * x * (3 - 2 * x);
  function choose(tab) {
    tabs.forEach((item) => item.setAttribute('aria-pressed', String(item === tab)));
    address.textContent = new URL('https://' + tab.dataset.site).href;
  }
  tabs.forEach((tab) => tab.addEventListener('click', () => choose(tab)));
  function setOpen(value) {
    open = value;
    switcher.setAttribute('aria-expanded', String(open));
    switcher.querySelector('span').textContent = open ? 'Close Island' : 'Open Island';
    render();
  }
  switcher.addEventListener('click', () => setOpen(!open));
  dismiss.addEventListener('click', () => {
    setOpen(false);
    rest.focus({ preventScroll: true });
  });
  rest.addEventListener('click', () => {
    setOpen(true);
    dismiss.focus({ preventScroll: true });
  });
  const a = one('.skate'),
    front = one('.front'),
    back = one('.back'),
    t0 = one('.t0'),
    t2 = one('.t2');
  const dancer = one('.bounce'),
    postage = one('.post-inner');
  const stage = one('.stage'),
    shell = one('.island-shell'),
    panel = one('#example');
  let arrived = false;
  function render() {
    const view = window.innerHeight;
    // Measure the two stationary anchors, never the moving surface.
    const r = start.getBoundingClientRect(),
      end = stage.getBoundingClientRect();
    const dist = Math.max(1, end.top - r.top);
    const from = Math.min(view * 0.73, r.top + window.scrollY - 10);
    // Leave room for the panel below the rail. Always finish by the
    // time the #island link reaches the section.
    const inset = end.top - demo.getBoundingClientRect().top;
    const reach = Math.min(Math.max(view * 0.54 - end.height / 2, inset), dist + from - 55);
    const raw = paused ? 1 : clamp((from - r.top) / (dist + from - reach));
    // Finish the glide before expanding. Leave a small interval between
    // opening and closing so a trackpad settling here won't retrigger it.
    const dock = 0.89;
    const t = smooth(clamp(raw / dock));
    arrived = raw >= (arrived ? dock : 0.95);
    const dx = r.left + r.width / 2 - (end.left + end.width / 2);
    const dy = r.top + r.height / 2 - (end.top + slot.offsetHeight / 2);
    const scale = r.width / Math.max(1, slot.offsetWidth);
    const exit = paused ? 0 : smooth(clamp(raw * 2.65));
    const d = dancer.getBoundingClientRect();
    // Bring the stamps in from the edges, then follow the /mail exit as the section scrolls away.
    const post = postage.getBoundingClientRect();
    const center = Math.max(0, (view - post.height) / 2);
    const travel = paused
      ? 0
      : clamp(Math.max((post.top - center) / (view - center), -post.top / (post.height * 0.85)));
    const fan = paused ? 0 : smooth(clamp((d.top + d.height * 0.8 - view * 0.78) / (0.42 * view)));
    // The bar and panel travel together, including when scrolling back
    // through an in-progress expansion. Pivot around the closed rail.
    const away = 1 - t;
    shell.style.transform = away
      ? `translate3d(${dx * away}px, ${dy * away}px, 0) scale(${1 + (scale - 1) * away}) rotate(${-8.1 * away}deg)`
      : '';
    // A jump straight back to the hero must land on the closed artwork.
    demo.classList.toggle('ready', raw > 0.35);
    demo.classList.toggle('travelling', !arrived);
    const expanded = open && arrived;
    demo.classList.toggle('collapsed', !expanded);
    panel.inert = !expanded;
    rest.classList.toggle('hide', open || !arrived);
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
    if (paused) start.after(flight);
    else slot.prepend(flight);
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
  ride(a);
  dance(dancer.querySelector('.dance'));
})();
