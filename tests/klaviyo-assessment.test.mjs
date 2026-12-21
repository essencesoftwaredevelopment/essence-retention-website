import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ICONS } from "../assets/js/klaviyo-assessment/icons.mjs";
import {
  ASSESSMENT_SCREEN_COUNT,
  BENCHMARK_SHARE,
  DIVISION_OF_WORK,
  PROOF,
  QUESTIONS,
  QUESTION_IDS,
  REVENUE_DEFAULT,
  REVENUE_STEPS,
  SCREEN_IDS,
  allIcons,
  bookingRoute,
  buildReport,
  canEnter,
  executionScreen,
  formatRange,
  furthestScreen,
  googleCalendarUrl,
  isValidAnswer,
  isAnswerAllowed,
  normalizeAnswer,
  optionLabel,
  questionOptions,
  processObservations,
  progressFor,
  reportPriorities,
  revenueOpportunity,
  sessionAgenda,
} from "../assets/js/klaviyo-assessment/content.mjs";
import { parseSessionStart, sessionCalendarResponse, sessionIcs } from "../lib/session-calendar.mjs";

// The brief's eligible example, with an exact amount: $200k a month (it gave
// $100k–$250k), 10–20%, underperforming, basic flows, untested for 3+ months, no
// roadmap, in-house, short on time, more retention revenue, specialist support.
const example = {
  share: "10-20",
  revenue: 200_000,
  perception: "underperforming",
  flows: "basic",
  testing: "over-3-months",
  decisions: "no-roadmap",
  owner: "in-house",
  bottleneck: "time",
  outcome: "retention-revenue",
  path: "support",
};

const close = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 0.01, `${label}: ${actual} != ${expected}`);

// A small seeded generator, so the sampled journeys are the same every run.
function random(seed) {
  let value = seed;
  return () => {
    value = (value * 1103515245 + 12345) % 2147483648;
    return value / 2147483648;
  };
}

describe("klaviyo assessment questions", () => {
  it("asks ten single-choice questions in the brief's order", () => {
    assert.deepEqual(QUESTION_IDS, ["share", "revenue", "perception", "flows", "testing", "decisions", "owner", "bottleneck", "outcome", "path"]);
    assert.equal(ASSESSMENT_SCREEN_COUNT, 14);
    assert.equal(SCREEN_IDS[ASSESSMENT_SCREEN_COUNT - 1], "report");
    for (const id of QUESTION_IDS) assert.ok(!QUESTIONS[id].multiple, id);
  });

  it("puts any secondary answer last", () => {
    for (const [id, question] of Object.entries(QUESTIONS)) {
      const index = question.options.findIndex((option) => option.secondary);
      if (index >= 0) assert.equal(index, question.options.length - 1, id);
    }
  });

  it("steps the revenue slider by $1,000 at the low end and $50,000 at the high end", () => {
    for (let i = 1; i < REVENUE_STEPS.length; i += 1) assert.ok(REVENUE_STEPS[i] > REVENUE_STEPS[i - 1]);
    assert.equal(REVENUE_STEPS[0], 1_000);
    assert.equal(REVENUE_STEPS[1] - REVENUE_STEPS[0], 1_000);
    assert.equal(REVENUE_STEPS.at(-1) - REVENUE_STEPS.at(-2), 50_000);
    assert.ok(REVENUE_STEPS.includes(REVENUE_DEFAULT));
    assert.equal(QUESTIONS.revenue.help, "US dollars, approximate.");
  });

  it("stores revenue as an amount on a slider stop", () => {
    assert.equal(normalizeAnswer("revenue", 85_000), 85_000);
    assert.equal(normalizeAnswer("revenue", "85000"), 85_000);
    assert.equal(normalizeAnswer("revenue", 86_200), 85_000);
    assert.equal(normalizeAnswer("revenue", 9_000_000), REVENUE_STEPS.at(-1));
    assert.equal(normalizeAnswer("revenue", "prefer-not"), "");
    assert.equal(normalizeAnswer("revenue", "50k-100k"), "");
    assert.equal(normalizeAnswer("revenue", 0), "");
    assert.equal(optionLabel("revenue", 85_000), "$85,000 a month");
    assert.equal(optionLabel("revenue", 2_000_000), "$2,000,000+ a month");
  });

  it("uses share bands that meet without overlapping", () => {
    const share = QUESTIONS.share.options.filter((option) => !option.secondary);
    for (let i = 1; i < share.length; i += 1) assert.equal(share[i].low, share[i - 1].high);
    assert.equal(share.at(-1).low, BENCHMARK_SHARE);
  });

  it("asks for a share band and a revenue amount, with no way to skip either", () => {
    assert.ok(!QUESTIONS.share.options.some((option) => option.value === "unknown"));
    assert.equal(normalizeAnswer("share", "unknown"), "");
    assert.equal(QUESTIONS.revenue.options.length, 0);
  });

  it("drops answers saved by the old version of the flow", () => {
    assert.equal(normalizeAnswer("revenue", "nope"), "");
    assert.equal(normalizeAnswer("share", ["10-20"]), "");
    assert.equal(isValidAnswer("testing", "unknown"), true);
  });

  it("gives every answer and visual an icon that exists", () => {
    for (const icon of allIcons()) assert.ok(ICONS[icon], icon);
  });
});

