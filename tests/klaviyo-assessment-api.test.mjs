import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { answerSummary, assessmentSnapshot } from "../assets/js/klaviyo-assessment/content.mjs";
import {
  API_BASE,
  BOOKING_ATTEMPTS,
  BOOK_URL,
  CALENDLY_EVENT_TYPE,
  CALENDLY_QUESTIONS,
  bookSlot,
  bookingPayload,
  formatAnswers,
} from "../assets/js/klaviyo-assessment/booking-api.mjs";
import {
  ANSWERS_ENDPOINT_ENABLED,
  ANSWERS_URL,
  LEAD_URL,
  LOOKUP_TIMEOUT_MS,
  answersPayload,
  isLeadCode,
  leadCodeFromSearch,
  lookupLead,
  sendAnswers,
} from "../assets/js/klaviyo-assessment/leads-api.mjs";

const CODE = "1041-aB3_xY9-kLmN0pQr";

const answers = {
  share: "10-20",
  revenue: 200_000,
  perception: "underperforming",
  flows: ["welcome", "abandoned-cart"],
  popup: "under-3",
  campaigns: "2-3-month",
  owner: "agency",
  bottleneck: "partner",
  outcome: "repeat",
  urgency: "asap",
  intent: "restructure",
};

// A fetch Response stand-in. body undefined: the server sent something that isn't JSON.
function reply(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError("Unexpected token < in JSON");
      return body;
    },
  };
}

// A fake fetch that answers each call with the next reply (the last one repeats)
// and records what it was sent.
function fakeFetch(...replies) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init, body: init.body ? JSON.parse(init.body) : null });
    const next = replies[Math.min(calls.length - 1, replies.length - 1)];
    if (next instanceof Error) throw next;
    return next;
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

const answerFor = (payload, question) => payload.questionsAndAnswers.find((item) => item.question === question)?.answer;

describe("klaviyo assessment lead links", () => {
  it("recognizes a lead code: an ID, a dash and 16 characters", () => {
    assert.equal(isLeadCode(CODE), true);
    assert.equal(isLeadCode("1-abcdefghijklmnop"), true);
    assert.equal(isLeadCode("1041-abcdefghijklmno"), false);
    assert.equal(isLeadCode("1041-abcdefghijklmnopq"), false);
    assert.equal(isLeadCode("0041-abcdefghijklmnop"), false);
    assert.equal(isLeadCode("abc-abcdefghijklmnop"), false);
    assert.equal(isLeadCode("1041-abcdefgh!jklmnop"), false);
    assert.equal(isLeadCode(""), false);
    assert.equal(isLeadCode(null), false);
    assert.equal(isLeadCode(1041), false);
  });

  it("reads the code from ?lead= in the page URL", () => {
    assert.equal(leadCodeFromSearch(`?lead=${CODE}`), CODE);
    assert.equal(leadCodeFromSearch(`?utm_source=email&lead=${CODE}`), CODE);
    assert.equal(leadCodeFromSearch("?lead=1041"), null);
    assert.equal(leadCodeFromSearch("?other=1"), null);
    assert.equal(leadCodeFromSearch(""), null);
    assert.equal(leadCodeFromSearch(undefined), null);
  });

  it("calls the Shields API on the same base as booking", () => {
    assert.ok(API_BASE.startsWith("https://"));
    assert.equal(LEAD_URL, `${API_BASE}/assessment/lead`);
    assert.equal(ANSWERS_URL, `${API_BASE}/assessment/answers`);
    assert.ok(BOOK_URL.startsWith(API_BASE));
  });

  it("gives up on the lookup after three seconds by default", () => {
    assert.equal(LOOKUP_TIMEOUT_MS, 3000);
  });
});

