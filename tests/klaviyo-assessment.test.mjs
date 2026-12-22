import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ICONS } from "../assets/js/klaviyo-assessment/icons.mjs";
import * as content from "../assets/js/klaviyo-assessment/content.mjs";
import {
  ASSESSMENT_SCREEN_COUNT,
  BENCHMARK_SHARE,
  BOOKING_REVENUE_CUTOFF,
  DIVISION_OF_WORK,
  EMAIL_COPY,
  LEAVE_WITH,
  PERCEPTION_LEAD,
  PROOF,
  QUESTIONS,
  QUESTION_IDS,
  REVENUE_STEPS,
  SCREEN_IDS,
  allIcons,
  answerSummary,
  bookingCta,
  bookingRoute,
  buildReport,
  canEnter,
  executionScreen,
  formatRange,
  furthestScreen,
  googleCalendarUrl,
  isAnswerAllowed,
  isValidAnswer,
  missingFlows,
  MISSING_COPY,
  missingObservations,
  nextScreen,
  normalizeAnswer,
  optionLabel,
  previousScreen,
  progressFor,
  proofFor,
  questionOptions,
  reportPriorities,
  revenueOpportunity,
  sessionAgenda,
  stepNumber,
  toggleMultiple,
  unknownShareLine,
} from "../assets/js/klaviyo-assessment/content.mjs";
import { parseSessionStart, sessionCalendarResponse, sessionIcs } from "../lib/session-calendar.mjs";

// A full journey: $200k a month at 10–20%, not getting the results it should,
// five of the seven flows live, a weak popup, 2 or 3 campaigns a month, an
// in-house team short on time, after more retention revenue, as soon as possible.
const example = {
  share: "10-20",
  revenue: 200_000,
  perception: "underperforming",
  flows: ["welcome", "abandoned-cart", "abandoned-checkout", "site-abandonment", "browse-abandonment"],
  popup: "under-3",
  campaigns: "2-3-month",
  owner: "in-house",
  bottleneck: "time",
  outcome: "retention-revenue",
  urgency: "asap",
};

// A journey saved by the previous version of the flow.
const oldExample = {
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

const ALL_FLOWS = ["welcome", "abandoned-cart", "abandoned-checkout", "site-abandonment", "browse-abandonment", "post-purchase", "win-back"];

const close = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 0.01, `${label}: ${actual} != ${expected}`);
const labels = (id) => QUESTIONS[id].options.map((option) => option.label);
const withoutStop = (line) => line.replace(/\.$/, "");

// A small seeded generator, so the sampled journeys are the same every run.
function random(seed) {
  let value = seed;
  return () => {
    value = (value * 1103515245 + 12345) % 2147483648;
    return value / 2147483648;
  };
}

