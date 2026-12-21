// Calendly availability and booking for the Klaviyo assessment.
//
// Uses the same proxy endpoints and Calendly event type as /booking
// (assets/js/booking.js), so bookings land in the same calendar. The answers
// are sent under the event type's existing question texts.
//
// Before launch: make one real booking from /klaviyo-assessment and check it
// in Calendly. The assessment sends revenue as an amount ("$85,000 a month"),
// not one of /booking's ranges, and does not ask list size. If Calendly
// rejects those answers,
// or to show the assessment answers to whoever takes the call, set up a
// dedicated event type with questions for them and change the constants here.
//
// Add ?test=true to the page URL to skip the booking request: the flow then
// shows the confirmation without creating an event.

export const AVAILABILITY_URL = 'https://api.shieldsoutboundserver.org/api/clients/essence-retention/calendly/available-times';
export const BOOK_URL = 'https://api.shieldsoutboundserver.org/api/clients/essence-retention/calendly/book';
export const CALENDLY_EVENT_TYPE = '30336f6d-1955-4c5f-ad3c-49f319bd61e3';

export const CALENDLY_QUESTIONS = {
  phone: 'Phone',
  website: 'Website',
  listSize: 'How big is the email list within your Klaviyo/Email Sending Provider',
  revenue: 'Current D2C Revenue Per Month (USD, Approximate)',
  emailPct: 'What percentage of revenue is coming from Klaviyo/Email Sending Provider?',
};

const NOT_ASKED = 'Not asked (Klaviyo assessment)';
const WINDOW_DAYS = 7;
export const MAX_DAYS_AHEAD = 56;

export function isTestBooking() {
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

export function bookingPayload({ startIso, timezone, contact, revenueLabel, shareLabel }, lastName = '') {
  return {
    startTime: startIso,
    firstName: contact.firstName,
    lastName,
    email: contact.email,
    timezone: timezone || 'America/New_York',
    eventType: CALENDLY_EVENT_TYPE,
    questionsAndAnswers: [
      { question: CALENDLY_QUESTIONS.phone, answer: contact.phone },
      { question: CALENDLY_QUESTIONS.website, answer: contact.website },
      { question: CALENDLY_QUESTIONS.listSize, answer: NOT_ASKED },
      { question: CALENDLY_QUESTIONS.revenue, answer: revenueLabel },
      { question: CALENDLY_QUESTIONS.emailPct, answer: shareLabel || NOT_ASKED },
    ],
  };
}

// Books the slot. Throws an Error with .status and .message on failure.
export async function bookSlot(details) {
  if (isTestBooking()) {
    await new Promise((resolve) => window.setTimeout(resolve, 450));
    return { test: true };
  }

  const post = (lastName) => fetch(BOOK_URL, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(bookingPayload(details, lastName)),
  });

  let response = await post('');
  // Same fallback as /booking: a request rejected for a missing last name
  // booked nothing, so retrying once with "-" cannot double-book.
  if (response.status === 400 || response.status === 422) {
    response = await post('-');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const raw = String(data?.error || data?.message || '');
    let message = raw || 'We could not book that time. Try again.';
    if (response.status === 400 && /available|slot/i.test(raw)) message = 'That time was just taken. Pick another.';
    if (response.status >= 500) message = 'We could not reach the calendar. Try again.';
    throw Object.assign(new Error(message), { status: response.status, data });
  }
  return data;
}
