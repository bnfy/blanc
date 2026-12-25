// Consent-first enrollment for the newsletter, the Blanc Mail waitlist and the
// Blanc for Android beta list. An address is on none of them until its owner
// follows a one-time confirmation link. Confirmation mail is sent through
// Resend; the verified lists remain in Blanc's own KV. The lists share this
// flow but never share keys: joining the Mail waitlist or the Android beta
// list does not subscribe anyone to the newsletter.

import { newsletterPage } from './newsletter-page.js';
import { fineLink, renderEmail } from './email.js';
import { addToSegment, addressToRemove, removeFromSegment, verifyWebhook } from './resend-sync.js';

const MAX_EMAIL_LENGTH = 254;
const MAX_NAME_LENGTH = 100;
const MAX_PROFILE_URL_LENGTH = 500;
const MAX_INTRODUCTION_LENGTH = 1200;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
// blanc.day is the site's origin; blancbrowser.com stays allowed while pages
// served from it before the move are still open in someone's browser.
const ALLOWED_ORIGINS = new Set([
  'https://blanc.day',
  'https://blancbrowser.com',
  'http://localhost:4321',
  'http://localhost:4322',
  'http://127.0.0.1:4321',
  'http://127.0.0.1:4322',
]);
const SUBSCRIBE_RATE_LIMIT = 6;
const EMAIL_RETRY_TTL = 10 * 60;
const CONFIRM_TTL = 24 * 60 * 60;
const QUARANTINE_TTL = 30 * 24 * 60 * 60;
const WORKER_ORIGIN = 'https://blanc-newsletter.bnfy-441.workers.dev';
// Workers allow about 1000 KV operations per invocation. A purge deletes at
// most this many keys per request and reports whether more remain.
const PURGE_BATCH = 900;

// Each list owns a disjoint set of KV prefixes; no list's prefix starts with
// another list's prefix, so one list's export, removal or purge can never see
// another list's records. The waitlists (every list with a `path`) also get
// the public form route, their own confirm and leave links, and admin export,
// removal and purge under that path.
const LISTS = {
  newsletter: {
    member: 'sub:',
    pending: 'pending:',
    sent: 'sent:',
    quarantine: 'hp:',
    leave: 'unsub:',
    rateScope: 'subscribe',
    idempotency: 'blanc-confirm-',
    confirmPath: '/confirm',
    leavePath: '/unsubscribe',
    subject: 'Confirm your Blanc release notes subscription',
    heading: 'Confirm your subscription',
    request: 'Confirm that you want occasional Blanc release notes',
    confirmLabel: 'Confirm subscription',
    alert: {
      subject: 'New Blanc newsletter subscriber',
      heading: 'New newsletter subscriber',
      what: 'a Blanc newsletter subscription',
      verb: 'subscribed',
      one: 'subscriber',
      many: 'subscribers',
      source: 'Blanc release notes',
    },
  },
  mailWaitlist: {
    path: '/mail-waitlist',
    member: 'mailwait:',
    pending: 'mailwait-pending:',
    sent: 'mailwait-sent:',
    quarantine: 'mailwait-hp:',
    leave: 'mailwait-leave:',
    rateScope: 'mail-waitlist',
    idempotency: 'blanc-mail-waitlist-',
    confirmPath: '/mail-waitlist/confirm',
    leavePath: '/mail-waitlist/leave',
    subject: 'Confirm your place on the Blanc Mail waitlist',
    heading: 'Confirm your place on the waitlist',
    request: 'Confirm that you want an email when Blanc Mail for macOS is ready. This does not subscribe you to the Blanc newsletter, and your address is deleted after the launch announcement',
    confirmLabel: 'Join the waitlist',
    confirmed: ['You are on the waitlist', 'We will email you when Blanc Mail for macOS is ready, then delete your address from the waitlist.'],
    left: ['Waitlist removal complete', 'No waitlist entry was found.', 'The address has been removed from the Blanc Mail waitlist.'],
    alert: {
      subject: 'New Blanc Mail waitlist signup',
      heading: 'New Blanc Mail waitlist signup',
      what: 'a place on the Blanc Mail waitlist',
      verb: 'joined the waitlist',
      one: 'person on the waitlist',
      many: 'people on the waitlist',
      source: 'the Blanc Mail waitlist',
    },
  },
  // Testers for Blanc for Android. Google Play invites closed-test testers by
  // the Google account's email address, so the admin export is the list to
  // paste into Play Console. Deleted when the beta ends.
  androidBeta: {
    path: '/android-beta',
    member: 'androidbeta:',
    pending: 'androidbeta-pending:',
    sent: 'androidbeta-sent:',
    quarantine: 'androidbeta-hp:',
    leave: 'androidbeta-leave:',
    rateScope: 'android-beta',
    idempotency: 'blanc-android-beta-',
    confirmPath: '/android-beta/confirm',
    leavePath: '/android-beta/leave',
    subject: 'Confirm your place in the Blanc for Android beta',
    heading: 'Confirm your place in the beta',
    request: 'Confirm that you want an invitation to test Blanc for Android. This does not subscribe you to the Blanc newsletter, and your address is deleted when the beta ends',
    confirmLabel: 'Join the beta',
    confirmed: ['You are on the beta list', 'We will email you an invitation when the Blanc for Android beta opens, and delete your address from the list when the beta ends.'],
    left: ['Beta list removal complete', 'No beta list entry was found.', 'The address has been removed from the Blanc for Android beta list.'],
    alert: {
      subject: 'New Blanc for Android beta signup',
      heading: 'New Android beta signup',
      what: 'a place in the Blanc for Android beta',
      verb: 'joined the Android beta list',
      one: 'person on the beta list',
      many: 'people on the beta list',
      source: 'the Blanc for Android beta list',
    },
  },
};
const WAITLISTS = Object.values(LISTS).filter((list) => list.path);

