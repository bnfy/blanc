// Apple-grade scroll choreography & microinteractions for /mail:
// 1. Unified 60fps scroll scrubber driving Hero portal parallax, #address
//    cinema zoom, #organize phone lift, and #mac 3-card Gmail/Proton/Blanc convergence.
// 2. IntersectionObserver staggered spring reveals ([data-reveal]).
// 3. Hero pointer-reactive 3D micro-tilt, specular sheen, and Day/Night adaptive portal.
// 4. Gliding hairline indicators (Collections/Spaces + address domains) & instant tap-to-copy.

const prefersReduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));

// ---------- 1. Staggered Scroll Reveals & Continuous Scroll Choreography ----------
if (!prefersReduced()) {
  document.documentElement.classList.add('js-motion');

  const reveals = [...document.querySelectorAll('[data-reveal]')];
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
    );
    reveals.forEach((el) => observer.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('is-in'));
  }

  // Continuous 60fps scroll-progress variables for oversized visual stages
  const hero = document.querySelector('[data-hero]');
  const heroStage = document.querySelector('[data-hero-stage]');
  const zoomStage = document.querySelector('[data-scroll-zoom]');
  const liftStage = document.querySelector('[data-scroll-lift]');
  const convergeStage = document.querySelector('[data-converge]');

  let scrollRaf = 0;
  const updateScroll = () => {
    scrollRaf = 0;
    const vh = window.innerHeight || 900;

    if (hero instanceof HTMLElement && heroStage instanceof HTMLElement) {
      const rect = hero.getBoundingClientRect();
      const p = clamp(-rect.top / Math.max(rect.height, 1));
      heroStage.style.setProperty('--hero-p', p.toFixed(4));
    }

    if (liftStage instanceof HTMLElement) {
      const rect = liftStage.getBoundingClientRect();
      const p = clamp((vh - rect.top) / (vh + rect.height));
      liftStage.style.setProperty('--lift-p', p.toFixed(4));
    }

    if (zoomStage instanceof HTMLElement) {
      const rect = zoomStage.getBoundingClientRect();
      const p = clamp((vh - rect.top) / (vh * 0.95));
      zoomStage.style.setProperty('--zoom-p', p.toFixed(4));
    }

    if (convergeStage instanceof HTMLElement) {
      const rect = convergeStage.getBoundingClientRect();
      // Start fanned wide when entering from bottom, lock neatly into 1 stack by center-top
      const raw = clamp((vh * 0.96 - rect.top) / (vh * 0.68));
      const eased = 1 - Math.pow(1 - raw, 3);
      convergeStage.style.setProperty('--cp', eased.toFixed(4));
    }
  };

  const queueScroll = () => {
    if (!scrollRaf) scrollRaf = requestAnimationFrame(updateScroll);
  };

  window.addEventListener('scroll', queueScroll, { passive: true });
  window.addEventListener('resize', queueScroll, { passive: true });
  updateScroll();
}

// ---------- 2. Hero Pointer Micro-Tilt + Adaptive Day/Night Portal ----------
const heroSection = document.querySelector('[data-hero]');
const heroStage = document.querySelector('[data-hero-stage]');
const heroTilt = document.querySelector('[data-hero-tilt]');
const heroRail = document.querySelector('[data-hero-rail]');

