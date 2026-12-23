(() => {
  const footer = document.getElementById('site-footer');
  const toggle = document.getElementById('end-toggle');
  const menu = document.getElementById('end-menu');
  const subscribe = footer.querySelector('.end-subscribe');
  const signup = document.getElementById('end-signup');
  const email = document.getElementById('newsletterEmail');
  const controls = signup.querySelector('.foot-news-controls');
  const submit = controls.querySelector('button');
  function showSignup(open) {
    subscribe.hidden = open;
    signup.hidden = !open;
    subscribe.setAttribute('aria-expanded', String(open));
    if (open) email.focus();
  }
  subscribe.hidden = false;
  subscribe.addEventListener('click', () => showSignup(true));
  signup.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || submit.disabled || controls.hidden) return;
    event.preventDefault();
    event.stopPropagation();
    showSignup(false);
    subscribe.focus({ preventScroll: true });
  });
  function expand(open) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.querySelector('span').textContent = open ? 'Show less' : 'More from Blanc';
    menu.inert = !open;
    if (!open) {
      if (!submit.disabled && !controls.hidden) showSignup(false);
      return;
    }
    const bounds = footer.getBoundingClientRect();
    if (bounds.bottom > innerHeight && bounds.top > 0) {
      footer.scrollIntoView({ block: bounds.height > innerHeight ? 'start' : 'end' });
    }
  }
  function followFragment() {
    if (['#newsletter', '#newsletterEmail'].includes(location.hash)) {
      expand(true);
      if (!controls.hidden) showSignup(true);
    }
  }
  expand(false);
  toggle.hidden = false;
  // Focus after the browser has finished navigating to the form fragment.
  if (document.readyState === 'complete') followFragment();
  else window.addEventListener('pageshow', () => requestAnimationFrame(followFragment), { once: true });
  window.addEventListener('hashchange', followFragment);
  toggle.addEventListener('click', () => expand(menu.inert));
  footer.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || menu.inert) return;
    expand(false);
    toggle.focus({ preventScroll: true });
  });
})();
