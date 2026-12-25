// Only these fixed outcomes reach the HTML. Addresses, tokens and request
// URLs never enter the document, including its outbound links.
const pages = {
  confirmed: {
    title: 'Subscription confirmed',
    headline: 'You’re in',
    copy: 'You’ll get occasional Blanc updates and release notes in your inbox.',
    action: 'See what’s new', path: '/changelog',
  },
  unsubscribed: {
    title: 'Unsubscribe complete',
    headline: 'You’re off the list',
    copy: 'You’ve unsubscribed from Blanc release notes. Thanks for reading.',
    action: 'Back to Blanc', path: '/',
  },
  expired: {
    title: 'Confirmation unavailable',
    headline: 'That link didn’t work',
    copy: 'This confirmation link is invalid or expired. Enter your email again to get a fresh link.',
    action: 'Request a new link', path: '/#newsletter',
  },
  inactive: {
    title: 'Unsubscribe link unavailable',
    headline: 'This link is inactive',
    copy: 'You may already be unsubscribed. If you still get Blanc release notes, use the link in the latest email.',
    action: 'Contact support', path: '/support#contact',
  },
};

// The folded paper and the pen marks move separately. The unanimated artwork
// is also the final frame for reduced motion and embedded email browsers.
const trail = `
  <path class="trail" pathLength="1" d="M12 191C67 239 143 229 136 182C129 141 59 180 111 209C157 235 207 179 235 138"
    fill="none" stroke="#f04a0a" stroke-linecap="round" stroke-width="5.5"/>`;

const rays = `
  <path class="rays" d="M405 60Q429 21 433 27T405 60M419 74Q470 48 470 57T419 74M425 91Q465 88 462 96T425 91M391 49Q397 16 403 18T391 49"
    fill="#f04a0a" stroke="#f04a0a" stroke-width="3" stroke-linejoin="round"/>`;

function envelope(confirmed) {
  return `
  <defs>
    <linearGradient id="gold" x2=".8" y2="1">
      <stop stop-color="#ffce6a"/><stop offset="1" stop-color="#ff9d22"/>
    </linearGradient>
    <linearGradient id="flap" x2="0" y2="1">
      <stop stop-color="#ffb033"/><stop offset="1" stop-color="#ffcf6a"/>
    </linearGradient>
    <linearGradient id="note" x2="0" y2="1">
      <stop stop-color="#fff"/><stop offset=".55" stop-color="#fffbf2"/><stop offset="1" stop-color="#f5dbb4"/>
    </linearGradient>
  </defs>
  ${trail}
  ${confirmed ? rays : ''}
  <g class="paper">
    <g transform="rotate(-9 280 158)">
      <path fill="#ec700c" d="M169 120 265 47Q280 36 295 47L391 120V249H169Z"/>
      <path fill="#d85909" d="M169 120 265 62Q280 53 295 62L391 120 280 211Z"/>
      <g class="letter">
        <rect x="188" y="40" width="184" height="144" rx="10" fill="url(#note)"/>
        <path d="M204 51H356" fill="none" stroke="#f3e8d7" stroke-width="2" stroke-dasharray="4 4"/>
        ${confirmed ? `
        <path class="check" fill="#f04a0a" d="M234 110Q228 99 239 98Q246 98 265 121C286 97 326 67 335 72Q339 74 328 83Q295 110 270 141Q264 149 257 141Z"/>
        <path class="check" d="M248 130 261 146Q265 150 273 141L304 108" fill="none" stroke="#f04a0a" stroke-width="3" stroke-linecap="round"/>` : `
        <g fill="none" stroke="#f04a0a" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="280" cy="108" r="36"/><path d="M280 85V109L296 119"/>
        </g>`}
      </g>
      <path fill="#dd7108" opacity=".32" d="M169 117 280 180 391 117V248H169Z"/>
      <path fill="url(#gold)" d="M169 120 280 188 391 120V241Q391 254 378 254H182Q169 254 169 241Z"/>
      <path fill="#dc6405" opacity=".32" d="M171 249 268 171Q280 161 292 171L389 249 280 218Z"/>
      <path fill="url(#flap)" d="M171 249 265 177Q280 165 295 177L389 249Q386 254 378 254H182Q174 254 171 249"/>
      <path d="M175 247 265 177Q280 165 295 177L385 247" stroke="#ffe698" stroke-width="2" fill="none"/>
    </g>
  </g>`;
}