if (heroSection instanceof HTMLElement && heroStage instanceof HTMLElement && heroTilt instanceof HTMLElement) {
  if (finePointer() && !prefersReduced()) {
    const device = heroTilt.querySelector('.mail-device-iphone');
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let raf = 0;

    const tick = () => {
      currentX += (targetX - currentX) * 0.12;
      currentY += (targetY - currentY) * 0.12;
      heroTilt.style.transform = `translateY(calc(var(--hero-p, 0) * -14px)) rotateX(${currentX.toFixed(3)}deg) rotateY(${currentY.toFixed(3)}deg)`;
      if (Math.abs(targetX - currentX) > 0.015 || Math.abs(targetY - currentY) > 0.015) {
        raf = requestAnimationFrame(tick);
      } else {
        raf = 0;
        if (targetX === 0 && targetY === 0) heroTilt.style.transform = '';
      }
    };

    const queue = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };

    heroSection.addEventListener('pointermove', (event) => {
      const rect = heroSection.getBoundingClientRect();
      const nx = (event.clientX - rect.left) / rect.width - 0.5;
      const ny = (event.clientY - rect.top) / rect.height - 0.5;
      targetY = nx * 7.5;
      targetX = -ny * 5.5;
      if (device instanceof HTMLElement) {
        const dRect = device.getBoundingClientRect();
        const sx = Math.max(0, Math.min(100, ((event.clientX - dRect.left) / dRect.width) * 100));
        const sy = Math.max(0, Math.min(100, ((event.clientY - dRect.top) / dRect.height) * 100));
        device.style.setProperty('--sheen-x', `${sx.toFixed(1)}%`);
        device.style.setProperty('--sheen-y', `${sy.toFixed(1)}%`);
        device.style.setProperty('--sheen-o', '1');
      }
      queue();
    }, { passive: true });

    heroSection.addEventListener('pointerleave', () => {
      targetX = 0;
      targetY = 0;
      if (device instanceof HTMLElement) device.style.setProperty('--sheen-o', '0');
      queue();
    });
  }

  if (heroRail instanceof HTMLElement) {
    heroRail.hidden = false;
    const picks = [...heroRail.querySelectorAll('[data-hero-pick]')];
    const applyHeroTone = (screen) => {
      heroStage.dataset.heroTone = screen === 'welcome' ? 'dark' : 'light';
      picks.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.getAttribute('data-hero-pick') === screen)));
    };
    picks.forEach((btn) => {
      btn.addEventListener('click', () => {
        const screen = btn.getAttribute('data-hero-pick') || 'inbox';
        heroStage.dataset.heroScreen = screen;
        applyHeroTone(screen);
      });
    });

    // Keep portal lighting gently synced with the automatic 10s crossfade until clicked
    if (!prefersReduced()) {
      let autoState = 'inbox';
      const timer = window.setInterval(() => {
        if (heroStage.dataset.heroScreen) {
          window.clearInterval(timer);
          return;
        }
        autoState = autoState === 'inbox' ? 'welcome' : 'inbox';
        applyHeroTone(autoState);
      }, 5000);
    }
  }
}

// ---------- 3. Gliding Hairline Tabs (Collections/Spaces & Address Domains) ----------
const syncHairline = (container, activeEl) => {
  const indicator = container?.querySelector('[data-hairline-indicator]');
  if (!(indicator instanceof HTMLElement) || !(activeEl instanceof HTMLElement)) return;
  const hostRect = container.getBoundingClientRect();
  const rect = activeEl.getBoundingClientRect();
  indicator.style.width = `${rect.width}px`;
  indicator.style.transform = `translateX(${rect.left - hostRect.left}px)`;
  container.dataset.ready = 'true';
};

const organizeTabs = document.querySelector('[data-hairline-tabs]');
if (organizeTabs instanceof HTMLElement) {
  const inputs = [...organizeTabs.querySelectorAll('input[type="radio"]')];
  const update = () => {
    const checked = inputs.find((input) => input.checked);
    const label = checked?.closest('label');
    if (label) syncHairline(organizeTabs, label);
  };
  inputs.forEach((input) => input.addEventListener('change', update));
  window.addEventListener('resize', update, { passive: true });
  document.fonts?.ready.then(update);
  update();
}

const domainTabs = document.querySelector('[data-domain-tabs]');
const domainDisplay = document.querySelector('[data-morph-domain]');
if (domainTabs instanceof HTMLElement && domainDisplay instanceof HTMLElement) {
  const buttons = [...domainTabs.querySelectorAll('[data-morph-ending]')];
  let swapTimer = 0;

  const updateLine = () => {
    const active = buttons.find((btn) => btn.getAttribute('aria-pressed') === 'true');
    if (active) syncHairline(domainTabs, active);
  };

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      const next = button.getAttribute('data-morph-ending');
      if (!next || domainDisplay.textContent === next) return;

      buttons.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
      updateLine();

      window.clearTimeout(swapTimer);
      if (prefersReduced()) {
        domainDisplay.textContent = next;
        return;
      }

      domainDisplay.classList.add('is-switching');
      swapTimer = window.setTimeout(() => {
        domainDisplay.textContent = next;
        domainDisplay.classList.remove('is-switching');
      }, 150);
    });
  });

  window.addEventListener('resize', updateLine, { passive: true });
  document.fonts?.ready.then(updateLine);
  updateLine();
}

// ---------- 4. Instant Tap-to-Copy Sign-in Code ----------
const copyBtn = document.querySelector('[data-copy-code]');
if (copyBtn instanceof HTMLButtonElement) {
  const label = copyBtn.querySelector('[data-copy-label]');
  let resetTimer = 0;
  copyBtn.addEventListener('click', () => {
    copyBtn.dataset.copied = 'true';
    if (label) label.textContent = 'Copied ✓';
    navigator.clipboard?.writeText('482910').catch(() => {});
    window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      delete copyBtn.dataset.copied;
      if (label) label.textContent = 'Copy';
    }, 1800);
  });
}