describe("klaviyo assessment lead lookup", () => {
  it("returns only the first name and domain", async () => {
    const fetchImpl = fakeFetch(reply(200, { firstName: "Paige", domain: "aercosmetics.com", email: "paige@aercosmetics.com" }));
    const lead = await lookupLead(CODE, { fetchImpl, enabled: true });
    assert.deepEqual(lead, { firstName: "Paige", domain: "aercosmetics.com" });
    assert.equal(fetchImpl.calls.length, 1);
    const url = new URL(fetchImpl.calls[0].url);
    assert.equal(`${url.origin}${url.pathname}`, LEAD_URL);
    assert.equal(url.searchParams.get("code"), CODE);
  });

  it("never calls the server for a bad code", async () => {
    const fetchImpl = fakeFetch(reply(200, { firstName: "Paige", domain: "aercosmetics.com" }));
    for (const code of [null, "", "1041", "1041-short", "nope-abcdefghijklmnop", `${CODE}x`]) {
      assert.equal(await lookupLead(code, { fetchImpl, enabled: true }), null, String(code));
    }
    assert.equal(fetchImpl.calls.length, 0);
  });

  it("does nothing while switched off", async () => {
    const fetchImpl = fakeFetch(reply(200, { firstName: "Paige", domain: "aercosmetics.com" }));
    assert.equal(await lookupLead(CODE, { fetchImpl, enabled: false }), null);
    assert.equal(fetchImpl.calls.length, 0);
  });

  it("carries on with no lead on a 404", async () => {
    assert.equal(await lookupLead(CODE, { fetchImpl: fakeFetch(reply(404, { error: "Not found" })), enabled: true }), null);
  });

  it("carries on with no lead when the reply isn't JSON", async () => {
    assert.equal(await lookupLead(CODE, { fetchImpl: fakeFetch(reply(200)), enabled: true }), null);
  });

  it("carries on with no lead when the name or domain is missing", async () => {
    for (const body of [{}, { firstName: "Paige" }, { domain: "aercosmetics.com" }, { firstName: "", domain: "aercosmetics.com" }, null, []]) {
      assert.equal(await lookupLead(CODE, { fetchImpl: fakeFetch(reply(200, body)), enabled: true }), null, JSON.stringify(body));
    }
  });

  it("carries on with no lead when the request fails", async () => {
    assert.equal(await lookupLead(CODE, { fetchImpl: fakeFetch(new TypeError("Failed to fetch")), enabled: true }), null);
  });

  it("carries on with no lead when the server is too slow", async () => {
    // Answers after a second, unless the request is aborted first.
    const slowFetch = (url, { signal } = {}) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(reply(200, { firstName: "Paige", domain: "aercosmetics.com" })), 1000);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason);
      });
    });
    const started = Date.now();
    assert.equal(await lookupLead(CODE, { fetchImpl: slowFetch, enabled: true, timeoutMs: 30 }), null);
    assert.ok(Date.now() - started < 900, `took ${Date.now() - started}ms`);
  });
});

