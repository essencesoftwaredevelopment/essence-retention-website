// Lead links and answer tracking for the Klaviyo assessment.
//
// Both endpoints live on the Shields outbound server (shields-outbound-fulfill),
// beside the Calendly proxy in booking-api.mjs and on the same base URL. This
// repo creates no tables, connects to no database and sends no emails: it only
// calls these endpoints, and the page works fully without them.
//
//   GET  {API_BASE}/assessment/lead?code=<code>   → { firstName, domain }, 404 for a bad code
//   POST {API_BASE}/assessment/answers            ← answersPayload(), below
//
// Lead links look like /klaviyo-assessment?lead=<code>. The code is a contact
// ID and a signature, "1041-<16 characters>"; only the server can check it.
// The page never receives the lead's email: anyone holding a forwarded link
// could read it.

import { API_BASE } from './booking-api.mjs';

// The lookup is tried for every lead link. A missing, slow or failing
// endpoint just means the visitor carries on with no lead.
export const LEAD_LOOKUP_ENABLED = true;

// Off until the answers endpoint exists on the server and has been checked
// end to end: a lead link and an anonymous session each land on the right
// Essence Outbound contact, test sessions (test: true) are kept out of
// reporting, and repeated events for one sessionId don't create duplicates.
// Answers still go to PostHog meanwhile.
export const ANSWERS_ENDPOINT_ENABLED = false;

export const LEAD_URL = `${API_BASE}/assessment/lead`;
export const ANSWERS_URL = `${API_BASE}/assessment/answers`;
export const LOOKUP_TIMEOUT_MS = 3000;

// Together these tell apart: started but not finished, answered the early
// commercial questions, completed without booking, started booking and
// abandoned it (booking_started, maybe booking_failed, no booked), and booked.
// Attendance and close come from the CRM, not this page.
export const ANSWER_EVENTS = ['started', 'answered', 'completed', 'email_added', 'booking_started', 'booking_failed', 'booked'];

const LEAD_CODE = /^[1-9]\d{0,17}-[\w-]{16}$/;

// Whether a value looks like a lead code. The server still checks the
// signature: a code that passes here can be refused there.
export function isLeadCode(code) {
  return typeof code === 'string' && LEAD_CODE.test(code);
}

// The lead code in a query string ("?lead=..."), or null.
export function leadCodeFromSearch(search) {
  const code = new URLSearchParams(search || '').get('lead');
  return isLeadCode(code) ? code : null;
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

// The lead's first name and store domain, or null for anything else: no
// code, lookup switched off, a 404, an error, an odd response or more than
// three seconds. Never throws.
export async function lookupLead(code, { fetchImpl = globalThis.fetch, enabled = LEAD_LOOKUP_ENABLED, timeoutMs = LOOKUP_TIMEOUT_MS } = {}) {
  if (!enabled || !isLeadCode(code) || typeof fetchImpl !== 'function') return null;
  try {
    const url = new URL(LEAD_URL);
    url.searchParams.set('code', code);
    const response = await fetchImpl(url.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    const data = await response.json();
    const firstName = cleanText(data?.firstName, 60);
    const domain = cleanText(data?.domain, 253).replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '');
    return firstName && domain ? { firstName, domain } : null;
  } catch {
    return null;
  }
}

// What the answers endpoint receives. Always all the answers so far, so one
// lost request doesn't matter.
//   snapshot: content.mjs assessmentSnapshot(): the answers as the founder
//             saw them, the revenue scenario, the ranked priorities, owner,
//             obstacle, goal, urgency, intent, tier and route. Self-reported:
//             never to be quoted back as verified account performance.
//   details:  the event's own properties (booking status, failure code...).
//   test:     a ?test=true session, to keep out of reporting.
export function answersPayload({ sessionId, lead = null, version, event, screen, answers = {}, email = null, snapshot = null, details = {}, test = false, at = new Date() }) {
  return {
    sessionId,
    lead: lead || null,
    version,
    event,
    screen,
    answers,
    email: email || null,
    snapshot: snapshot || null,
    details: details && typeof details === 'object' ? details : {},
    test: Boolean(test),
    at: (at instanceof Date ? at : new Date(at)).toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };
}

// Sends a payload in the background with keepalive, so the last answer still
// goes if they close the page. A failure never slows or stops the quiz.
export function sendAnswers(payload, { fetchImpl = globalThis.fetch, enabled = ANSWERS_ENDPOINT_ENABLED } = {}) {
  if (!enabled || typeof fetchImpl !== 'function' || !ANSWER_EVENTS.includes(payload?.event)) return false;
  try {
    fetchImpl(ANSWERS_URL, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