const plane = `
  <defs>
    <linearGradient id="wing" x2=".9" y2="1">
      <stop stop-color="#ffe293"/><stop offset=".55" stop-color="#ffbe4e"/><stop offset="1" stop-color="#ef8511"/>
    </linearGradient>
  </defs>
  <path class="trail" pathLength="1" d="M16 174C96 252 209 235 174 180C137 124 77 206 153 231Q209 248 249 188"
    fill="none" stroke="#f04a0a" stroke-width="5.5" stroke-linecap="round"/>
  <g class="paper">
    <path fill="#ee740d" d="M225 140 249 224 410 39Z"/>
    <path fill="#ae4404" d="M249 224 309 180 410 39 260 153Z"/>
    <path fill="url(#wing)" d="M126 105 410 39 225 140Z"/>
    <path fill="url(#wing)" d="M260 153 410 39 346 237Z"/>
    <path fill="none" stroke="#fff0ac" stroke-width="2.5" d="M260 153 406 42 225 140"/>
  </g>
  <path class="rays" fill="#f04a0a" stroke="#f04a0a" stroke-width="3" stroke-linejoin="round" d="M435 48Q479 21 480 31T435 48M428 30Q441 1 447 7T428 30M437 68Q476 66 474 74T437 68"/>`;

const styles = `
*{box-sizing:border-box}
html{color:#231c11;background:#f5efe1;font:500 18px/1.4 Allo,system-ui,sans-serif}
body,h1,p{margin:0}
body{min-height:100vh;min-height:100svh;display:flex;flex-direction:column}
a{color:inherit;text-decoration:none}
a:focus-visible{outline:3px solid #ad3707;outline-offset:5px}
header,footer{width:min(89.8%,1500px);margin-inline:auto;display:flex;align-items:center;justify-content:space-between}
header{min-height:clamp(76px,7.4vw,112px);font-weight:620}
header a,footer a{display:inline-flex;align-items:center;gap:7px;min-height:44px}
header img{display:block;width:clamp(111px,11.2vw,179px);height:auto}
header a:hover,footer a:hover{color:#a73002;text-decoration:underline;text-underline-offset:4px}
main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:12px 5vw clamp(36px,7vh,96px)}
.art{width:min(90vw,clamp(335px,61vh,550px));height:auto;overflow:visible;margin:0 0 clamp(12px,2vh,24px)}
.paper{filter:drop-shadow(0 12px 9px #7b390622) drop-shadow(0 3px 1px #8b400c14)}
h1{font:900 clamp(48px,min(9vw,13vh),154px)/.97 AlloDisplay,system-ui,sans-serif;letter-spacing:0;word-spacing:.035em;text-wrap:balance}
h1.long{font-size:clamp(46px,min(7.6vw,11.4vh),118px)}
h1 span{color:#f04a0a}
p{max-width:39ch;margin:clamp(16px,2.5vh,26px) auto 0;font-size:clamp(18px,1.56vw,24px);line-height:1.34;text-wrap:balance}
.action{margin-top:clamp(24px,4vh,40px);background:#231c11;color:#f5efe1;display:inline-flex;align-items:center;gap:16px;border-radius:99px;padding:15px 24px;min-height:50px;font-weight:640}
.action:hover{background:#433322}
.action.home{flex-direction:row-reverse}
.action.home path{transform-origin:center;transform:rotate(180deg)}
footer{padding-block:12px 18px;color:#625644;font-size:15px}
@media(max-width:600px){
  main{padding-inline:6vw}
  .art{width:95vw}
  h1{font-size:clamp(58px,16vw,86px)}
  h1.long{font-size:clamp(42px,12vw,68px)}
  .action,header{font-size:16px}
  footer{font-size:14px}
}
@media(max-height:700px){
  header{min-height:60px}
  footer{padding-block:0 4px}
  main{padding-block:0 12px}
  .art{width:min(88vw,43vh);margin-bottom:8px}
  p{margin-top:12px}
  .action{margin-top:18px;padding-block:10px}
}
@media(max-height:620px) and (min-width:601px){
  header{min-height:60px}
  main{padding-block:0 8px}
  .art{width:clamp(164px,36vh,230px)}
  h1,h1.long{font-size:clamp(40px,8vh,56px)}
  p{margin-top:10px}
  .action{margin-top:16px;padding-block:10px}
}
@media(prefers-reduced-motion:no-preference){
  .trail{stroke-dasharray:1;animation:draw .72s ease-out both}
  .paper{animation:arrive .68s cubic-bezier(.2,.86,.29,1.14) both}
  .letter{animation:lift .58s .2s cubic-bezier(.2,.8,.24,1.12) both}
  .rays,.check{transform-box:fill-box;transform-origin:center;animation:pop .35s .64s ease-out both}
  .action,.action svg{transition:transform .2s}
  .action:hover{transform:translateY(-2px)}
  .action:hover svg{transform:translateX(3px)}
  .action.home:hover svg{transform:translateX(-3px)}
}
@keyframes draw{from{stroke-dashoffset:1}}
@keyframes arrive{from{opacity:0;transform:translate(-34px,20px) rotate(-4deg)}}
@keyframes lift{from{transform:translateY(70px)}}
@keyframes pop{from{opacity:0;transform:scale(.69)}}
`;