const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), {
  status,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...headers,
  },
});

// Workers Logs keeps these lines. They name the step that failed and never
// carry an address, a token or a request body.
function logFailure(event, details = {}) {
  console.error(JSON.stringify({ event, ...details }));
}

const errorDetails = (error) => ({
  error: typeof error?.name === 'string' ? error.name : 'Error',
  message: String(error?.message ?? error).slice(0, 200),
});

const missingConfig = (env, names) => names.filter((name) => !env[name]);

// Resend's error body names the problem (`invalid_api_key`,
// `validation_error`, ...). Only that name is logged; its message can quote
// the recipient.
async function resendFailure(response) {
  let name = null;
  try {
    const body = await response.json();
    if (typeof body?.name === 'string') name = body.name.slice(0, 64);
  } catch { /* not JSON */ }
  return { status: response.status, resendError: name };
}

function allowedCors(request) {
  const origin = request.headers.get('Origin');
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function keyedEmail(env, email) {
  if (!env.NEWSLETTER_TOKEN_SECRET) return null;
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(env.NEWSLETTER_TOKEN_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(email));
  return [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function ipRateLimited(env, ip, scope = 'subscribe', limit = SUBSCRIBE_RATE_LIMIT) {
  if (!ip) return true;
  const key = `ip:${scope}:${ip}:${Math.floor(Date.now() / 60000)}`;
  const count = Number.parseInt((await env.SUBSCRIBERS.get(key)) ?? '0', 10);
  if (count >= limit) return true;
  await env.SUBSCRIBERS.put(key, String(count + 1), { expirationTtl: 120 });
  return false;
}

async function sendConfirmation(env, list, email, confirmationUrl, idempotencyKey) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({
      from: env.NEWSLETTER_FROM,
      to: [email],
      subject: list.subject,
      text: `${list.request}:\n\n${confirmationUrl}\n\nIf you did not request this, ignore this email. The request expires in 24 hours.`,
      html: renderEmail({
        preheader: `${list.request}.`,
        heading: list.heading,
        paragraphs: [`${list.request}.`],
        action: { label: list.confirmLabel, url: confirmationUrl },
        after: ['If you did not request this, ignore this email. The request expires in 24 hours.'],
        finePrint: [
          `You got this email because this address was entered at ${fineLink('blanc.day', 'https://blanc.day')}.`,
          'Blanc is built by Bananify.',
        ],
      }),
    }),
  });
  if (!response.ok) logFailure('confirmation-not-sent', { list: list.rateScope, ...(await resendFailure(response)) });
  return response.ok;
}

