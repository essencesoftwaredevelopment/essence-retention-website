// Calendly availability and booking for the Klaviyo assessment.
//
// Uses the same proxy endpoints and Calendly event type as /booking
// (assets/js/booking.js), so bookings land in the same calendar. The answers
// are sent under the event type's existing question texts, plus one more
// entry with all 10 assessment answers for whoever takes the call.
//
// Before launch: make one real booking from /klaviyo-assessment and check it
// in Calendly. The assessment sends revenue as an amount ("$85,000 a month"),
// not one of /booking's ranges, and does not ask list size. If Calendly
// refuses the extra "Klaviyo assessment answers" question, bookSlot retries
// without it, so a booking never fails because of it.
//
// Lead links: with a lead code, the server fills in name, email and website
// (shields-outbound-fulfill). A server that doesn't accept the code yet
// refuses the booking with a "lead-rejected" error, and the page then asks
// for the details itself.
//
// Add ?test=true to the page URL to skip the booking request: the flow then
// shows the confirmation without creating an event.

export const API_BASE = 'https://api.shieldsoutboundserver.org/api/clients/essence-retention';
export const AVAILABILITY_URL = `${API_BASE}/calendly/available-times`;
export const BOOK_URL = `${API_BASE}/calendly/book`;
export const CALENDLY_EVENT_TYPE = '30336f6d-1955-4c5f-ad3c-49f319bd61e3';

export const CALENDLY_QUESTIONS = {
  phone: 'Phone',
  website: 'Website',
  listSize: 'How big is the email list within your Klaviyo/Email Sending Provider',
  revenue: 'Current D2C Revenue Per Month (USD, Approximate)',
  emailPct: 'What percentage of revenue is coming from Klaviyo/Email Sending Provider?',
  assessment: 'Klaviyo assessment answers',
};

const NOT_ASKED = 'Not asked (Klaviyo assessment)';
const WINDOW_DAYS = 7;
export const MAX_DAYS_AHEAD = 56;

export function isTestBooking() {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('test')?.toLowerCase() === 'true';
}

function toUtcIso(date) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

const windowCache = new Map();

export function clearAvailabilityCache() {
  windowCache.clear();
}

async function fetchWindow(start, end) {
  const key = `${toUtcIso(start)}|${toUtcIso(end)}`;
  if (windowCache.has(key)) return windowCache.get(key);

  const url = new URL(AVAILABILITY_URL);
  url.searchParams.set('startTime', toUtcIso(start));
  url.searchParams.set('endTime', toUtcIso(end));
  url.searchParams.set('eventType', CALENDLY_EVENT_TYPE);

  const request = fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  }).then(async (response) => {
    if (!response.ok) throw new Error('availability');
    const data = await response.json();
    return Array.isArray(data?.times) ? data.times : [];
  }).catch((error) => {
    windowCache.delete(key);
    throw error;
  });

  windowCache.set(key, request);
  return request;
}

// Open start times from `fromDay` days ahead for `days` days, in 7-day
// requests. Returns [{ start: Date, iso: string }], sorted. Throws only if
// every request failed.
export async function fetchAvailability({ fromDay = 0, days = 14 } = {}) {
  const soonest = new Date(Date.now() + 2 * 60 * 1000);
  const ranges = [];
  for (let offset = fromDay; offset < Math.min(fromDay + days, MAX_DAYS_AHEAD); offset += WINDOW_DAYS) {
    const start = new Date(soonest);
    start.setUTCDate(start.getUTCDate() + offset);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + WINDOW_DAYS);
    ranges.push([start, end]);
  }

  const results = await Promise.allSettled(ranges.map(([start, end]) => fetchWindow(start, end)));
  if (results.length && results.every((result) => result.status === 'rejected')) {
    throw new Error('availability');
  }

  const now = Date.now();
  const seen = new Set();
  const slots = [];
  results.forEach((result) => {
    if (result.status !== 'fulfilled') return;
    result.value.forEach((item) => {
      if (!item || (item.status && item.status !== 'available')) return;
      if (Number(item.inviteesRemaining) === 0) return;
      const start = new Date(item.startTime);
      if (Number.isNaN(start.getTime()) || start.getTime() < now || seen.has(item.startTime)) return;
      seen.add(item.startTime);
      slots.push({ start, iso: item.startTime });
    });
  });
  return slots.sort((a, b) => a.start - b.start);
}