describe("klaviyo assessment bottleneck options", () => {
  const values = (owner) => questionOptions("bottleneck", { owner }).map((option) => option.value);

  it("words and orders the bottleneck answers for whoever is responsible", () => {
    assert.equal(questionOptions("bottleneck", { owner: "founder" })[0].label, "I don't have enough time");
    assert.equal(values("agency")[0], "partner");
    assert.equal(questionOptions("bottleneck", { owner: "agency" })[0].label, "Our agency isn't delivering");
    assert.equal(questionOptions("bottleneck", { owner: "freelancer" })[0].label, "Our freelancer isn't delivering");
    assert.equal(optionLabel("bottleneck", "partner", { owner: "in-house" }), "Our team isn't delivering the results we need");
  });

  it("only offers answers that can apply, with 'nothing' last", () => {
    for (const owner of QUESTIONS.owner.options) {
      const options = questionOptions("bottleneck", { owner: owner.value });
      assert.equal(options.at(-1).value, "nothing", owner.value);
      assert.equal(new Set(options.map((option) => option.value)).size, options.length, owner.value);
      for (const option of options) assert.ok(option.icon && option.label, `${owner.value}/${option.value}`);
    }
    assert.ok(!values("founder").includes("partner"));
    assert.ok(!values("nobody").includes("partner"));
    assert.ok(values("agency").includes("partner"));
  });

  it("asks the bottleneck again when a new owner rules out the old answer", () => {
    assert.equal(isAnswerAllowed("bottleneck", "partner", { owner: "founder" }), false);
    assert.equal(canEnter("outcome", { answers: { ...example, owner: "founder", bottleneck: "partner" } }), false);
    assert.equal(canEnter("outcome", { answers: { ...example, owner: "agency", bottleneck: "partner" } }), true);
  });

  it("names the team that isn't delivering in the report", () => {
    assert.ok(buildReport({ ...example, flows: "most", testing: "30-days", decisions: "data-driven", owner: "agency", bottleneck: "partner" }).told.includes("Your agency isn't delivering."));
  });
});

describe("klaviyo assessment revenue opportunity", () => {
  it("works the brief's $75k, 10–20% example from the exact amount", () => {
    const result = revenueOpportunity({ share: "10-20", revenue: 75_000 });
    assert.equal(result.kind, "gap");
    close(result.monthly.low, 11_250, "monthly low");
    close(result.monthly.high, 18_750, "monthly high");
    close(result.annual.low, 135_000, "annual low");
    close(result.annual.high, 225_000, "annual high");
    assert.equal(result.example.revenue, 75_000);
    assert.equal(result.revenue.label, "$75,000");
    close(result.example.current, 11_250, "current");
    close(result.example.target, 26_250, "target");
    close(result.example.monthly, 15_000, "difference");
    close(result.example.annual, 180_000, "annualized");
    close(result.example.relativeIncrease, 4 / 3, "relative increase");
  });

  it("works a $200k, 10–20% example", () => {
    const result = revenueOpportunity(example);
    close(result.monthly.low, 30_000, "monthly low");
    close(result.monthly.high, 50_000, "monthly high");
    close(result.example.monthly, 40_000, "midpoint");
    close(result.example.annual, 480_000, "midpoint annualized");
  });

  it("shows no gap at or above 35%", () => {
    assert.equal(revenueOpportunity({ share: "35-plus", revenue: 300_000 }).kind, "at-benchmark");
  });

  it("keeps the 30–35% band small and honest", () => {
    const result = revenueOpportunity({ share: "30-35", revenue: 200_000 });
    assert.equal(result.monthly.low, null);
    close(result.monthly.high, 10_000, "upper end");
    assert.equal(formatRange(result.monthly), "Up to $10,000");
  });

  it("gives a full range at both ends of the slider", () => {
    const small = revenueOpportunity({ share: "20-30", revenue: 1_000 });
    close(small.monthly.low, 50, "$1k lower end");
    close(small.monthly.high, 150, "$1k upper end");

    const large = revenueOpportunity({ share: "20-30", revenue: 2_000_000 });
    close(large.monthly.low, 100_000, "$2M lower end");
    close(large.monthly.high, 300_000, "$2M upper end");
  });

  it("uses 5% for an under-10% example and hides the multiple", () => {
    const result = revenueOpportunity({ share: "under-10", revenue: 200_000 });
    assert.equal(result.example.share, 0.05);
    assert.equal(result.example.relativeIncrease, null);
  });

  it("needs both the share and the revenue", () => {
    assert.equal(revenueOpportunity({ share: "unknown", revenue: 200_000 }), null);
    assert.equal(revenueOpportunity({ share: "10-20", revenue: "prefer-not" }), null);
    assert.equal(revenueOpportunity({ share: "10-20" }), null);
  });

  it("never changes the numbers with how the founder feels", () => {
    const base = revenueOpportunity({ share: "10-20", revenue: 200_000, perception: "happy" });
    for (const option of QUESTIONS.perception.options) {
      assert.deepEqual(revenueOpportunity({ share: "10-20", revenue: 200_000, perception: option.value }), base);
    }
  });
});