// Tells Blanc's own inbox about a genuinely new subscriber or waitlist
// signup. A failure is logged and never undoes or delays
// the confirmation the person is looking at.
async function sendSignupAlert(env, list, email, ts) {
  const { alert } = list;
  try {
    const count = (await keysWithPrefix(env, list.member)).length;
    const total = `That makes ${count} ${count === 1 ? alert.one : alert.many}.`;
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `blanc-signup-alert-${await sha256(`${list.rateScope}\n${email}\n${ts}`)}`,
      },
      body: JSON.stringify({
        from: env.NEWSLETTER_FROM,
        to: [env.SIGNUP_ALERT_TO],
        subject: `${alert.subject}: ${email}`,
        text: `${email} confirmed ${alert.what} at ${ts}.\n\n${total}`,
        html: renderEmail({
          preheader: `${email} just ${alert.verb}. ${total}`,
          heading: alert.heading,
          paragraphs: [
            { lead: 'Email:', text: email },
            { lead: 'Confirmed:', text: ts },
            total,
          ],
          finePrint: [
            `You got this email because signup alerts for ${alert.source} go to this address.`,
            'Blanc is built by Bananify.',
          ],
        }),
      }),
    });
    if (!response.ok) logFailure('signup-alert-not-sent', { list: list.rateScope, ...(await resendFailure(response)) });
  } catch (error) {
    logFailure('signup-alert-not-sent', { list: list.rateScope, ...errorDetails(error) });
  }
}