// The answers as "Question: Answer" lines.
export function formatAnswers(answers = []) {
  return answers.map(({ question, answer }) => `${question}: ${answer}`).join('\n');
}

function isSlotError(status, message) {
  return status === 400 && /available|slot/i.test(message);
}

// details: { startIso, timezone, contact, revenueLabel, shareLabel, answers, lead }
// answers: [{ question, answer }] for every question answered.
// lead: a lead code. The server then fills in name, email and website, so
// they're left out here.
export function bookingPayload({ startIso, timezone, contact = {}, revenueLabel, shareLabel, answers = [], lead = null }, { lastName = '', withAnswers = true } = {}) {
  const questionsAndAnswers = [{ question: CALENDLY_QUESTIONS.phone, answer: contact.phone }];
  if (!lead) questionsAndAnswers.push({ question: CALENDLY_QUESTIONS.website, answer: contact.website });
  questionsAndAnswers.push(
    { question: CALENDLY_QUESTIONS.listSize, answer: NOT_ASKED },
    { question: CALENDLY_QUESTIONS.revenue, answer: revenueLabel || NOT_ASKED },
    { question: CALENDLY_QUESTIONS.emailPct, answer: shareLabel || NOT_ASKED },
  );
  if (withAnswers && answers.length) questionsAndAnswers.push({ question: CALENDLY_QUESTIONS.assessment, answer: formatAnswers(answers) });

  const payload = {
    startTime: startIso,
    timezone: timezone || 'America/New_York',
    eventType: CALENDLY_EVENT_TYPE,
    questionsAndAnswers,
  };
  if (lead) return { ...payload, lead };
  return { ...payload, firstName: contact.firstName, lastName, email: contact.email };
}

// The attempts, in order, until one works: as is; with "-" as the last name
// (a request rejected for a missing last name booked nothing, so retrying
// cannot double-book); then without the extra answers entry, in case the
// event type refuses a question it doesn't have.
export const BOOKING_ATTEMPTS = [
  { lastName: '', withAnswers: true },
  { lastName: '-', withAnswers: true },
  { lastName: '-', withAnswers: false },
];

// Books the slot. Throws an Error with .status, .code and .message on
// failure. code: "slot-taken", "lead-rejected" or "failed".
export async function bookSlot(details, { fetchImpl = globalThis.fetch } = {}) {
  if (isTestBooking()) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    return { test: true };
  }

  // A lead booking has no last name, so some attempts are the same request:
  // send each distinct request once.
  const bodies = [...new Set(BOOKING_ATTEMPTS.map((attempt) => JSON.stringify(bookingPayload(details, attempt))))];

  let response;
  let data = {};
  let message = '';
  for (const body of bodies) {
    response = await fetchImpl(BOOK_URL, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body,
    });
    data = await response.json().catch(() => ({}));
    message = String(data?.error || data?.message || '');
    if (response.ok) return data;
    if (!(response.status === 400 || response.status === 422) || isSlotError(response.status, message)) break;
  }

  if (isSlotError(response.status, message)) {
    throw Object.assign(new Error('That time was just taken. Pick another.'), { status: response.status, code: 'slot-taken', data });
  }
  if (details.lead && response.status >= 400 && response.status < 500) {
    throw Object.assign(new Error('Add your details to finish booking.'), { status: response.status, code: 'lead-rejected', data });
  }
  const text = response.status >= 500 ? 'We could not reach the calendar. Try again.' : (message || 'We could not book that time. Try again.');
  throw Object.assign(new Error(text), { status: response.status, code: 'failed', data });
}