describe("klaviyo assessment answer tracking", () => {
  const payload = answersPayload({
    sessionId: "s-123",
    lead: CODE,
    version: "v4",
    event: "answered",
    screen: "popup",
    answers: { share: "10-20", revenue: 200_000, popup: "under-3" },
    at: new Date("2026-12-28T15:04:05.123Z"),
  });

  it("sends the brief's fields and nothing else", () => {
    assert.deepEqual(Object.keys(payload).sort(), ["answers", "at", "details", "email", "event", "lead", "screen", "sessionId", "snapshot", "test", "version"]);
    assert.deepEqual(payload, {
      sessionId: "s-123",
      lead: CODE,
      version: "v4",
      event: "answered",
      screen: "popup",
      answers: { share: "10-20", revenue: 200_000, popup: "under-3" },
      email: null,
      snapshot: null,
      details: {},
      test: false,
      at: "2026-12-28T15:04:05Z",
    });
  });

  it("carries the scenario, priorities and qualification for the sales team", () => {
    const snapshot = assessmentSnapshot(answers);
    const full = answersPayload({ sessionId: "s-9", version: "v5", event: "completed", screen: "report", answers, snapshot, details: { route: "book" }, test: true, at: "2026-12-28T15:04:05Z" });
    assert.equal(full.test, true);
    assert.deepEqual(full.details, { route: "book" });
    assert.equal(full.snapshot.summary.length, answerSummary(answers).length);
    assert.equal(full.snapshot.scenario.kind, "gap");
    assert.equal(full.snapshot.scenario.gapMonthly, 40_000);
    assert.equal(full.snapshot.scenario.gapAnnual, 480_000);
    assert.equal(full.snapshot.priorities.length, 3);
    for (const key of ["owner", "bottleneck", "outcome", "urgency", "intent", "tier", "route"]) assert.ok(full.snapshot[key], key);
    assert.equal(assessmentSnapshot({}), null);
    assert.deepEqual(assessmentSnapshot({ share: "10-20" }).priorities, []);
  });

  it("sends null for a missing lead and email", () => {
    const anonymous = answersPayload({ sessionId: "s-1", version: "v4", event: "started", screen: "share", answers: {}, at: "2026-12-28T15:04:05Z" });
    assert.equal(anonymous.lead, null);
    assert.equal(anonymous.email, null);
    assert.equal(anonymous.at, "2026-12-28T15:04:05Z");
  });

  it("stays switched off until the endpoint exists", () => {
    assert.equal(ANSWERS_ENDPOINT_ENABLED, false);
    const fetchImpl = fakeFetch(reply(200, {}));
    sendAnswers(payload, { fetchImpl });
    sendAnswers(payload, { fetchImpl, enabled: false });
    assert.equal(fetchImpl.calls.length, 0);
  });

  it("posts in the background with keepalive once switched on", () => {
    const fetchImpl = fakeFetch(reply(200, {}));
    sendAnswers(payload, { fetchImpl, enabled: true });
    assert.equal(fetchImpl.calls.length, 1);
    const [call] = fetchImpl.calls;
    assert.equal(call.url, ANSWERS_URL);
    assert.equal(call.init.method, "POST");
    assert.equal(call.init.keepalive, true);
    assert.deepEqual(call.body, payload);
  });

  it("sends every event the brief lists, and refuses others", () => {
    for (const event of ["started", "answered", "completed", "email_added", "booking_started", "booking_failed", "booked"]) {
      const fetchImpl = fakeFetch(reply(200, {}));
      sendAnswers({ ...payload, event }, { fetchImpl, enabled: true });
      assert.equal(fetchImpl.calls.length, 1, event);
    }
    const fetchImpl = fakeFetch(reply(200, {}));
    sendAnswers({ ...payload, event: "clicked" }, { fetchImpl, enabled: true });
    sendAnswers({ ...payload, event: undefined }, { fetchImpl, enabled: true });
    assert.equal(fetchImpl.calls.length, 0);
  });

  it("never throws, even when the request fails", async () => {
    const unhandled = [];
    const onUnhandled = (reason) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    try {
      assert.doesNotThrow(() => sendAnswers(payload, { enabled: true, fetchImpl: () => { throw new TypeError("Failed to fetch"); } }));
      assert.doesNotThrow(() => sendAnswers(payload, { enabled: true, fetchImpl: () => Promise.reject(new TypeError("Failed to fetch")) }));
      assert.doesNotThrow(() => sendAnswers(payload, { enabled: true, fetchImpl: fakeFetch(new TypeError("Failed to fetch")) }));
      await new Promise((resolve) => setTimeout(resolve, 10));
      assert.deepEqual(unhandled, []);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});

describe("klaviyo assessment booking request", () => {
  const details = {
    startIso: "2026-12-23T15:00:00Z",
    timezone: "Europe/Dublin",
    contact: { firstName: "Paige", email: "paige@aercosmetics.com", website: "aercosmetics.com", phone: "+1 555 0100" },
    answers: answerSummary(answers),
  };

  it("sends all 11 answers with the booking", () => {
    const payload = bookingPayload(details);
    const entry = answerFor(payload, "Klaviyo assessment answers");
    assert.equal(CALENDLY_QUESTIONS.assessment, "Klaviyo assessment answers");
    assert.ok(entry, "no answers entry");
    const lines = entry.split("\n");
    assert.equal(lines.length, 11);
    for (const { question, answer } of answerSummary(answers)) assert.ok(lines.includes(`${question}: ${answer}`), question);
    assert.ok(entry.includes("Our agency isn't delivering"));
  });

  it("formats answers as 'Question: Answer' lines", () => {
    assert.equal(formatAnswers([{ question: "A?", answer: "Yes" }, { question: "B?", answer: "No" }]), "A?: Yes\nB?: No");
    assert.equal(formatAnswers([]), "");
  });

  it("books the quiz's own Calendly event, not /booking's", () => {
    assert.equal(CALENDLY_EVENT_TYPE, "91626469-89ec-47c8-ae5d-3adc2f910951");
    assert.equal(bookingPayload(details).eventType, CALENDLY_EVENT_TYPE);
  });

  it("sends only Phone, Website and the answers", () => {
    const questions = (payload) => payload.questionsAndAnswers.map((entry) => entry.question);
    assert.deepEqual(questions(bookingPayload(details)), ["Phone", "Website", "Klaviyo assessment answers"]);
    assert.deepEqual(questions(bookingPayload({ ...details, contact: { phone: "+1 555 0100" }, lead: CODE })), ["Phone", "Klaviyo assessment answers"]);
    assert.deepEqual(questions(bookingPayload(details, { lastName: "-", withAnswers: false })), ["Phone", "Website"]);
  });

  it("sends the revenue inside the answers", () => {
    assert.ok(answerFor(bookingPayload(details), CALENDLY_QUESTIONS.assessment).includes("$200,000 a month"));
  });

  it("sends name, email and website without a lead code", () => {
    const payload = bookingPayload(details);
    assert.equal(payload.firstName, "Paige");
    assert.equal(payload.email, "paige@aercosmetics.com");
    assert.equal(answerFor(payload, CALENDLY_QUESTIONS.website), "aercosmetics.com");
    assert.equal(answerFor(payload, CALENDLY_QUESTIONS.phone), "+1 555 0100");
    assert.ok(!("lead" in payload));
  });

  it("sends the lead code and leaves name, email and website to the server", () => {
    const payload = bookingPayload({ ...details, contact: { phone: "+1 555 0100" }, lead: CODE });
    assert.equal(payload.lead, CODE);
    assert.ok(!("firstName" in payload));
    assert.ok(!("email" in payload));
    assert.equal(answerFor(payload, CALENDLY_QUESTIONS.website), undefined);
    assert.equal(answerFor(payload, CALENDLY_QUESTIONS.phone), "+1 555 0100");
    assert.ok(answerFor(payload, CALENDLY_QUESTIONS.assessment));
  });

  it("tries a blank last name, then '-', then without the answers entry", () => {
    assert.deepEqual(BOOKING_ATTEMPTS, [
      { lastName: "", withAnswers: true },
      { lastName: "-", withAnswers: true },
      { lastName: "-", withAnswers: false },
    ]);
  });
});

describe("klaviyo assessment booking", () => {
  const details = {
    startIso: "2026-12-23T15:00:00Z",
    timezone: "Europe/Dublin",
    contact: { firstName: "Paige", email: "paige@aercosmetics.com", website: "aercosmetics.com", phone: "+1 555 0100" },
    answers: answerSummary(answers),
  };

  it("books on the first try when the server accepts it", async () => {
    const fetchImpl = fakeFetch(reply(200, { ok: true, uri: "event-1" }));
    assert.deepEqual(await bookSlot(details, { fetchImpl }), { ok: true, uri: "event-1", answersIncluded: true });
    assert.equal(fetchImpl.calls.length, 1);
    assert.equal(fetchImpl.calls[0].url, BOOK_URL);
    assert.equal(fetchImpl.calls[0].init.method, "POST");
  });

  it("retries in order on 400 and 422, then gives up", async () => {
    for (const status of [400, 422]) {
      const fetchImpl = fakeFetch(reply(status, { error: "lastName is required" }));
      await assert.rejects(bookSlot(details, { fetchImpl }), (error) => error.code === "failed" && error.status === status);
      const bodies = fetchImpl.calls.map((call) => call.body);
      assert.deepEqual(bodies.map((body) => body.lastName), ["", "-", "-"], String(status));
      assert.deepEqual(bodies.map((body) => Boolean(answerFor(body, CALENDLY_QUESTIONS.assessment))), [true, true, false], String(status));
    }
  });

  it("stops retrying once an attempt works", async () => {
    const fetchImpl = fakeFetch(reply(400, { error: "lastName is required" }), reply(201, { uri: "event-2" }));
    assert.deepEqual(await bookSlot(details, { fetchImpl }), { uri: "event-2", answersIncluded: true });
    assert.equal(fetchImpl.calls.length, 2);
    assert.equal(fetchImpl.calls[1].body.lastName, "-");
  });

  it("says when Calendly only took the booking without the answers", async () => {
    const fetchImpl = fakeFetch(
      reply(400, { error: "lastName is required" }),
      reply(422, { error: "Unknown question" }),
      reply(201, { uri: "event-3" }),
    );
    assert.deepEqual(await bookSlot(details, { fetchImpl }), { uri: "event-3", answersIncluded: false });
    assert.equal(answerFor(fetchImpl.calls[2].body, CALENDLY_QUESTIONS.assessment), undefined);
  });

  it("stops on a taken slot and says so", async () => {
    const fetchImpl = fakeFetch(reply(400, { error: "This time slot is no longer available" }));
    await assert.rejects(bookSlot(details, { fetchImpl }), (error) => error.code === "slot-taken" && error.status === 400);
    assert.equal(fetchImpl.calls.length, 1);
  });

  it("asks for details when the server refuses a lead booking", async () => {
    const leadDetails = { ...details, contact: { phone: "+1 555 0100" }, lead: CODE };
    for (const status of [400, 403, 404, 422]) {
      const fetchImpl = fakeFetch(reply(status, { error: "Unknown lead" }));
      await assert.rejects(bookSlot(leadDetails, { fetchImpl }), (error) => error.code === "lead-rejected" && error.status === status, String(status));
      for (const call of fetchImpl.calls) assert.equal(call.body.lead, CODE);
    }
  });

  it("says it could not reach the calendar on a server error", async () => {
    for (const lead of [null, CODE]) {
      const fetchImpl = fakeFetch(reply(502));
      await assert.rejects(bookSlot({ ...details, lead }, { fetchImpl }), (error) => /could not reach the calendar/.test(error.message) && error.status === 502);
    }
  });
});