async function handleSubscribe(request, env, cors, list = LISTS.newsletter) {
  const missing = missingConfig(env, ['NEWSLETTER_TOKEN_SECRET', 'RESEND_API_KEY', 'NEWSLETTER_FROM']);
  if (missing.length) {
    logFailure('config-missing', { list: list.rateScope, missing });
    return json({ error: 'service unavailable' }, 503, cors);
  }
  if (await ipRateLimited(env, request.headers.get('CF-Connecting-IP'), list.rateScope)) {
    return json({ error: 'rate-limited' }, 429, cors);
  }
  let body;
  try { body = await request.json(); }
  catch { return json({ error: 'bad request' }, 400, cors); }
  if (!body || typeof body !== 'object') return json({ error: 'bad request' }, 400, cors);

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const emailValid = email.length <= MAX_EMAIL_LENGTH && EMAIL_RE.test(email);
  // Autofill can trip a visually hidden honeypot for a real person. Keep a
  // bounded, separately exported quarantine so the false positive is visible,
  // but never send mail or create a subscriber without a clean re-submission
  // followed by mailbox confirmation.
  if (typeof body.website === 'string' && body.website.trim() !== '') {
    if (emailValid && (await env.SUBSCRIBERS.get(`${list.member}${email}`)) === null) {
      await env.SUBSCRIBERS.put(
        `${list.quarantine}${email}`,
        JSON.stringify({ ts: new Date().toISOString() }),
        { expirationTtl: QUARANTINE_TTL }
      );
    }
    return json({ ok: true, confirmationRequired: true }, 202, cors);
  }
  if (!emailValid) return json({ error: 'invalid email' }, 400, cors);

  // Enumeration-resistant and mailbomb-resistant: subscribed addresses and
  // recently sent confirmations produce the same generic response.
  if ((await env.SUBSCRIBERS.get(`${list.member}${email}`)) !== null) {
    return json({ ok: true, confirmationRequired: true }, 202, cors);
  }
  const emailKey = await keyedEmail(env, email);
  const sentKey = `${list.sent}${emailKey}`;
  if ((await env.SUBSCRIBERS.get(sentKey)) !== null) {
    return json({ ok: true, confirmationRequired: true }, 202, cors);
  }

  const token = randomToken();
  const unsubscribeToken = randomToken();
  const tokenHash = await sha256(token);
  const pendingKey = `${list.pending}${tokenHash}`;
  await env.SUBSCRIBERS.put(pendingKey, JSON.stringify({
    email,
    unsubscribeToken,
    requestedAt: new Date().toISOString(),
  }), { expirationTtl: CONFIRM_TTL });
  const confirmationUrl = `${new URL(request.url).origin}${list.confirmPath}?token=${token}`;
  let sent = false;
  try {
    sent = await sendConfirmation(env, list, email, confirmationUrl, `${list.idempotency}${tokenHash}`);
  } catch (error) {
    logFailure('confirmation-not-sent', { list: list.rateScope, ...errorDetails(error) });
  }
  if (!sent) {
    await env.SUBSCRIBERS.delete(pendingKey);
    return json({ error: 'service unavailable' }, 503, cors);
  }
  await env.SUBSCRIBERS.put(sentKey, '1', { expirationTtl: EMAIL_RETRY_TTL });
  await env.SUBSCRIBERS.delete(`${list.quarantine}${email}`);
  return json({ ok: true, confirmationRequired: true }, 202, cors);
}

function normalizedLine(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength + 1);
}

