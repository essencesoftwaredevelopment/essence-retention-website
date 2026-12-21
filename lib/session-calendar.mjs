// The calendar file (.ics) for a booked Klaviyo Revenue Opportunity Session.
//
// There is no tel:/mailto:-style link that adds an event to a calendar. The
// closest thing is an iCalendar file served as text/calendar: iPhone, iPad and
// Mac open it straight in Calendar with an "Add" prompt, and Windows opens it
// in Outlook. Android uses Google Calendar's add-event link instead (see
// googleCalendarUrl in content.mjs).
//
// The only input is the start time. The title, length and details are fixed,
// so the endpoint cannot be used to make arbitrary events on this domain.

import { BOOKED_COPY, SESSION_MINUTES } from "../assets/js/klaviyo-assessment/content.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS_AHEAD = 120;

// A start time worth serving: a real instant on a whole minute, from a day ago
// to 120 days ahead. Returns a Date or null.
export function parseSessionStart(value, now = new Date()) {
  if (typeof value !== "string" || value.length > 40) return null;
  const start = new Date(value);
  if (Number.isNaN(start.getTime())) return null;
  if (start.getUTCSeconds() !== 0 || start.getUTCMilliseconds() !== 0) return null;
  const offset = start.getTime() - now.getTime();
  if (offset < -DAY_MS || offset > MAX_DAYS_AHEAD * DAY_MS) return null;
  return start;
}

function stamp(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

// RFC 5545 text: escape backslash, semicolon, comma and newlines.
function text(value) {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

// Lines longer than 75 octets are folded: CRLF, then a space (RFC 5545 3.1).
function fold(line) {
  const parts = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let cut = 74;
    while (Buffer.byteLength(rest.slice(0, cut)) > 74) cut -= 1;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  parts.push(rest);
  return parts.join("\r\n ");
}

export function sessionIcs(start, now = new Date()) {
  const end = new Date(start.getTime() + SESSION_MINUTES * 60_000);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ESSENCE Retention//Klaviyo assessment//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${stamp(start)}-klaviyo-session@essenceretention.com`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${text(BOOKED_COPY.eventTitle)}`,
    `DESCRIPTION:${text(BOOKED_COPY.eventDetails)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Reminder",
    "TRIGGER:-PT15M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].map(fold).join("\r\n") + "\r\n";
}

// Shared by the Vercel function and the dev server. Returns { status,
// headers, body }.
export function sessionCalendarResponse(url, now = new Date()) {
  const start = parseSessionStart(new URL(url, "http://localhost").searchParams.get("start"), now);
  if (!start) {
    return {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      body: "Invalid start time.",
    };
  }
  return {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="essence-klaviyo-session.ics"',
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
    body: sessionIcs(start, now),
  };
}
