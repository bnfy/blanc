import { renderResult } from './newsletter-page.js';

// Keep the plain JSON contract for the enhanced form and use the same status
// for its native POST fallback. No applicant data is used to render a page.
const outcomes = {
  received: {
    status: 202, headline: 'We got it', icon: 'check',
    copy: 'We’ll review your work and email you if the ambassador pilot looks like a fit.',
  },
  invalid: {
    status: 400, error: 'invalid application', headline: 'Check your details', icon: 'edit',
    copy: 'Check your name, email and HTTPS profile link. Your introduction needs 20 to 1,200 characters.',
  },
  unreadable: {
    status: 400, error: 'bad request', headline: 'Let’s try again', icon: 'edit',
    copy: 'We couldn’t read your application. Go back to the form and try sending it again.',
  },
  autofill: {
    status: 400, error: 'spam check', headline: 'Check autofill', icon: 'edit',
    copy: 'Autofill changed an extra field. Try entering your details by hand and sending the form again.',
  },
  limited: {
    status: 429, error: 'rate-limited', headline: 'Give it a minute', icon: 'clock',
    copy: 'We’ve received too many requests. Wait a minute before sending your application again.',
  },
  unavailable: {
    status: 503, error: 'service unavailable', headline: 'Try again later', icon: 'alert',
    copy: 'The application form is temporarily unavailable. Please try again in a little while.',
  },
  unsent: {
    status: 503, error: 'service unavailable', headline: 'We couldn’t send it', icon: 'alert',
    copy: 'Please try sending your application again later. If it still won’t go through, contact support.',
  },
};

const symbols = {
  check: '<path d="M-29 1 Q-33 -7 -25 -8 Q-21 -9 -10 6 Q20 -25 30 -23 Q35 -21 27 -13 L-5 22 Q-10 27 -15 20Z"/>',
  edit: '<path transform="rotate(38)" d="M-8 -21Q-8 -27 -2 -27H2Q8 -27 8 -21V-16H-8ZM-8 -12H8V16H-8ZM-8 20H8L0 31Z"/>',
  clock: '<g stroke="#fff9e9" stroke-width="6" fill="none" stroke-linecap="round"><circle r="23"/><path d="M0 -13V1L10 8"/></g>',
  alert: '<path d="M-7 -20Q-7 -27 0 -27T7 -20L4 5Q0 10 -4 5Z"/><circle cy="19" r="7"/>',
};

function creatorPass(icon) {
  return `
  <defs>
    <linearGradient id="pass" x2=".85" y2="1">
      <stop stop-color="#ffe18b"/><stop offset=".54" stop-color="#ffc052"/><stop offset="1" stop-color="#ff981f"/>
    </linearGradient>
    <linearGradient id="clip" x2=".8" y2="1">
      <stop stop-color="#625342"/><stop offset=".6" stop-color="#281e14"/><stop offset="1" stop-color="#423124"/>
    </linearGradient>
  </defs>
  <path class="trail" pathLength="1" stroke="#f04a0a" stroke-width="6" stroke-linecap="round"
    d="M32 197C75 239 143 205 115 169C96 143 66 179 111 211Q143 234 190 208"/>
  <g class="paper">
    <g transform="rotate(-9 270 160)">
      <path d="M268 85L229 19Q219 1 243 11L298 43Q318 53 284 91" stroke="#cf4007" stroke-width="17" stroke-linejoin="round"/>
      <path d="M274 89L232 17Q228 10 243 15L298 46Q313 55 281 88" stroke="#ff6314" stroke-width="15"/>
      <rect x="137" y="76" width="274" height="173" rx="22" fill="#dc780f"/>
      <rect x="137" y="72" width="274" height="173" rx="22" fill="url(#pass)" stroke="#ffd075" stroke-width="2"/>
      <rect x="246" y="86" width="56" height="12" rx="6" fill="#bc5a0d"/>
      <rect x="258" y="56" width="32" height="40" rx="8" fill="url(#clip)"/>
      <circle cx="274" cy="68" r="5" fill="#ffb644"/>
      <path d="M158 111H390" stroke="#af5f0f" stroke-opacity=".48" stroke-width="2.5" stroke-dasharray="5 5"/>
      <rect x="158" y="128" width="92" height="96" rx="16" fill="#fff3d7"/>
      <circle cx="204" cy="161" r="18" fill="#302416"/>
      <path d="M172 211C172 173 236 173 236 211Q236 214 233 214H175Q172 214 172 211" fill="#302416"/>
      <g stroke-linecap="round" stroke-width="10">
        <path d="M274 142H374" stroke="#392613"/>
        <path d="M274 164H338M274 187H312" stroke="#b85d0b" stroke-opacity=".7"/>
      </g>
    </g>
    <g transform="translate(371 208)">
      <g class="check" fill="#fff9e9">
        <circle r="48" fill="#f04a0a" stroke="#fff6e5" stroke-width="6"/>
        ${symbols[icon]}
      </g>
    </g>
  </g>
  <path class="rays" fill="#f04a0a" d="M409 50Q441 5 446 16T409 50M418 63Q476 38 472 51T418 63M422 77Q467 77 459 87T422 77"/> `;
}

export function ambassadorResult(state, { native = true, cors = {}, localPreview = false } = {}) {
  const { status, error, headline, copy, icon } = outcomes[state];
  if (!native) {
    return Response.json(error ? { error } : { ok: true }, {
      status, headers: { 'Cache-Control': 'no-store', ...cors },
    });
  }
  const page = error
    ? { title: 'Application not sent', headline, copy, action: 'Back to application', path: '/ambassadors#apply', back: true, long: true }
    : { title: 'Application received', headline, copy, action: 'Explore Blanc 2', path: '/features' };
  return renderResult(page, creatorPass(icon), { status, cors, localPreview });
}