function validProfileUrl(value) {
  if (!value || value.length > MAX_PROFILE_URL_LENGTH) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function isNativeFormRequest(request) {
  return request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase() ===
    'application/x-www-form-urlencoded';
}

async function applicationBody(request) {
  const type = request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
  if (type === 'application/json') return request.json();
  if (type === 'application/x-www-form-urlencoded') {
    return Object.fromEntries(new URLSearchParams(await request.text()));
  }
  throw new TypeError('unsupported content type');
}

function applicationResult(request, cors, status, message, payload) {
  if (!isNativeFormRequest(request)) return json(payload, status, cors);
  return new Response(
    `<!doctype html><meta charset="utf-8"><title>${status < 400 ? 'Application received' : 'Application not sent'}</title><h1>${status < 400 ? 'Application received' : 'Application not sent'}</h1><p>${message}</p><p><a href="https://blanc.day/ambassadors#apply">Return to the ambassador page</a></p>`,
    {
      status,
      headers: {
        ...cors,
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; style-src 'none'; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      },
    }
  );
}

async function ambassadorRateLimit(env, ip) {
  if (!ip || typeof env.AMBASSADOR_RATE_LIMITER?.limit !== 'function') return 'unavailable';
  try {
    const { success } = await env.AMBASSADOR_RATE_LIMITER.limit({ key: ip });
    return success ? 'allowed' : 'limited';
  } catch {
    return 'unavailable';
  }
}

async function handleAmbassadorApplication(request, env, cors) {
  const missing = missingConfig(env, ['RESEND_API_KEY', 'NEWSLETTER_FROM', 'AMBASSADOR_TO']);
  if (missing.length) {
    logFailure('config-missing', { list: 'ambassador', missing });
    return applicationResult(
      request, cors, 503, 'The form is temporarily unavailable. Please try again later.',
      { error: 'service unavailable' }
    );
  }
  const limitState = await ambassadorRateLimit(env, request.headers.get('CF-Connecting-IP'));
  if (limitState === 'limited') return applicationResult(
    request, cors, 429, 'Please wait a minute and try again.', { error: 'rate-limited' }
  );
  if (limitState === 'unavailable') {
    logFailure('rate-limiter-unavailable', { list: 'ambassador' });
    return applicationResult(
      request, cors, 503, 'The form is temporarily unavailable. Please try again later.',
      { error: 'service unavailable' }
    );
  }

  let body;
  try { body = await applicationBody(request); }
  catch {
    return applicationResult(
      request, cors, 400, 'The application could not be read. Please return and try again.',
      { error: 'bad request' }
    );
  }
  if (!body || typeof body !== 'object') return applicationResult(
    request, cors, 400, 'The application could not be read. Please return and try again.',
    { error: 'bad request' }
  );

  // Never report success for an application we did not deliver. The page
  // clears browser-autofill false positives on a trusted submit; a remaining
  // value is rejected so an applicant cannot receive a false confirmation.
  if (typeof body.blancCheck === 'string' && body.blancCheck.trim() !== '') {
    return applicationResult(
      request, cors, 400, 'An automatic form filler changed an extra field. Please return and try again.',
      { error: 'spam check' }
    );
  }

  const name = normalizedLine(body.name, MAX_NAME_LENGTH);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const profileUrl = normalizedLine(body.profileUrl, MAX_PROFILE_URL_LENGTH);
  const introduction = typeof body.introduction === 'string' ? body.introduction.trim() : '';
  if (
    !name || name.length > MAX_NAME_LENGTH ||
    email.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(email) ||
    !validProfileUrl(profileUrl) ||
    introduction.length < 20 || introduction.length > MAX_INTRODUCTION_LENGTH
  ) return applicationResult(
    request, cors, 400, 'One or more details need another look. Please return and try again.',
    { error: 'invalid application' }
  );

  const idempotencyHash = await sha256([email, profileUrl, introduction].join('\n'));
  let delivered = false;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `blanc-ambassador-${idempotencyHash}`,
      },
      body: JSON.stringify({
        from: env.NEWSLETTER_FROM,
        to: [env.AMBASSADOR_TO],
        reply_to: email,
        subject: 'New Blanc ambassador application',
        text: [
          `Name: ${name}`,
          `Email: ${email}`,
          `Creator profile: ${profileUrl}`,
          '',
          introduction,
        ].join('\n'),
      }),
    });
    delivered = response.ok;
    if (!delivered) logFailure('application-not-sent', await resendFailure(response));
  } catch (error) {
    logFailure('application-not-sent', errorDetails(error));
  }
  return delivered
    ? applicationResult(
      request, cors, 202, 'Thank you. We will review your work and reply if the pilot looks like a fit.',
      { ok: true }
    )
    : applicationResult(
      request, cors, 503, 'The application could not be delivered. Please return and try again later.',
      { error: 'service unavailable' }
    );
}

const htmlResult = (title, message) => new Response(
  `<!doctype html><meta charset="utf-8"><title>${title}</title><h1>${title}</h1><p>${message}</p><p><a href="https://blanc.day/">Return to Blanc</a></p>`,
  {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'none'; base-uri 'none'; form-action 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  }
);

function listResult(list, state) {
  if (list === LISTS.newsletter) return newsletterPage(state);
  if (state === 'confirmed') return htmlResult(...list.confirmed);
  if (state === 'expired') return htmlResult('Confirmation unavailable', 'This confirmation link is invalid or expired.');
  const [title, missing, removed] = list.left;
  return htmlResult(title, state === 'inactive' ? missing : removed);
}