describe("klaviyo assessment process observations", () => {
  it("echoes each of the three answers", () => {
    const { observations, mature } = processObservations(example);
    assert.deepEqual(observations.map((item) => item.status), ["gap", "gap", "gap"]);
    assert.equal(mature, false);
  });

  it("switches the headline when the process is mature", () => {
    const result = processObservations({ flows: "comprehensive", testing: "30-days", decisions: "data-driven" });
    assert.equal(result.mature, true);
    assert.match(result.title, /foundations look strong/);
  });

  it("treats 'Never, or I'm not sure' as not sure", () => {
    const testing = processObservations({ flows: "most", testing: "unknown", decisions: "data-driven" }).observations[1];
    assert.equal(testing.status, "investigate");
  });
});

describe("klaviyo assessment execution screen", () => {
  it("has a screen for every owner and bottleneck", () => {
    for (const owner of QUESTIONS.owner.options) {
      for (const bottleneck of QUESTIONS.bottleneck.options) {
        const screen = executionScreen({ owner: owner.value, bottleneck: bottleneck.value, revenue: 200_000 });
        assert.ok(screen?.visuals.length, `${owner.value}/${bottleneck.value}`);
        assert.equal(screen.visuals[0], DIVISION_OF_WORK);
      }
    }
  });

  it("shows who does what, the same for every owner", () => {
    const [essence, you] = DIVISION_OF_WORK.groups;
    assert.deepEqual(essence.items.map((item) => item.label), ["Account Audit", "Segmentation", "Campaign Planning", "Flow Structure", "Copywriting", "Design", "Scheduling", "A/B Tests", "Reporting"]);
    assert.deepEqual(you.items.map((item) => item.label), ["Monthly Call", "Approval", "View Reporting"]);
    assert.equal(executionScreen({ owner: "nobody", bottleneck: "nothing" }).visuals.length, 1);
  });

  it("uses Angel Ruche as proof at $100k+ and Linear Bar below", () => {
    assert.equal(executionScreen({ ...example }).proof, PROOF.angelRuche);
    assert.equal(executionScreen({ ...example, revenue: 100_000 }).proof, PROOF.angelRuche);
    assert.equal(executionScreen({ ...example, revenue: 95_000 }).proof, PROOF.linear);
    assert.equal(executionScreen({ ...example, revenue: 1_000 }).proof, PROOF.linear);
  });
});