export function newsletterPage(state, localPreview = false) {
  const page = { ...pages[state], long: state !== 'confirmed', back: state === 'unsubscribed' };
  const art = state === 'confirmed' || state === 'expired' ? envelope(state === 'confirmed') : plane;
  return renderResult(page, art, { localPreview });
}

// Legacy email links never forward a token or enroll the visitor.
export function waitlistPage(path, state, localPreview = false) {
  const mail = path === '/mail-waitlist';
  const name = mail ? 'Blancmail waitlist' : 'Blanc for Android beta list';
  const download = mail
    ? { action: 'Get Blancmail for Mac', path: '/mail#mac' }
    : { action: 'Get Blanc for Android', path: '/download#android' };
  const closed = {
    title: 'Waitlist closed', headline: 'No wait needed', long: true,
    copy: mail
      ? 'The Blancmail waitlist is closed. You can download the Mac beta now.'
      : 'The Blanc for Android beta list is closed. You can get Blanc on Google Play now.',
    ...download,
  };
  const removed = {
    title: 'Removal complete', headline: 'You’re off the list', long: true,
    copy: `We removed your email address from the ${name} only.`,
    ...download,
  };
  const inactive = {
    title: 'Removal link inactive', headline: 'This link is inactive', long: true,
    copy: `You may already be off the ${name}. Need help? Contact us.`,
    action: 'Contact support', path: '/support#contact',
  };
  const page = { closed, unsubscribed: removed, inactive }[state];
  return renderResult(page, state === 'inactive' ? envelope(false) : plane, { localPreview });
}

// Only pass trusted static copy and artwork here. No submitted form fields.
export async function renderResult(page, art, { status = 200, cors = {}, localPreview = false } = {}) {
  const origin = localPreview ? '' : 'https://blanc.day';
  const css = `
@font-face{font-family:Allo;src:url(${origin}/fonts/allo/allo-text-latin.woff2) format("woff2");font-weight:400 700;font-display:swap}
@font-face{font-family:AlloDisplay;src:url(${origin}/fonts/allo/allo-display-latin.woff2) format("woff2");font-weight:900;font-display:swap}
${styles}`;
  // Permit exactly this stylesheet without enabling scripts or inline styles elsewhere.
  let policy;
  let nonce = '';
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(css));
    policy = 'sha256-' + btoa(String.fromCharCode(...new Uint8Array(digest)));
  } catch {
    // A digest failure in the application handler must still produce a 503 page.
    nonce = crypto.randomUUID();
    policy = 'nonce-' + nonce;
  }
  const assets = localPreview ? "'self'" : origin;
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${page.title} | Blanc 2</title>
  <link rel="icon" type="image/svg+xml" crossorigin="anonymous" href="${origin}/blanc-2/Paint-2.svg">
  <style${nonce ? ' nonce="' + nonce + '"' : ''}>${css}</style>
</head>
<body>
  <header>
    <a href="${origin}/"><img crossorigin="anonymous" src="${origin}/blanc-2/Blanc-2.svg" width="600" height="240" alt="Blanc 2"></a>
    <a href="${origin}/support">Support <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 19 5M5 5H19V19"/></svg></a>
  </header>
  <main>
    <svg class="art" aria-hidden="true" viewBox="0 0 540 290" fill="none">
      ${art}
    </svg>
    <h1${page.long ? ' class="long"' : ''}>${page.headline}<span>.</span></h1>
    <p>${page.copy}</p>
    <a class="action${page.back ? ' home' : ''}" href="${origin}${page.path}">${page.action}<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 12H21M14 5L21 12 14 19"/></svg></a>
  </main>
  <footer><span>© ${new Date().getUTCFullYear()} Bananify</span><a href="${origin}/privacy">Privacy policy</a></footer>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      ...cors,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; style-src '${policy}'; img-src ${assets}; font-src ${assets}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