async function handleConfirm(env, url, list = LISTS.newsletter) {
  const token = url.searchParams.get('token') ?? '';
  if (!TOKEN_RE.test(token)) return listResult(list, 'expired');
  const tokenHash = await sha256(token);
  const pendingKey = `${list.pending}${tokenHash}`;
  const pending = await env.SUBSCRIBERS.get(pendingKey, { type: 'json' });
  // A used link is opened again by a double click, a reload, Back, or a mail
  // app handing it over twice. While the address is still on the list, that
  // visit gets the same answer as the first one and changes nothing.
  if (pending?.confirmedAt && typeof pending.email === 'string') {
    const member = await env.SUBSCRIBERS.get(`${list.member}${pending.email}`, { type: 'json' });
    if (member?.confirmHash === tokenHash) return listResult(list, 'confirmed');
    return listResult(list, 'expired');
  }
  if (!pending || typeof pending.email !== 'string' || !TOKEN_RE.test(pending.unsubscribeToken)) {
    return listResult(list, 'expired');
  }
  const ts = new Date().toISOString();
  const unsubscribeHash = await sha256(pending.unsubscribeToken);
  // A second confirmation replaces the member's removal token and used-link
  // marker; drop the old ones so they cannot outlive the record.
  const previous = await env.SUBSCRIBERS.get(`${list.member}${pending.email}`, { type: 'json' });
  if (TOKEN_RE.test(previous?.unsubscribeToken ?? '') && previous.unsubscribeToken !== pending.unsubscribeToken) {
    await env.SUBSCRIBERS.delete(`${list.leave}${await sha256(previous.unsubscribeToken)}`);
  }
  if (HASH_RE.test(previous?.confirmHash ?? '') && previous.confirmHash !== tokenHash) {
    await env.SUBSCRIBERS.delete(`${list.pending}${previous.confirmHash}`);
  }
  const member = { ts, unsubscribeToken: pending.unsubscribeToken, confirmHash: tokenHash };
  await Promise.all([
    // The metadata copy lets an export read every member from list() pages
    // instead of one get() per member.
    env.SUBSCRIBERS.put(`${list.member}${pending.email}`, JSON.stringify(member), { metadata: member }),
    env.SUBSCRIBERS.put(`${list.leave}${unsubscribeHash}`, pending.email),
    // The pending request becomes a used-link marker for as long as the link
    // itself could have lived. Leaving the list deletes it (dropMarker).
    env.SUBSCRIBERS.put(pendingKey, JSON.stringify({ email: pending.email, confirmedAt: ts }), { expirationTtl: CONFIRM_TTL }),
    env.SUBSCRIBERS.delete(`${list.quarantine}${pending.email}`),
  ]);
  if (list === LISTS.newsletter) await addToSegment(env, pending.email);
  // Only a first signup alerts: re-confirming an address already on the list
  // and the Resend sync never do.
  if (!previous && env.SIGNUP_ALERT_TO) await sendSignupAlert(env, list, pending.email, ts);
  return listResult(list, 'confirmed');
}

async function handleUnsubscribe(env, url, list = LISTS.newsletter) {
  const token = url.searchParams.get('token') ?? '';
  if (!TOKEN_RE.test(token)) return listResult(list, 'inactive');
  const key = `${list.leave}${await sha256(token)}`;
  const email = await env.SUBSCRIBERS.get(key);
  if (!email && list === LISTS.newsletter) return listResult(list, 'inactive');
  if (email) {
    const record = await env.SUBSCRIBERS.get(`${list.member}${email}`, { type: 'json' });
    await Promise.all([
      env.SUBSCRIBERS.delete(`${list.member}${email}`),
      env.SUBSCRIBERS.delete(key),
      dropMarker(env, list, record),
    ]);
    if (list === LISTS.newsletter) await removeFromSegment(env, email);
  }
  return listResult(list, 'unsubscribed');
}

const authorized = (request, env) =>
  env.ADMIN_TOKEN && request.headers.get('Authorization') === `Bearer ${env.ADMIN_TOKEN}`;

async function keysWithPrefix(env, prefix, limit = Infinity) {
  const keys = [];
  let cursor;
  do {
    const result = await env.SUBSCRIBERS.list({ prefix, cursor });
    keys.push(...result.keys);
    cursor = result.list_complete ? undefined : result.cursor;
  } while (cursor && keys.length < limit);
  return keys;
}