describe("klaviyo assessment questions", () => {
  it("asks ten questions in the brief's 3 / 3 / 2 / 2 order", () => {
    assert.deepEqual(QUESTION_IDS, ["share", "revenue", "perception", "flows", "popup", "campaigns", "owner", "bottleneck", "outcome", "urgency"]);
    assert.deepEqual(SCREEN_IDS, [
      "share", "revenue", "perception", "opportunity",
      "flows", "popup", "campaigns", "missing",
      "owner", "bottleneck", "execution",
      "outcome", "urgency",
      "email", "report", "book", "booked",
    ]);
  });

  it("books on one screen after the report, with times and details together", () => {
    assert.ok(!SCREEN_IDS.includes("details"));
    assert.ok(!SCREEN_IDS.includes("schedule"));
    assert.equal(nextScreen("report", {}), "book");
    assert.equal(previousScreen("book", {}), "report");
    const { urgency, ...withoutUrgency } = example;
    assert.equal(canEnter("book", { answers: withoutUrgency }), false);
    assert.equal(canEnter("book", { answers: example }), true);
  });

  it("has no separate details or schedule screens", () => {
    assert.ok(!SCREEN_IDS.includes("details"));
    assert.ok(!SCREEN_IDS.includes("schedule"));
    assert.equal(canEnter("details", { answers: example }), false);
    assert.equal(canEnter("schedule", { answers: example }), false);
  });

  it("puts any secondary answer last", () => {
    for (const [id, question] of Object.entries(QUESTIONS)) {
      const index = question.options.findIndex((option) => option.secondary);
      if (index >= 0) assert.equal(index, question.options.length - 1, id);
    }
  });

  it("offers a real 'I'm not sure' on Q1 that moves them on", () => {
    const notSure = QUESTIONS.share.options.at(-1);
    assert.equal(notSure.label, "I'm not sure");
    assert.equal(notSure.secondary, true);
    assert.equal(normalizeAnswer("share", notSure.value), notSure.value);
    assert.equal(isValidAnswer("share", notSure.value), true);
    assert.equal(canEnter("revenue", { answers: { share: notSure.value } }), true);
  });

  it("uses share bands that meet without overlapping", () => {
    const share = QUESTIONS.share.options.filter((option) => !option.secondary);
    for (let i = 1; i < share.length; i += 1) assert.equal(share[i].low, share[i - 1].high);
    assert.equal(share.at(-1).low, BENCHMARK_SHARE);
  });

  it("steps the revenue slider by $1,000 at the low end and $50,000 at the high end", () => {
    for (let i = 1; i < REVENUE_STEPS.length; i += 1) assert.ok(REVENUE_STEPS[i] > REVENUE_STEPS[i - 1]);
    assert.equal(REVENUE_STEPS[0], 1_000);
    assert.equal(REVENUE_STEPS[1] - REVENUE_STEPS[0], 1_000);
    assert.equal(REVENUE_STEPS.at(-1) - REVENUE_STEPS.at(-2), 50_000);
    assert.equal(QUESTIONS.revenue.help, "US dollars, approximate.");
  });

  it("starts the revenue slider with no amount picked", () => {
    assert.ok(!("REVENUE_DEFAULT" in content));
    assert.equal(QUESTIONS.revenue.options.length, 0);
    for (const empty of ["", undefined, null]) {
      assert.equal(isValidAnswer("revenue", empty), false, String(empty));
    }
    assert.equal(canEnter("perception", { answers: { share: "10-20" } }), false);
    assert.equal(canEnter("perception", { answers: { share: "10-20", revenue: "" } }), false);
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

  it("asks which flows are live, choosing all that apply", () => {
    assert.equal(QUESTIONS.flows.title, "Which of these flows are live?");
    assert.equal(QUESTIONS.flows.multiple, true);
    assert.deepEqual(labels("flows"), [
      "Welcome",
      "Abandoned cart",
      "Abandoned checkout",
      "Site abandonment",
      "Browse abandonment",
      "Post-purchase",
      "Win-back",
      "None of these",
      "I'm not sure",
    ]);
  });

  it("clears the other flows when 'None of these' or 'I'm not sure' is ticked", () => {
    const none = QUESTIONS.flows.options.find((option) => option.label === "None of these").value;
    const notSure = QUESTIONS.flows.options.find((option) => option.label === "I'm not sure").value;
    assert.deepEqual(toggleMultiple("flows", ["welcome", "win-back"], none, true), [none]);
    assert.deepEqual(toggleMultiple("flows", ["welcome", "win-back"], notSure, true), [notSure]);
    assert.deepEqual(toggleMultiple("flows", [none], notSure, true), [notSure]);
  });

  it("clears 'None of these' and 'I'm not sure' when a flow is ticked", () => {
    const none = QUESTIONS.flows.options.find((option) => option.label === "None of these").value;
    const notSure = QUESTIONS.flows.options.find((option) => option.label === "I'm not sure").value;
    assert.deepEqual(toggleMultiple("flows", [none], "welcome", true), ["welcome"]);
    assert.deepEqual(toggleMultiple("flows", [notSure], "post-purchase", true), ["post-purchase"]);
    assert.deepEqual(toggleMultiple("flows", ["welcome"], "win-back", true), ["welcome", "win-back"]);
    assert.deepEqual(toggleMultiple("flows", ["welcome", "win-back"], "welcome", false), ["win-back"]);
  });

  it("needs at least one flow answer", () => {
    assert.equal(isValidAnswer("flows", []), false);
    assert.equal(isValidAnswer("flows", ["welcome"]), true);
    assert.deepEqual(normalizeAnswer("flows", ["welcome", "nonsense"]), ["welcome"]);
  });

  it("asks the popup, campaign and urgency questions with the brief's answers", () => {
    assert.equal(QUESTIONS.popup.title, "What share of people who see your popup sign up?");
    assert.deepEqual(labels("popup"), ["Under 3%", "3% to 8%", "Over 8%", "We don't have a popup", "I'm not sure"]);
    assert.equal(QUESTIONS.campaigns.title, "How often do you send email campaigns?");
    assert.deepEqual(labels("campaigns"), [
      "3 or more a week",
      "1 or 2 a week",
      "2 or 3 a month",
      "Once a month or less",
      "We don't send campaigns",
      "I'm not sure",
    ]);
    assert.equal(QUESTIONS.urgency.title, "How soon do you want this fixed?");
    assert.deepEqual(labels("urgency"), ["As soon as possible", "In the next 30 days", "This quarter", "Just looking, or doing it ourselves"]);
  });

  it("drops answers saved by the old version of the flow", () => {
    for (const id of ["testing", "decisions", "path"]) {
      assert.equal(QUESTIONS[id], undefined, id);
      assert.ok(!QUESTION_IDS.includes(id), id);
      assert.equal(isValidAnswer(id, oldExample[id]), false, id);
    }
    assert.deepEqual(normalizeAnswer("flows", "basic"), []);
    assert.deepEqual(normalizeAnswer("flows", "most"), []);
    assert.equal(normalizeAnswer("revenue", "nope"), "");
    assert.equal(normalizeAnswer("share", ["10-20"]), "");
    assert.equal(buildReport(oldExample), null);
    assert.equal(canEnter("report", { answers: oldExample }), false);
  });

  it("gives every answer and visual an icon that exists", () => {
    for (const icon of allIcons()) assert.ok(ICONS[icon], icon);
  });

  it("lists every answer as the founder saw it", () => {
    const summary = answerSummary(example);
    assert.equal(summary.length, 10);
    assert.deepEqual(summary.map((item) => item.question), QUESTION_IDS.map((id) => QUESTIONS[id].title));
    assert.equal(summary[3].answer, "Welcome, Abandoned cart, Abandoned checkout, Site abandonment, Browse abandonment");
    assert.equal(summary[7].answer, "Our team doesn't have enough time");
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
    const told = buildReport({ ...example, owner: "agency", bottleneck: "partner" }).told.map(withoutStop);
    assert.ok(told.includes("Our agency isn't delivering"), told.join(" | "));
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

  it("shows revenue x 35% when they're not sure of their share", () => {
    const result = revenueOpportunity({ share: "unknown", revenue: 200_000 });
    assert.equal(result.kind, "unknown-share");
    close(result.potential, 70_000, "35% of $200k");
    assert.equal(unknownShareLine(result), "At 35%, Klaviyo would bring in $70K a month. We'll find your real number on the call.");
  });

  it("needs the revenue amount", () => {
    assert.equal(revenueOpportunity({ share: "10-20", revenue: "prefer-not" }), null);
    assert.equal(revenueOpportunity({ share: "10-20", revenue: "" }), null);
    assert.equal(revenueOpportunity({ share: "10-20" }), null);
    assert.equal(revenueOpportunity({ share: "unknown" }), null);
  });

  it("repeats their Q3 answer under the headline, word for word", () => {
    assert.deepEqual(PERCEPTION_LEAD, {
      happy: "You said you're happy with performance.",
      room: "You said there's room to improve.",
      underperforming: "You said you're not getting the results you should.",
      stagnated: "You said it has stagnated or declined.",
      unknown: "You said you don't really know how it's performing.",
    });
    assert.deepEqual(Object.keys(PERCEPTION_LEAD), QUESTIONS.perception.options.map((option) => option.value));
  });

  it("never changes the numbers with how the founder feels", () => {
    for (const share of QUESTIONS.share.options) {
      const base = revenueOpportunity({ share: share.value, revenue: 200_000, perception: "happy" });
      for (const option of QUESTIONS.perception.options) {
        assert.deepEqual(revenueOpportunity({ share: share.value, revenue: 200_000, perception: option.value }), base, `${share.value}/${option.value}`);
      }
    }
  });
});

describe("klaviyo assessment what's missing", () => {
  const area = (answers, id) => missingObservations(answers).observations.find((item) => item.id === id);

  it("names the flows they didn't tick", () => {
    assert.deepEqual(missingFlows(example), ["Post-purchase", "Win-back"]);
    assert.equal(area(example, "flows").detail, "Not live yet: Post-purchase, Win-back.");
    assert.deepEqual(missingFlows({ flows: ["none"] }), ["Welcome", "Abandoned cart", "Abandoned checkout", "Site abandonment", "Browse abandonment", "Post-purchase", "Win-back"]);
    assert.deepEqual(missingFlows({ flows: ALL_FLOWS }), []);
  });

  it("shows their popup answer beside the standard rate", () => {
    for (const option of QUESTIONS.popup.options) {
      const popup = area({ ...example, popup: option.value }, "popup");
      assert.equal(popup.detail, "Standard popups usually get 3% to 8%.", option.value);
      assert.ok(popup.said, option.value);
    }
  });

  it("repeats how often they send campaigns", () => {
    assert.equal(area(example, "campaigns").said, "You send 2 or 3 campaigns a month.");
  });

  it("says 'We'll check this on the call.' for each 'not sure', and never blocks them", () => {
    const notSure = { ...example, flows: ["unknown"], popup: "unknown", campaigns: "unknown" };
    for (const id of ["flows", "popup", "campaigns"]) {
      assert.equal(area(notSure, id).said, "We'll check this on the call.", id);
      assert.equal(area(notSure, id).status, "investigate", id);
    }
    assert.equal(canEnter("owner", { answers: notSure }), true);
    assert.ok(buildReport(notSure));
  });

  it("switches the headline when everything is working", () => {
    const result = missingObservations({ flows: ALL_FLOWS, popup: "over-8", campaigns: "1-2-week" });
    assert.equal(result.mature, true);
    assert.match(result.title, /foundations look strong/);
    assert.equal(missingObservations(example).mature, false);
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

  it("shows no proof on the execution screen, and picks Angel Ruche at $100k+ and Linear Bar below for the report", () => {
    assert.equal(executionScreen({ ...example }).proof, undefined);
    assert.equal(executionScreen({ ...example, revenue: 95_000 }).proof, undefined);
    assert.equal(proofFor({ ...example, revenue: 100_000 }), PROOF.angelRuche);
    assert.equal(proofFor({ ...example, revenue: 95_000 }), PROOF.linear);
    assert.equal(proofFor({ ...example, revenue: 1_000 }), PROOF.linear);
  });
});

describe("klaviyo assessment report", () => {
  it("builds the example report", () => {
    const report = buildReport(example);
    assert.equal(report.headline, "Build a stronger retention revenue channel without increasing your team's workload.");
    assert.ok(report.told.includes("Not live yet: Post-purchase, Win-back."));
    assert.ok(report.told.includes("You send 2 or 3 campaigns a month."));
    assert.ok(report.told.map(withoutStop).includes("Our team doesn't have enough time"));
    assert.deepEqual(report.priorities.map((item) => item.key), ["revenueChannel", "missingFlows", "popupLift"]);
    assert.equal(report.opportunity.kind, "gap");
    assert.equal(report.cta, "Walk me through my ~$40K");
  });

  it("always tells them their Q8 obstacle, even when all three process answers are gaps", () => {
    const answers = { ...example, flows: ["none"], popup: "none", campaigns: "none", owner: "agency", bottleneck: "partner" };
    const report = buildReport(answers);
    assert.equal(missingObservations(answers).observations.filter((item) => item.status === "gap").length, 3);
    assert.ok(report.told.map(withoutStop).includes("Our agency isn't delivering"), report.told.join(" | "));
    assert.equal(report.told.length, 5);
  });

  it("lists strengths separately and never invents gaps", () => {
    const report = buildReport({ ...example, flows: ALL_FLOWS, popup: "over-8", campaigns: "1-2-week", bottleneck: "nothing" });
    assert.equal(report.told.length, 1);
    assert.equal(report.working.length, 4);
    assert.ok(report.priorities.length >= 2);
  });

  it("never counts a 3% to 8% popup as working", () => {
    const popup = missingObservations({ ...example, popup: "3-8" }).observations.find((item) => item.id === "popup");
    assert.equal(popup.status, "average");
    assert.equal(MISSING_COPY.statusLabels.average, "Room to grow");
    assert.equal(missingObservations({ flows: ALL_FLOWS, popup: "3-8", campaigns: "1-2-week" }).mature, false);
    const report = buildReport({ ...example, flows: ALL_FLOWS, popup: "3-8", campaigns: "1-2-week", bottleneck: "nothing" });
    assert.ok(report.told.includes("3% to 8% of people who see your popup sign up."));
    assert.ok(!report.working.includes("3% to 8% of people who see your popup sign up."));
  });

  it("orders priorities: goal, missing flows, popup, campaigns, then the obstacle", () => {
    const keys = (answers) => reportPriorities(answers).map((item) => item.key);
    const everything = { ...example, owner: "agency", bottleneck: "partner", outcome: "repeat", flows: ["welcome"], popup: "under-3", campaigns: "none" };
    assert.deepEqual(keys(everything), ["repeat", "missingFlows", "popupLift"]);
    assert.deepEqual(keys({ ...everything, flows: ALL_FLOWS }), ["repeat", "popupLift", "campaignStart"]);
    assert.deepEqual(keys({ ...everything, flows: ALL_FLOWS, popup: "3-8" }), ["repeat", "campaignStart", "review"]);
    assert.deepEqual(keys({ ...everything, flows: ALL_FLOWS, popup: "none", campaigns: "1-2-week" }), ["repeat", "popupAdd", "review"]);
    assert.deepEqual(keys({ ...everything, flows: ALL_FLOWS, popup: "3-8", campaigns: "monthly-or-less", bottleneck: "prioritize" }), ["repeat", "campaignCalendar", "roadmap"]);
    assert.deepEqual(keys({ ...everything, flows: ALL_FLOWS, popup: "over-8", campaigns: "3-plus-week" }).slice(0, 2), ["repeat", "review"]);
  });

  it("puts the stated 90-day goal first", () => {
    for (const option of QUESTIONS.outcome.options) {
      const goal = reportPriorities({ outcome: option.value })[0];
      assert.equal(reportPriorities({ ...example, outcome: option.value })[0].key, goal.key, option.value);
    }
  });

  it("shows the first fix, then the others", () => {
    const report = buildReport(example);
    assert.ok(report.priorities.length <= 3);
    assert.equal(report.firstFix, report.priorities[0]);
    assert.deepEqual(report.otherFixes, report.priorities.slice(1));
  });

  it("says what they'll leave the call with", () => {
    assert.deepEqual(LEAVE_WITH.map((item) => item.label), [
      "Your real gap, from your live account",
      "The first two fixes, in order",
      "What we'd build first",
    ]);
    assert.equal(buildReport(example).leaveWith, LEAVE_WITH);
  });

  it("builds a complete report for any journey", () => {
    const next = random(7);
    const choose = (list) => list[Math.floor(next() * list.length)];
    const pickFlows = () => {
      const roll = next();
      if (roll < 0.1) return ["none"];
      if (roll < 0.2) return ["unknown"];
      const live = ALL_FLOWS.filter(() => next() < 0.5);
      return live.length ? live : [choose(ALL_FLOWS)];
    };
    const pick = (id, answers) => {
      if (id === "revenue") return choose(REVENUE_STEPS);
      if (id === "flows") return pickFlows();
      return choose(questionOptions(id, answers).map((option) => option.value));
    };

    const journeys = [];
    // Every answer of every question, with the rest from the example...
    for (const id of QUESTION_IDS) {
      for (const option of questionOptions(id, example)) {
        journeys.push({ ...example, [id]: id === "flows" ? [option.value] : option.value });
      }
    }
    // ...and a seeded sample of mixed journeys.
    for (let i = 0; i < 3000; i += 1) {
      const answers = {};
      for (const id of QUESTION_IDS) answers[id] = pick(id, answers);
      journeys.push(answers);
    }

    // Goal, missing flows, popup, campaigns, obstacle, then any filler.
    const rank = (key, goalKey) => {
      if (key === goalKey) return 0;
      if (["missingFlows", "coreFlows", "inventory"].includes(key)) return 1;
      if (["popupLift", "popupAdd"].includes(key)) return 2;
      if (["campaignCalendar", "campaignStart"].includes(key)) return 3;
      if (["review", "roadmap", "handover"].includes(key)) return 4;
      return 5;
    };

    for (const answers of journeys) {
      const report = buildReport(answers);
      const label = JSON.stringify(answers);
      assert.ok(report, label);
      assert.match(report.headline, /[.]$/, label);
      assert.ok(report.told.length >= 1, label);
      if (answers.bottleneck !== "nothing") {
        const obstacle = optionLabel("bottleneck", answers.bottleneck, answers);
        assert.ok(report.told.map(withoutStop).includes(obstacle), label);
      }
      assert.ok(report.priorities.length >= 2 && report.priorities.length <= 3, label);
      assert.equal(new Set(report.priorities.map((item) => item.key)).size, report.priorities.length, label);
      const goalKey = reportPriorities({ outcome: answers.outcome })[0].key;
      assert.equal(report.priorities[0].key, goalKey, label);
      const ranks = report.priorities.map((item) => rank(item.key, goalKey));
      assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), label);
      assert.equal(report.firstFix, report.priorities[0], label);
      assert.deepEqual(report.otherFixes, report.priorities.slice(1), label);
      assert.equal(report.leaveWith.length, 3, label);
      assert.ok(typeof report.cta === "string" && report.cta, label);
      assert.ok(["book", "soft"].includes(report.route), label);
      assert.ok(report.proof, label);
      assert.ok(sessionAgenda(report).length >= 3, label);
    }
  });
});

describe("klaviyo assessment booking", () => {
  it("words the booking button for each kind of opportunity", () => {
    assert.equal(bookingCta(revenueOpportunity({ share: "10-20", revenue: 200_000 })), "Walk me through my ~$40K");
    assert.equal(bookingCta(revenueOpportunity({ share: "30-35", revenue: 200_000 })), "Walk me through my gap");
    assert.equal(bookingCta(revenueOpportunity({ share: "unknown", revenue: 200_000 })), "Find my real number");
    assert.equal(bookingCta(revenueOpportunity({ share: "35-plus", revenue: 200_000 })), "Show me what to work on next");
    assert.equal(buildReport({ ...example, share: "unknown" }).cta, "Find my real number");
  });

  it("lets everyone book, at any revenue", () => {
    assert.equal(BOOKING_REVENUE_CUTOFF, 100_000);
    for (const revenue of [1_000, 5_000, 95_000, 100_000, 2_000_000]) {
      for (const urgency of QUESTIONS.urgency.options) {
        const answers = { ...example, revenue, urgency: urgency.value };
        assert.equal(canEnter("report", { answers }), true, `${revenue}/${urgency.value}`);
        assert.ok(buildReport(answers).cta, `${revenue}/${urgency.value}`);
      }
    }
  });

  it("only labels the booking with a route, from the revenue cutoff", () => {
    assert.equal(bookingRoute(example), "book");
    assert.equal(bookingRoute({ ...example, revenue: BOOKING_REVENUE_CUTOFF }), "book");
    assert.equal(bookingRoute({ ...example, revenue: 95_000 }), "soft");
    assert.equal(bookingRoute({ ...example, urgency: "just-looking" }), "soft");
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

describe("klaviyo assessment email screen", () => {
  it("uses the brief's copy", () => {
    assert.deepEqual(EMAIL_COPY, {
      title: "Your report is ready.",
      body: "Where can we reach you about your results?",
      label: "Work email",
      submit: "Show my report",
      skip: "Skip for now",
      note: "We may follow up about your results.",
    });
  });

  it("doesn't promise an emailed copy of the report", () => {
    const text = Object.values(EMAIL_COPY).join(" ");
    assert.doesNotMatch(text, /send you|copy|email you/i);
  });
});

describe("klaviyo assessment navigation", () => {
  it("only enters a screen once every earlier question is answered", () => {
    assert.equal(canEnter("share", { answers: {} }), true);
    assert.equal(canEnter("revenue", { answers: {} }), false);
    assert.equal(canEnter("opportunity", { answers: { share: "10-20", revenue: 75_000 } }), false);
    assert.equal(canEnter("opportunity", { answers: { share: "10-20", revenue: 75_000, perception: "room" } }), true);
    const firstThree = { share: "10-20", revenue: 75_000, perception: "room" };
    assert.equal(canEnter("popup", { answers: firstThree }), false);
    assert.equal(canEnter("popup", { answers: { ...firstThree, flows: [] } }), false);
    assert.equal(canEnter("popup", { answers: { ...firstThree, flows: ["welcome"] } }), true);
    assert.equal(canEnter("missing", { answers: { ...firstThree, flows: ["welcome"], popup: "3-8" } }), false);
    const { urgency, ...withoutUrgency } = example;
    assert.equal(canEnter("email", { answers: withoutUrgency }), false);
    assert.equal(canEnter("report", { answers: withoutUrgency }), false);
    assert.equal(canEnter("report", { answers: example }), true);
  });

  it("shows the email screen only without a known lead", () => {
    assert.equal(canEnter("email", { answers: example }), true);
    assert.equal(canEnter("email", { answers: example, knownLead: true }), false);
    assert.equal(canEnter("report", { answers: example, knownLead: true }), true);
  });

  it("skips the email screen going forward and back for a known lead", () => {
    assert.equal(nextScreen("urgency", {}), "email");
    assert.equal(nextScreen("email", {}), "report");
    assert.equal(previousScreen("report", {}), "email");
    assert.equal(nextScreen("urgency", { knownLead: true }), "report");
    assert.equal(previousScreen("report", { knownLead: true }), "urgency");
  });

  it("steps through the value screens between the questions", () => {
    assert.equal(nextScreen("perception", {}), "opportunity");
    assert.equal(nextScreen("opportunity", {}), "flows");
    assert.equal(nextScreen("campaigns", {}), "missing");
    assert.equal(nextScreen("bottleneck", {}), "execution");
    assert.equal(previousScreen("share", {}), null);
  });

  it("reaches the confirmation only after booking", () => {
    assert.equal(canEnter("booked", { answers: example }), false);
    assert.equal(canEnter("booked", { answers: example, booked: true }), true);
    assert.equal(nextScreen("book", {}), null);
  });

  it("resumes at the furthest screen that can be entered", () => {
    assert.equal(furthestScreen({ answers: { share: "10-20", revenue: 50_000 } }), "perception");
    assert.equal(furthestScreen({ answers: { share: "unknown", revenue: 50_000 } }), "perception");
    assert.equal(furthestScreen({ answers: { share: "nonsense", revenue: "prefer-not" } }), "share");
    assert.equal(furthestScreen({ answers: example }), "report");
    assert.equal(furthestScreen({ answers: example, knownLead: true }), "report");
    assert.equal(furthestScreen({ answers: example, booked: true }), "booked");
  });

  it("fills the progress bar over 14 steps, ending at the report", () => {
    assert.equal(ASSESSMENT_SCREEN_COUNT, 14);
    assert.equal(stepNumber("share"), 1);
    assert.equal(stepNumber("urgency"), 13);
    assert.equal(stepNumber("report"), 14);
    assert.equal(stepNumber("email"), 0);
    assert.equal(stepNumber("book"), 0);
    assert.equal(progressFor("book"), 1);
    assert.equal(progressFor("share"), 1 / 14);
    assert.equal(progressFor("report"), 1);
    assert.equal(progressFor("booked"), 1);
    assert.ok(progressFor("email") > progressFor("urgency") && progressFor("email") < 1);
  });
});
