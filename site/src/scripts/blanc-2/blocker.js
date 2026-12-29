// The 3D surface, light rig and bronze texture are shared with blanc.day.
// Follow the nine-second rotation used on Blanc's Features page.
const study = document.querySelector('#blocker .horizon-study');
const mount = study.querySelector('.horizon-turn');
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
let seen = false,
  requested = false,
  renderer,
  elapsed = 0,
  last = null,
  frame = 0;
const still = () => quiet.matches || document.documentElement.classList.contains('still');
function show(angle) {
  renderer?.turn(angle);
  study.style.setProperty('--shield-shadow', String(0.45 + 0.55 * Math.abs(Math.cos(angle))));
}
function turn(ts) {
  if (last !== null) elapsed = (elapsed + Math.min(60, ts - last)) % 9000;
  last = ts;
  show((elapsed * Math.PI * 2) / 9000);
  frame = requestAnimationFrame(turn);
}
async function sync() {
  cancelAnimationFrame(frame);
  last = null;
  if (still()) {
    elapsed = 0;
    show(0);
    return;
  }
  if (!seen || document.hidden) return;
  if (renderer) {
    frame = requestAnimationFrame(turn);
    return;
  }
  if (requested) return;
  requested = true;
  try {
    const { createShieldRenderer } = await import('../horizon-shield-renderer.js');
    renderer = await createShieldRenderer(mount);
    sync();
  } catch (error) {
    // The bronze poster is already visible on devices without WebGL.
    console.warn('Showing the still Blanc Blocker shield.', error);
  }
}
new IntersectionObserver(([entry]) => {
  seen = entry.isIntersecting;
  sync();
}).observe(study);
quiet.addEventListener('change', sync);
document.addEventListener('visibilitychange', sync);
document.addEventListener('blanc-motion', sync);