async function listMembers(env, list = LISTS.newsletter) {
  const subscribers = [];
  for (const { name, metadata } of await keysWithPrefix(env, list.member)) {
    // Records confirmed before metadata was written still need one read.
    const record = metadata?.ts ? metadata : await env.SUBSCRIBERS.get(name, { type: 'json' });
    const token = record?.unsubscribeToken;
    subscribers.push({
      email: name.slice(list.member.length),
      ts: record?.ts,
      unsubscribeUrl: TOKEN_RE.test(token ?? '')
        ? `${WORKER_ORIGIN}${list.leavePath}?token=${token}`
        : null,
    });
  }
  subscribers.sort((a, b) => (a.ts < b.ts ? -1 : 1));

  const quarantined = [];
  for (const { name } of await keysWithPrefix(env, list.quarantine)) {
    const record = await env.SUBSCRIBERS.get(name, { type: 'json' });
    quarantined.push({ email: name.slice(list.quarantine.length), ts: record?.ts });
  }
  quarantined.sort((a, b) => (a.ts < b.ts ? -1 : 1));
  return json({ count: subscribers.length, subscribers, quarantined });
}

// Deletes the used-link marker a member's confirmation left behind.
function dropMarker(env, list, record) {
  return HASH_RE.test(record?.confirmHash ?? '')
    ? env.SUBSCRIBERS.delete(`${list.pending}${record.confirmHash}`)
    : Promise.resolve();
}

async function removeMember(env, email, list = LISTS.newsletter) {
  const record = await env.SUBSCRIBERS.get(`${list.member}${email}`, { type: 'json' });
  const tokenHash = TOKEN_RE.test(record?.unsubscribeToken ?? '')
    ? await sha256(record.unsubscribeToken)
    : null;
  await Promise.all([
    env.SUBSCRIBERS.delete(`${list.member}${email}`),
    env.SUBSCRIBERS.delete(`${list.quarantine}${email}`),
    tokenHash ? env.SUBSCRIBERS.delete(`${list.leave}${tokenHash}`) : Promise.resolve(),
    dropMarker(env, list, record),
  ]);
}

async function handleRemove(env, url, list = LISTS.newsletter) {
  const email = (url.searchParams.get('email') ?? '').trim().toLowerCase();
  if (!email) return json({ error: 'email required' }, 400);
  await removeMember(env, email, list);
  if (list === LISTS.newsletter) await removeFromSegment(env, email);
  return new Response(null, { status: 204 });
}

// Resend's contact webhooks. Only a signed request can remove a subscriber,
// and without the signing secret the endpoint refuses everything.
async function handleResendWebhook(request, env) {
  if (!env.RESEND_WEBHOOK_SECRET) {
    logFailure('config-missing', { list: 'resend-webhook', missing: ['RESEND_WEBHOOK_SECRET'] });
    return json({ error: 'service unavailable' }, 503);
  }
  const body = await request.text();
  if (!(await verifyWebhook(env.RESEND_WEBHOOK_SECRET, request.headers, body))) {
    return json({ error: 'invalid signature' }, 401);
  }
  let event;
  try { event = JSON.parse(body); }
  catch { return json({ error: 'bad request' }, 400); }
  const email = addressToRemove(event);
  if (email) await removeMember(env, email);
  return new Response(null, { status: 204 });
}

