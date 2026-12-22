// GET /api/klaviyo-assessment-calendar?start=<ISO time>
// The .ics file behind the assessment's "Add to calendar" button. See
// lib/session-calendar.mjs.

import { sessionCalendarResponse } from "../lib/session-calendar.mjs";

export default function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.status(405).end();
    return;
  }
  const { status, headers, body } = sessionCalendarResponse(req.url);
  Object.entries(headers).forEach(([name, value]) => res.setHeader(name, value));
  res.status(status).send(req.method === "HEAD" ? "" : body);
}