describe("klaviyo assessment report", () => {
  it("builds the brief's example report", () => {
    const report = buildReport(example);
    assert.equal(report.headline, "Build a stronger retention revenue channel without increasing your team's workload.");
    assert.deepEqual(report.told, [
      "You feel it should be producing stronger results.",
      "You have a few basic flows.",
      "Your flows haven't been tested in over three months.",
      "You review results, but have no clear roadmap.",
    ]);
    assert.deepEqual(report.priorities.map((item) => item.key), ["coverage", "cadence", "roadmap"]);
    assert.equal(report.route, "book");
    assert.equal(report.opportunity.kind, "gap");
  });

  it("lists strengths separately and never invents gaps", () => {
    const report = buildReport({ ...example, flows: "comprehensive", testing: "30-days", decisions: "data-driven", bottleneck: "nothing" });
    assert.equal(report.told.length, 1);
    assert.equal(report.working.length, 4);
    assert.ok(report.priorities.length >= 2);
  });

  it("puts the stated 90-day outcome first", () => {
    assert.equal(reportPriorities({ ...example, outcome: "repeat" })[0].key, "repeat");
  });

  it("builds a complete report for any journey", () => {
    const next = random(7);
    const pick = (id) => {
      const choices = id === "revenue" ? REVENUE_STEPS : QUESTIONS[id].options.map((option) => option.value);
      return choices[Math.floor(next() * choices.length)];
    };
    const journeys = [];
    // Every answer of every question, with the rest from the example...
    for (const id of QUESTION_IDS) {
      for (const option of QUESTIONS[id].options) journeys.push({ ...example, [id]: option.value });
    }
    // ...and a seeded sample of mixed journeys.
    for (let i = 0; i < 3000; i += 1) journeys.push(Object.fromEntries(QUESTION_IDS.map((id) => [id, pick(id)])));

    for (const answers of journeys) {
      const report = buildReport(answers);
      const label = JSON.stringify(answers);
      assert.ok(report, label);
      assert.match(report.headline, /[.]$/, label);
      assert.ok(report.told.length >= 1 && report.told.length <= 4, label);
      assert.ok(report.priorities.length >= 2 && report.priorities.length <= 3, label);
      assert.equal(new Set(report.priorities.map((item) => item.key)).size, report.priorities.length, label);
      assert.ok(sessionAgenda(report).length >= 3, label);
    }
  });
});

describe("klaviyo assessment booking", () => {
  it("gives $100k+ brands that want specialist help the main invitation", () => {
    assert.equal(bookingRoute(example), "book");
    assert.equal(bookingRoute({ ...example, revenue: 600_000, path: "restructure" }), "book");
  });

  it("lets everyone else book through the quieter panel", () => {
    assert.equal(bookingRoute({ ...example, revenue: 75_000 }), "soft");
    assert.equal(bookingRoute({ ...example, revenue: 30_000 }), "soft");
    assert.equal(bookingRoute({ ...example, revenue: 5_000 }), "soft");
    assert.equal(bookingRoute({ ...example, path: "exploring" }), "soft");
    assert.equal(canEnter("details", { answers: { ...example, revenue: 5_000, path: "internal" } }), true);
  });

  it("builds a 30-minute Google Calendar link", () => {
    const url = new URL(googleCalendarUrl("2026-12-23T15:00:00.000000Z"));
    assert.equal(url.searchParams.get("dates"), "20261223T150000Z/20261223T153000Z");
    assert.equal(googleCalendarUrl("nonsense"), "");
  });

  it("serves a 30-minute calendar file for a sensible start time only", () => {
    const now = new Date("2026-12-21T12:00:00Z");
    const ok = sessionCalendarResponse("/api/klaviyo-assessment-calendar?start=2026-12-23T15%3A00%3A00.000000Z", now);
    assert.equal(ok.status, 200);
    assert.match(ok.headers["Content-Type"], /^text\/calendar/);
    assert.match(ok.body, /DTSTART:20261223T150000Z\r\nDTEND:20261223T153000Z/);
    assert.ok(ok.body.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));

    assert.equal(parseSessionStart("2027-12-23T15:00:00Z", now), null);
    assert.equal(parseSessionStart("2026-12-23T15:00:30Z", now), null);
    assert.equal(sessionCalendarResponse("/api/klaviyo-assessment-calendar", now).status, 400);
    assert.match(sessionIcs(new Date("2026-12-23T15:00:00Z"), now), /^BEGIN:VCALENDAR\r\n/);
  });
});

describe("klaviyo assessment navigation", () => {
  it("only enters a screen once every earlier question is answered", () => {
    assert.equal(canEnter("share", { answers: {} }), true);
    assert.equal(canEnter("revenue", { answers: {} }), false);
    assert.equal(canEnter("opportunity", { answers: { share: "10-20", revenue: 75_000 } }), false);
    assert.equal(canEnter("opportunity", { answers: { share: "10-20", revenue: 75_000, perception: "room" } }), true);
    assert.equal(canEnter("report", { answers: example }), true);
    assert.equal(canEnter("schedule", { answers: example }), false);
    assert.equal(canEnter("schedule", { answers: example, contactComplete: true }), true);
    assert.equal(canEnter("booked", { answers: example }), false);
  });

  it("resumes at the furthest screen that can be entered", () => {
    assert.equal(furthestScreen({ answers: { share: "10-20", revenue: 50_000 } }), "perception");
    assert.equal(furthestScreen({ answers: { share: "unknown", revenue: "prefer-not" } }), "share");
    assert.equal(furthestScreen({ answers: example }), "details");
  });

  it("fills the progress bar over the 14 assessment screens", () => {
    assert.equal(progressFor("share"), 1 / 14);
    assert.equal(progressFor("report"), 1);
    assert.equal(progressFor("schedule"), 1);
  });
});