// A waitlist's promise is deletion when it has served its purpose (the Mail
// launch announcement, the end of the Android beta). Purging takes an explicit
// confirmation value so a stray DELETE cannot empty it, and works in bounded
// batches: repeat the request until `remaining` is false.
async function purgeWaitlist(env, url, list) {
  if (url.searchParams.get('confirm') !== 'delete-all') {
    return json({ error: 'confirm=delete-all required' }, 400);
  }
  const prefixes = [list.member, list.leave, list.quarantine, list.pending, list.sent];
  let budget = PURGE_BATCH;
  let deleted = 0;
  for (const prefix of prefixes) {
    const keys = (await keysWithPrefix(env, prefix, budget)).slice(0, budget);
    for (const { name } of keys) await env.SUBSCRIBERS.delete(name);
    if (prefix === list.member) deleted = keys.length;
    budget -= keys.length;
    if (budget <= 0) break;
  }
  let remaining = false;
  for (const prefix of prefixes) {
    if ((await env.SUBSCRIBERS.list({ prefix, limit: 1 })).keys.length) { remaining = true; break; }
  }
  return json({ deleted, remaining });
}

// The site's forms can read a response only when it carries CORS headers. An
// uncaught exception becomes Cloudflare's bare 500, which the browser reports
// as a network failure, so the form routes turn one into a readable 503.
async function formRoute(request, cors, route, handler) {
  try {
    return await handler();
  } catch (error) {
    logFailure('unhandled-error', { route, ...errorDetails(error) });
    return route === '/ambassador-apply'
      ? applicationResult(
        request, cors, 503, 'The form is temporarily unavailable. Please try again later.',
        { error: 'service unavailable' }
      )
      : json({ error: 'service unavailable' }, 503, cors);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/confirm' && request.method === 'GET') return handleConfirm(env, url);
    if (url.pathname === '/unsubscribe' && request.method === 'GET') return handleUnsubscribe(env, url);
    const waitlist = WAITLISTS.find((list) => url.pathname === list.path || url.pathname.startsWith(`${list.path}/`));
    if (waitlist && url.pathname === waitlist.confirmPath && request.method === 'GET') {
      return handleConfirm(env, url, waitlist);
    }
    if (waitlist && url.pathname === waitlist.leavePath && request.method === 'GET') {
      return handleUnsubscribe(env, url, waitlist);
    }

    if (url.pathname === '/subscribe') {
      const cors = allowedCors(request);
      if (!cors) return json({ error: 'origin denied' }, 403);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (request.method === 'POST') {
        return formRoute(request, cors, url.pathname, () => handleSubscribe(request, env, cors));
      }
    }
    if (waitlist && url.pathname === waitlist.path) {
      const cors = allowedCors(request);
      if (!cors) return json({ error: 'origin denied' }, 403);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (request.method === 'POST') {
        return formRoute(request, cors, url.pathname, () => handleSubscribe(request, env, cors, waitlist));
      }
    }
    if (url.pathname === '/ambassador-apply') {
      const cors = allowedCors(request);
      if (!cors) return json({ error: 'origin denied' }, 403);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (request.method === 'POST') {
        return formRoute(request, cors, url.pathname, () => handleAmbassadorApplication(request, env, cors));
      }
    }
    if (url.pathname === '/resend-webhook' && request.method === 'POST') return handleResendWebhook(request, env);
    if (url.pathname === '/subscribers' || url.pathname === '/subscriber') {
      if (!authorized(request, env)) return new Response('unauthorized', { status: 401 });
      if (request.method === 'GET' && url.pathname === '/subscribers') return listMembers(env);
      if (request.method === 'DELETE' && url.pathname === '/subscriber') return handleRemove(env, url);
    }
    if (waitlist && (url.pathname === `${waitlist.path}/members` || url.pathname === `${waitlist.path}/member`)) {
      if (!authorized(request, env)) return new Response('unauthorized', { status: 401 });
      const all = url.pathname === `${waitlist.path}/members`;
      if (request.method === 'GET' && all) return listMembers(env, waitlist);
      if (request.method === 'DELETE' && all) return purgeWaitlist(env, url, waitlist);
      if (request.method === 'DELETE' && !all) return handleRemove(env, url, waitlist);
    }
    return new Response('not found', { status: 404 });
  },
};
