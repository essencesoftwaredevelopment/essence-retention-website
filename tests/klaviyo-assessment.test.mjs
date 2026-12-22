import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ICONS } from "../assets/js/klaviyo-assessment/icons.mjs";
import * as content from "../assets/js/klaviyo-assessment/content.mjs";
import {
  ASSESSMENT_SCREEN_COUNT,
  BENCHMARK_SHARE,
  BOOKING_REVENUE_CUTOFF,
  CAMPAIGN_CALENDAR,
  DIVISION_OF_WORK,
  EMAIL_COPY,
  OPPORTUNITY_HEADLINES,
  PROOF,
  QUESTIONS,
  QUESTION_IDS,
  REVENUE_STEPS,
  SCREEN_IDS,
  SESSION_COPY,
  SESSION_DELIVERABLES,
  SPECIALIST_INTENTS,
  allIcons,
  answerSummary,
  bookingCta,
  bookingRoute,
  buildReport,
  calculationDetails,
  areaPages,
  assessmentScreenCount,
  calendarVisual,
  canEnter,
  executionScreen,
  formatRange,
  furthestScreen,
  googleCalendarUrl,
  isAnswerAllowed,
  isValidAnswer,
  leadTier,
  missingFlows,
  orderedMissingFlows,
  popupVisual,
  popupBand,
  formatPopupRate,
  POPUP_STEPS,
  isSlider,
  MISSING_COPY,
  journeyVisual,
  missingAreaPage,
  missingObservations,
  popupDotsVisual,
  nextScreen,
  normalizeAnswer,
  optionLabel,
  previousScreen,
  progressFor,
  proofFor,
  questionOptions,
  reportPriorities,
  revenueOpportunity,
  scenarioNote,
  scenarioRangeLine,
  sessionAgenda,
  sessionPitch,
  stepNumber,
  toggleMultiple,
  unknownShareLine,
  opportunityFigure,
  opportunityHeadline,
} from "../assets/js/klaviyo-assessment/content.mjs";
import { parseSessionStart, sessionCalendarResponse, sessionIcs } from "../lib/session-calendar.mjs";

// Popup answers to cover: rates in each band, and the two answers under the slider.
const POPUP_ANSWERS = [0.5, 2, 5, 10, "none", "unknown"];

// A full journey: $200k a month at 10–20%, not getting the results it should,
// five of the seven flows live, a weak popup, 2 or 3 campaigns a month, an
// in-house team short on time, after more retention revenue, as soon as
// possible, wanting a specialist team to own Klaviyo.
const example = {
  share: "10-20",
  revenue: 200_000,
  perception: "underperforming",
  flows: ["welcome", "abandoned-cart", "abandoned-checkout", "site-abandonment", "browse-abandonment"],
  popup: 2,
  campaigns: "2-3-month",
  owner: "in-house",
  bottleneck: "time",
  outcome: "retention-revenue",
  urgency: "asap",
  intent: "own",
};

// The dev note's worked journey: only welcome and abandoned cart live.
const devNoteExample = { ...example, flows: ["welcome", "abandoned-cart"] };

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
  it("asks eleven questions in a 3 / 3 / 2 / 3 order", () => {
    assert.deepEqual(QUESTION_IDS, ["share", "revenue", "perception", "flows", "popup", "campaigns", "owner", "bottleneck", "outcome", "urgency", "intent"]);
    assert.deepEqual(SCREEN_IDS, [
      "share", "revenue", "perception", "opportunity",
      "flows", "missing-flows", "popup", "missing-popup", "campaigns", "missing-campaigns", "missing",
      "owner", "bottleneck", "execution",
      "outcome", "urgency", "intent",
      "email", "report", "book", "booked",
    ]);
  });

  it("asks how they'd address opportunities, apart from urgency", () => {
    assert.equal(QUESTIONS.intent.title, "If we find meaningful opportunities in your Klaviyo setup, how would you ideally address them?");
    assert.deepEqual(labels("intent"), [
      "Have a specialist team manage Klaviyo",
      "Bring in specialists to support our team",
      "Improve it internally",
      "I'm exploring my options",
    ]);
    assert.deepEqual(SPECIALIST_INTENTS, ["own", "support"]);
    // Urgency no longer mixes in doing it themselves.
    for (const label of labels("urgency")) assert.doesNotMatch(label, /ourselves|internal/i);
  });

  it("books on one screen after the report, with times and details together", () => {
    assert.ok(!SCREEN_IDS.includes("details"));
    assert.ok(!SCREEN_IDS.includes("schedule"));
    assert.equal(nextScreen("report", {}), "book");
    assert.equal(previousScreen("book", {}), "report");
    const { intent, ...withoutIntent } = example;
    assert.equal(canEnter("book", { answers: withoutIntent }), false);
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
    assert.equal(QUESTIONS.popup.title, "What is your average popup sign up rate?");
    // A slider from under 1% to 10% or more, with two answers under it.
    assert.equal(isSlider("popup"), true);
    assert.deepEqual(POPUP_STEPS, [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.deepEqual(POPUP_STEPS.map(formatPopupRate), ["<1%", "1%", "2%", "3%", "4%", "5%", "6%", "7%", "8%", "9%", "10%+"]);
    assert.deepEqual(labels("popup"), ["We don't have a popup", "I'm not sure"]);
    assert.equal(normalizeAnswer("popup", 5), 5);
    assert.equal(normalizeAnswer("popup", 0.3), 0.5);
    assert.equal(normalizeAnswer("popup", 40), 10);
    assert.equal(normalizeAnswer("popup", "none"), "none");
    assert.equal(normalizeAnswer("popup", "3-10"), "");
    assert.equal(isValidAnswer("popup", 0.5), true);
    assert.deepEqual([0.5, 2, 3, 9, 10, "none", "unknown"].map(popupBand), ["under-3", "under-3", "3-10", "3-10", "10-plus", "none", "unknown"]);
    assert.deepEqual([0.5, 5, 10].map((rate) => optionLabel("popup", rate)), ["Under 1%", "About 5%", "10% or more"]);
    assert.equal(QUESTIONS.campaigns.title, "How often do you send email campaigns?");
    assert.deepEqual(labels("campaigns"), [
      "3+ per week",
      "1-2 per week",
      "2-3 per month",
      "Once per month or less",
      "We don't send campaigns",
      "I'm not sure",
    ]);
    assert.equal(QUESTIONS.urgency.title, "How soon do you want this fixed?");
    assert.deepEqual(labels("urgency"), ["As soon as possible", "In the next 30 days", "This quarter", "No set timeline yet"]);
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
    assert.equal(summary.length, 11);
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
    assert.equal(unknownShareLine(result), "Klaviyo-attributed revenue a month at our 35% client average. We can check your current share together on the call.");
    assert.doesNotMatch(unknownShareLine(result), /gap|more|missing/i);
  });

  it("shows the band's range and the midpoint basis under the figure", () => {
    assert.equal(scenarioRangeLine(revenueOpportunity(example)), "$30K to $50K a month across your 10% to 20% band, 15% used as the midpoint.");
    assert.equal(scenarioRangeLine(revenueOpportunity({ share: "30-35", revenue: 200_000 })), "Up to $10K a month across your 30% to 35% band, 32.5% used as the midpoint.");
    assert.equal(scenarioRangeLine(revenueOpportunity({ share: "under-10", revenue: 200_000 })), "$50K to $70K a month across your under 10% band, 5% used as the midpoint.");
    assert.equal(scenarioRangeLine(revenueOpportunity({ share: "35-plus", revenue: 200_000 })), "");
  });

  it("labels the scenario as an attributed-revenue illustration, and names the $2M base", () => {
    const note = scenarioNote(revenueOpportunity(example));
    assert.match(note, /midpoint of your Klaviyo share range/);
    assert.match(note, /not a forecast of incremental sales/);
    assert.doesNotMatch(note, /top of the slider/);
    assert.match(scenarioNote(revenueOpportunity({ ...example, revenue: REVENUE_STEPS.at(-1) })), /Calculated on \$2,000,000 a month, the top of the slider/);
    assert.equal(revenueOpportunity({ ...example, revenue: REVENUE_STEPS.at(-1) }).example.revenueIsExample, true);
    assert.match(scenarioNote(revenueOpportunity({ share: "unknown", revenue: 200_000 })), /not a forecast/i);
    assert.equal(scenarioNote(revenueOpportunity({ share: "35-plus", revenue: 200_000 })), "");
  });

  it("needs the revenue amount", () => {
    assert.equal(revenueOpportunity({ share: "10-20", revenue: "prefer-not" }), null);
    assert.equal(revenueOpportunity({ share: "10-20", revenue: "" }), null);
    assert.equal(revenueOpportunity({ share: "10-20" }), null);
    assert.equal(revenueOpportunity({ share: "unknown" }), null);
  });

  it("answers their Q3 answer in the headline, rather than repeating it", () => {
    const answers = QUESTIONS.perception.options.map((option) => option.value);
    for (const [kind, headlines] of Object.entries(OPPORTUNITY_HEADLINES)) {
      assert.deepEqual(Object.keys(headlines), answers, kind);
      for (const text of Object.values(headlines)) assert.doesNotMatch(text, /^You said/, `${kind}: ${text}`);
    }
    assert.equal(opportunityHeadline(revenueOpportunity(example), "underperforming"), "You're right to expect more. Here's how much more.");
    assert.equal(opportunityHeadline(revenueOpportunity({ ...example, share: "unknown" }), "room"), "Here's what that room could be worth.");
    assert.match(opportunityHeadline(revenueOpportunity({ ...example, share: "35-plus" }), "happy"), /above our 35% client average/);
    // No Q3 answer falls back to the "don't know" line.
    assert.equal(opportunityHeadline(revenueOpportunity(example), ""), OPPORTUNITY_HEADLINES.gap.unknown);
    assert.equal(opportunityHeadline(null, "happy"), "");
  });

  it("shows one figure on screen 4: the monthly gap, or 35% of revenue when the share is unknown", () => {
    assert.equal(opportunityFigure(revenueOpportunity(example)), "+$40,000");
    assert.equal(opportunityFigure(revenueOpportunity({ share: "30-35", revenue: 200_000 })), "+$5,000");
    assert.equal(opportunityFigure(revenueOpportunity({ share: "unknown", revenue: 200_000 })), "$70,000");
    assert.equal(opportunityFigure(revenueOpportunity({ share: "35-plus", revenue: 200_000 })), "");
  });

  it("keeps the range, midpoint, assumptions and attribution behind the disclosure", () => {
    const details = calculationDetails(revenueOpportunity(example));
    assert.deepEqual(details.map((item) => item.label), ["Range", "Midpoint", "Assumptions", "Attribution"]);
    assert.equal(details[0].text, "$30,000 to $50,000 a month across your 10% to 20% band.");
    assert.equal(details[1].text, "We used 15%, the middle of your band: about $30,000 a month now, against $70,000 at our 35% client average.");
    assert.equal(details[2].text, "Your total store revenue stays at $200,000 a month.");
    assert.match(details[3].text, /not guaranteed incremental sales/);
    assert.equal(calculationDetails(revenueOpportunity({ share: "30-35", revenue: 200_000 }))[0].text, "Up to $10,000 a month across your 30% to 35% band.");
    assert.match(calculationDetails(revenueOpportunity({ ...example, revenue: REVENUE_STEPS.at(-1) }))[2].text, /top of the slider/);
    const unknown = calculationDetails(revenueOpportunity({ share: "unknown", revenue: 200_000 }));
    assert.deepEqual(unknown.map((item) => item.label), ["The calculation", "Your current share", "Assumptions", "Attribution"]);
    assert.equal(unknown[0].text, "35% of $200,000 a month, our client average share of store revenue.");
    assert.deepEqual(calculationDetails(revenueOpportunity({ share: "35-plus", revenue: 200_000 })), []);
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
  const text = (item) => [item.headline, item.said, item.why, item.next].join(" ");

  it("names the flows they didn't tick", () => {
    assert.deepEqual(missingFlows(example), ["Post-purchase", "Win-back"]);
    assert.equal(area(example, "flows").told, "Not live yet: Post-purchase, Win-back.");
    assert.deepEqual(missingFlows({ flows: ["none"] }), ["Welcome", "Abandoned cart", "Abandoned checkout", "Site abandonment", "Browse abandonment", "Post-purchase", "Win-back"]);
    assert.deepEqual(missingFlows({ flows: ALL_FLOWS }), []);
  });

  it("gives every card an observation, why it matters and a next step", () => {
    for (const flows of [["none"], ["unknown"], ALL_FLOWS, ["welcome"], devNoteExample.flows]) {
      for (const popup of POPUP_ANSWERS) {
        for (const campaigns of QUESTIONS.campaigns.options) {
          const answers = { ...example, flows, popup, campaigns: campaigns.value };
          for (const item of missingObservations(answers).observations) {
            const label = `${item.id}: ${JSON.stringify(answers)}`;
            for (const field of ["headline", "said", "why", "told"]) assert.ok(item[field], `${field} ${label}`);
            // No next step for an under-3% popup, or campaigns 2 or 3 a month
            // or fewer; every other card has one.
            const noNext = (item.id === "popup" && popupBand(popup) === "under-3")
              || (item.id === "campaigns" && ["2-3-month", "monthly-or-less"].includes(campaigns.value));
            if (noNext) assert.equal(item.next, "", `next ${label}`);
            else assert.ok(item.next, `next ${label}`);
          }
        }
      }
    }
  });

  it("shows the most relevant missing flows first, with why each matters, and checks overlaps", () => {
    assert.deepEqual(orderedMissingFlows(devNoteExample), ["abandoned-checkout", "browse-abandonment", "post-purchase", "win-back", "site-abandonment"]);
    const flows = area(devNoteExample, "flows");
    assert.equal(flows.headline, "Five core journeys aren’t live yet.");
    assert.deepEqual(flows.visual.items.map((item) => item.label), ["Abandoned checkout", "Browse abandonment"]);
    for (const item of flows.visual.items) assert.ok(item.why && item.icon, item.label);
    assert.match(flows.next, /abandoned cart flow may already cover some of this/);
    assert.match(flows.why, /Also not live: Post-purchase, Win-back and Site abandonment/);
    // A goal moves its own journeys forward, in the report.
    assert.deepEqual(orderedMissingFlows({ ...devNoteExample, outcome: "repeat" }).slice(0, 2), ["post-purchase", "win-back"]);
  });

  it("illustrates the popup comparison per 1,000 impressions, without a dollar claim or benchmark", () => {
    const popup = area(example, "popup");
    assert.equal(popup.headline, "You're losing out on a lot of your traffic.");
    assert.deepEqual(popup.visual, popupVisual());
    const visual = popupVisual();
    assert.equal(visual.title, "For every 1,000 popup impressions");
    assert.deepEqual(visual.rows.map((row) => row.value), ["30 subscribers", "100 subscribers"]);
    assert.match(visual.note, /3\.3x as many subscribers/);
    assert.doesNotMatch(visual.note, /illustration/i);
    for (const popup of POPUP_ANSWERS) {
      const item = area({ ...example, popup }, "popup");
      assert.doesNotMatch(text(item), /\$|usually get|industry|benchmark|average/i, popup);
      if (popupBand(popup) !== "under-3") assert.equal(item.visual, null, popup);
    }
  });

  it("adapts the popup card to each answer", () => {
    const headlines = [2, 5, 10, "none", "unknown"].map((popup) => area({ ...example, popup }, "popup").headline);
    assert.equal(new Set(headlines).size, headlines.length);
    assert.match(area({ ...example, popup: 10 }, "popup").next, /subscriber quality, welcome flow conversion and list engagement/);
    assert.match(area({ ...example, popup: "none" }, "popup").next, /another sign-up method/);
    // The card repeats the rate they gave.
    assert.equal(area({ ...example, popup: 0.5 }, "popup").said, "Under 1% of people who see your popup sign up.");
    assert.equal(area({ ...example, popup: 2 }, "popup").said, "About 2% of people who see your popup sign up.");
    assert.equal(area({ ...example, popup: 10 }, "popup").said, "10% or more of people who see your popup sign up.");
    assert.equal(area({ ...example, popup: 5 }, "popup").status, "average");
  });

  it("never treats cadence alone as good performance", () => {
    const often = area({ ...example, campaigns: "3-plus-week" }, "campaigns");
    assert.match(often.why, /Cadence alone does not show performance/);
    assert.match(often.next, /segmentation, content variety, frequency by audience, deliverability and revenue per recipient/);
    // 1 or 2 a week is regular but under the 3 or 4 a week we aim for.
    const weekly = area({ ...example, campaigns: "1-2-week" }, "campaigns");
    assert.equal(weekly.status, "average");
    assert.equal(weekly.headline, "Your list could hear from you more often.");
    assert.match(weekly.why, /3 or 4 a week/);
    assert.equal(MISSING_COPY.statusLabels.strength, "In place");
    const few = area(example, "campaigns");
    assert.equal(few.headline, "Your list is underutilized.");
    assert.equal(few.said, "You send 2 or 3 campaigns a month.");
  });

  it("asks them to check each 'not sure' rather than guessing, and never blocks them", () => {
    const notSure = { ...example, flows: ["unknown"], popup: "unknown", campaigns: "unknown" };
    for (const id of ["flows", "popup", "campaigns"]) {
      assert.equal(area(notSure, id).status, "investigate", id);
      assert.match(area(notSure, id).headline, /worth/, id);
      assert.match(area(notSure, id).next, /In Klaviyo, open/, id);
    }
    assert.equal(canEnter("owner", { answers: notSure }), true);
    assert.ok(buildReport(notSure));
  });

  it("gives two founders with different answers different content", () => {
    const a = missingObservations(devNoteExample).observations.map(text);
    const b = missingObservations({ ...example, flows: ALL_FLOWS, popup: 5, campaigns: "3-plus-week" }).observations.map(text);
    a.forEach((item, index) => assert.notEqual(item, b[index]));
  });

  it("switches the headline when everything is in place", () => {
    const result = missingObservations({ flows: ALL_FLOWS, popup: 10, campaigns: "3-plus-week" });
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
        // Only the "We handle" and "You" cards, whatever the answers.
        assert.deepEqual(screen?.visuals, [DIVISION_OF_WORK], `${owner.value}/${bottleneck.value}`);
      }
    }
  });

  it("shows who does what, the same for every owner", () => {
    const [essence, you] = DIVISION_OF_WORK.groups;
    assert.deepEqual(essence.items.map((item) => item.label), ["Account Audit", "Segmentation", "Campaign Planning", "Flow Structure", "Copywriting", "Design", "Scheduling", "A/B Tests", "Reporting"]);
    assert.deepEqual(you.items.map((item) => item.label), ["Monthly Call", "Approval", "View Reporting"]);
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
  const keys = (answers) => reportPriorities(answers).map((item) => item.key);
  const GOAL_TITLES = ["Grow retention revenue", "Grow repeat purchases", "Protect margin", "Get more from your list"];

  it("builds the example report", () => {
    const report = buildReport(example);
    assert.equal(report.headline, "Build a stronger retention revenue channel without increasing your team's workload.");
    assert.ok(report.told.includes("Not live yet: Post-purchase, Win-back."));
    assert.ok(report.told.includes("You send 2 or 3 campaigns a month."));
    assert.ok(report.told.map(withoutStop).includes("Our team doesn't have enough time"));
    assert.equal(report.opportunity.kind, "gap");
    assert.equal(report.cta, "Review my $40K Klaviyo opportunity");
  });

  it("makes the dev note's journey start with abandonment flows, then popup, then the calendar", () => {
    const priorities = reportPriorities(devNoteExample);
    assert.deepEqual(priorities.map((item) => item.title), [
      "Review and build high-intent abandonment journeys",
      "Improve subscriber acquisition",
      "Establish a sustainable campaign calendar",
    ]);
    assert.match(priorities[0].detail, /abandoned checkout, browse abandonment and site abandonment aren't live/);
    assert.match(priorities[0].detail, /abandoned cart flow may already cover some of this: check the overlap first, then prioritize/);
    assert.match(priorities[1].detail, /rate is about 2%, so examine the offer, targeting, timing and design/);
    assert.match(priorities[2].detail, /told us capacity is limited\. Agree what ESSENCE would take ownership of/);
    // The report's compact list: one icon per priority, by journey theme.
    assert.deepEqual(priorities.map((item) => item.icon), ["shopping-cart", "user-plus", "calendar-range"]);
  });

  it("gives every priority an icon the report can draw", () => {
    const answerSets = [
      devNoteExample,
      { ...devNoteExample, flows: ["none"], popup: "none", campaigns: "none", bottleneck: "partner" },
      { ...devNoteExample, flows: ["unknown"], popup: "unknown", campaigns: "unknown", bottleneck: "prioritize" },
      { ...devNoteExample, popup: 10, campaigns: "3-plus-week", bottleneck: "expertise", outcome: "reliable-team" },
    ];
    for (const answers of answerSets) {
      for (const item of reportPriorities(answers)) assert.ok(ICONS[item.icon], `${item.key}: ${item.icon}`);
    }
  });

  it("never makes the stated goal itself the first recommendation", () => {
    for (const option of QUESTIONS.outcome.options) {
      const [first] = reportPriorities({ ...devNoteExample, outcome: option.value });
      assert.ok(!GOAL_TITLES.includes(first.title), option.value);
      assert.notEqual(first.title, option.label, option.value);
    }
  });

  it("gives brands with the same goal but different gaps different first recommendations", () => {
    const allLiveNoPopup = { ...example, flows: ALL_FLOWS, popup: "none", campaigns: "3-plus-week" };
    assert.notEqual(reportPriorities(devNoteExample)[0].key, reportPriorities(allLiveNoPopup)[0].key);
    assert.equal(reportPriorities(allLiveNoPopup)[0].key, "popupAdd");
  });

  it("lets the goal change the order", () => {
    assert.equal(reportPriorities({ ...devNoteExample, outcome: "repeat" })[0].title, "Build post-purchase and win-back journeys");
    assert.equal(keys({ ...example, outcome: "reliable-team" })[0], "handover");
    // Consistent, on-brand emails puts the campaign calendar first.
    assert.equal(keys({ ...devNoteExample, outcome: "brand-emails" })[0], "campaignCalendar");
  });

  it("recommends reviewing and improving for mature accounts, never rebuilding", () => {
    const mature = { ...example, flows: ALL_FLOWS, popup: 10, campaigns: "3-plus-week", bottleneck: "nothing" };
    assert.deepEqual(keys(mature), ["tune", "campaignRefine", "welcomeConversion"]);
    for (const item of reportPriorities(mature)) assert.doesNotMatch(item.title, /Build|Start|Add/, item.key);
  });

  it("recommends checking the data for uncertain answers", () => {
    const notSure = { ...example, flows: ["unknown"], popup: "unknown", campaigns: "unknown", bottleneck: "nothing" };
    assert.deepEqual(keys(notSure).sort(), ["campaignCheck", "inventory", "popupCheck"]);
  });

  it("lists strengths separately and never invents gaps", () => {
    const report = buildReport({ ...example, flows: ALL_FLOWS, popup: 10, campaigns: "3-plus-week", bottleneck: "nothing" });
    assert.equal(report.told.length, 1);
    assert.equal(report.working.length, 4);
  });

  it("never counts a popup under 10% as in place", () => {
    const popup = missingObservations({ ...example, popup: 5 }).observations.find((item) => item.id === "popup");
    assert.equal(popup.status, "average");
    assert.equal(MISSING_COPY.statusLabels.average, "Room to grow");
    assert.equal(missingObservations({ flows: ALL_FLOWS, popup: 5, campaigns: "3-plus-week" }).mature, false);
    const report = buildReport({ ...example, flows: ALL_FLOWS, popup: 5, campaigns: "3-plus-week", bottleneck: "nothing" });
    assert.ok(report.told.includes("About 5% of people who see your popup sign up."));
    assert.ok(!report.working.includes("About 5% of people who see your popup sign up."));
    assert.match(reportPriorities({ ...example, flows: ALL_FLOWS, popup: 5, campaigns: "3-plus-week" }).find((item) => item.key === "popupTest").detail, /sign-up rate of about 5%\. Our target is 10%/);
  });

  it("shows the first priority, then the others", () => {
    const report = buildReport(example);
    assert.equal(report.priorities.length, 3);
    assert.equal(report.firstFix, report.priorities[0]);
    assert.deepEqual(report.otherFixes, report.priorities.slice(1));
  });

  it("puts what they'll leave the call with in the invitation", () => {
    assert.deepEqual(SESSION_DELIVERABLES.map((item) => item.label), [
      "Review the biggest revenue opportunities in your current setup",
      "Establish which two changes are worth prioritizing",
      "Outline what we'd focus on during the initial audit and structure buildout",
    ]);
    assert.equal(buildReport(example).deliverables, SESSION_DELIVERABLES);
    assert.equal(SESSION_COPY.title, "Let's turn your revenue opportunity into a Klaviyo growth plan.");
  });

  it("keeps the offer inside its limits", () => {
    const text = [SESSION_COPY.offer, ...SESSION_DELIVERABLES.map((item) => item.label)].join(" ");
    assert.match(SESSION_COPY.offer, /Complimentary and no obligation/);
    assert.match(SESSION_COPY.offer, /No account access needed/);
    assert.doesNotMatch(text, /free (audit|rebuild)|full audit|written roadmap|guarantee|from your live account/i);
  });

  it("pitches the call at their obstacle, or how they'd like to work", () => {
    assert.match(sessionPitch({ ...example, bottleneck: "time" }), /execution off your plate/);
    assert.match(sessionPitch({ ...example, owner: "agency", bottleneck: "partner" }), /independent view.*transition/);
    assert.match(sessionPitch({ ...example, bottleneck: "nothing", intent: "internal" }), /your team can implement/);
    for (const option of QUESTIONS.intent.options) assert.ok(sessionPitch({ bottleneck: "nothing", intent: option.value }), option.value);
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

    for (const answers of journeys) {
      const report = buildReport(answers);
      const label = JSON.stringify(answers);
      assert.ok(report, label);
      assert.match(report.headline, /[.]$/, label);
      assert.ok(report.told.length >= 1, label);
      const obstacle = answers.bottleneck !== "nothing" ? optionLabel("bottleneck", answers.bottleneck, answers) : "";
      if (obstacle) {
        assert.ok(report.told.map(withoutStop).includes(obstacle), label);
        // The obstacle stays actionable: in the agenda, whatever the priorities.
        assert.ok(sessionAgenda(report).some((item) => item.text === obstacle), label);
      }
      assert.equal(report.priorities.length, 3, label);
      assert.equal(new Set(report.priorities.map((item) => item.key)).size, 3, label);
      for (const item of report.priorities) {
        assert.ok(["flows", "popup", "campaigns", "bottleneck"].includes(item.basis), label);
        assert.ok(item.title && item.detail, label);
      }
      assert.ok(!GOAL_TITLES.includes(report.priorities[0].title), label);
      assert.equal(report.firstFix, report.priorities[0], label);
      assert.deepEqual(report.otherFixes, report.priorities.slice(1), label);
      assert.equal(report.deliverables.length, 3, label);
      assert.ok(typeof report.cta === "string" && report.cta, label);
      assert.ok(["book", "soft"].includes(report.route), label);
      assert.ok(["primary", "discretionary", "nurture"].includes(report.tier), label);
      assert.ok(report.pitch, label);
      assert.ok(report.proof, label);
      assert.ok(sessionAgenda(report).length >= 4, label);
    }
  });
});

describe("klaviyo assessment booking", () => {
  it("words the booking button for each kind of opportunity, with the scenario's figure", () => {
    assert.equal(bookingCta(revenueOpportunity({ share: "10-20", revenue: 200_000 })), "Review my $40K Klaviyo opportunity");
    assert.equal(bookingCta(revenueOpportunity({ share: "30-35", revenue: 200_000 })), "Review my $5K Klaviyo opportunity");
    assert.equal(bookingCta(revenueOpportunity({ share: "unknown", revenue: 200_000 })), "Find my Klaviyo revenue opportunity");
    assert.equal(bookingCta(revenueOpportunity({ share: "35-plus", revenue: 200_000 })), "Review my next Klaviyo growth opportunities");
    assert.equal(buildReport({ ...example, share: "unknown" }).cta, "Find my Klaviyo revenue opportunity");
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

  it("labels the booking with a tier from revenue and commercial intent", () => {
    assert.equal(leadTier(example), "primary");
    assert.equal(leadTier({ ...example, revenue: BOOKING_REVENUE_CUTOFF }), "primary");
    assert.equal(leadTier({ ...example, intent: "internal" }), "discretionary");
    assert.equal(leadTier({ ...example, intent: "exploring" }), "discretionary");
    assert.equal(leadTier({ ...example, revenue: 75_000 }), "discretionary");
    assert.equal(leadTier({ ...example, revenue: 75_000, intent: "internal" }), "nurture");
    assert.equal(leadTier({ ...example, revenue: 45_000 }), "nurture");
    // Urgency is kept apart: it doesn't change the tier.
    for (const urgency of QUESTIONS.urgency.options) assert.equal(leadTier({ ...example, urgency: urgency.value }), "primary", urgency.value);
    assert.equal(bookingRoute(example), "book");
    assert.equal(bookingRoute({ ...example, revenue: 95_000 }), "soft");
    assert.equal(bookingRoute({ ...example, intent: "exploring" }), "soft");
  });

  it("lists how they'd like to work in the agenda", () => {
    const agenda = sessionAgenda(buildReport(example));
    assert.deepEqual(agenda.at(-1), { label: "How you’d like to work", text: "What a specialist team managing Klaviyo would cover" });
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
    assert.equal(canEnter("missing", { answers: { ...firstThree, flows: ["welcome"], popup: 5 } }), false);
    const { intent, ...withoutIntent } = example;
    assert.equal(canEnter("email", { answers: withoutIntent }), false);
    assert.equal(canEnter("report", { answers: withoutIntent }), false);
    assert.equal(canEnter("intent", { answers: withoutIntent }), true);
    assert.equal(canEnter("report", { answers: example }), true);
  });

  it("shows the email screen only without a known lead", () => {
    assert.equal(canEnter("email", { answers: example }), true);
    assert.equal(canEnter("email", { answers: example, knownLead: true }), false);
    assert.equal(canEnter("report", { answers: example, knownLead: true }), true);
  });

  it("skips the email screen going forward and back for a known lead", () => {
    assert.equal(nextScreen("urgency", {}), "intent");
    assert.equal(nextScreen("intent", {}), "email");
    assert.equal(nextScreen("email", {}), "report");
    assert.equal(previousScreen("report", {}), "email");
    assert.equal(nextScreen("intent", { knownLead: true }), "report");
    assert.equal(previousScreen("report", { knownLead: true }), "intent");
  });

  it("steps through the value screens between the questions", () => {
    assert.equal(nextScreen("perception", {}), "opportunity");
    assert.equal(nextScreen("opportunity", {}), "flows");
    // Each area's page comes straight after its question.
    assert.equal(nextScreen("flows", {}), "missing-flows");
    assert.equal(nextScreen("missing-flows", {}), "popup");
    assert.equal(nextScreen("popup", {}), "missing-popup");
    assert.equal(nextScreen("campaigns", {}), "missing-campaigns");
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

  it("fills the progress bar over 15 to 17 steps, ending at the report", () => {
    // Before Q4 to Q6, all three area pages are counted.
    assert.equal(ASSESSMENT_SCREEN_COUNT, 17);
    assert.equal(assessmentScreenCount(), 17);
    assert.equal(stepNumber("share"), 1);
    assert.equal(stepNumber("urgency"), 15);
    assert.equal(stepNumber("intent"), 16);
    assert.equal(stepNumber("report"), 17);
    assert.equal(stepNumber("missing"), 0);
    assert.equal(stepNumber("email"), 0);
    assert.equal(stepNumber("book"), 0);
    assert.equal(progressFor("book"), 1);
    assert.equal(progressFor("share"), 1 / 17);
    assert.equal(progressFor("report"), 1);
    assert.equal(progressFor("booked"), 1);
    assert.ok(progressFor("email") > progressFor("intent") && progressFor("email") < 1);
    // Fewer pages, fewer steps.
    const strong = { answers: { ...example, flows: ALL_FLOWS, popup: 10, campaigns: "3-plus-week" } };
    assert.equal(assessmentScreenCount(strong), 15);
    assert.equal(stepNumber("missing", strong), 8);
    assert.equal(stepNumber("report", strong), 15);
    assert.equal(progressFor("report", strong), 1);
  });

  it("gives each area that needs attention its own page, and skips the rest", () => {
    const twoGaps = { ...example, flows: ["welcome", "abandoned-cart", "abandoned-checkout"], popup: 2, campaigns: "3-plus-week" };
    assert.deepEqual(areaPages(twoGaps), ["flows", "popup"]);
    assert.equal(nextScreen("flows", { answers: twoGaps }), "missing-flows");
    assert.equal(nextScreen("missing-flows", { answers: twoGaps }), "popup");
    assert.equal(nextScreen("popup", { answers: twoGaps }), "missing-popup");
    assert.equal(nextScreen("missing-popup", { answers: twoGaps }), "campaigns");
    // Campaigns in place: no page, straight on.
    assert.equal(nextScreen("campaigns", { answers: twoGaps }), "owner");
    assert.equal(previousScreen("owner", { answers: twoGaps }), "campaigns");
    assert.equal(canEnter("missing-campaigns", { answers: twoGaps }), false);
    assert.equal(canEnter("missing", { answers: twoGaps }), false);
    assert.equal(assessmentScreenCount({ answers: twoGaps }), 16);

    // "Not sure" and "room to grow" get a page too.
    const unsure = { ...example, flows: ["unknown"], popup: 5, campaigns: "unknown" };
    assert.deepEqual(areaPages(unsure), ["flows", "popup", "campaigns"]);

    // All three in place: the one summary page instead.
    const strong = { ...example, flows: ALL_FLOWS, popup: 10, campaigns: "3-plus-week" };
    assert.deepEqual(areaPages(strong), []);
    assert.equal(nextScreen("campaigns", { answers: strong }), "missing");
    assert.equal(nextScreen("missing", { answers: strong }), "owner");
    assert.equal(previousScreen("owner", { answers: strong }), "missing");
    assert.equal(canEnter("missing-flows", { answers: strong }), false);
    assert.equal(canEnter("missing", { answers: strong }), true);

    // A stored or linked page that no longer applies resumes further on.
    assert.equal(canEnter("missing-popup", { answers: { ...twoGaps, popup: 10 } }), false);
  });
});

describe("klaviyo assessment what's missing pages", () => {
  const twoGaps = { ...example, flows: ["welcome", "abandoned-cart", "abandoned-checkout"], popup: 2, campaigns: "2-3-month" };

  it("leads each page with the area, its place among the pages and the card's copy", () => {
    const flows = missingAreaPage("missing-flows", twoGaps);
    assert.equal(flows.id, "flows");
    assert.equal(flows.status, "gap");
    assert.deepEqual([flows.index, flows.total], [1, 3]);
    assert.equal(flows.headline, "Four core journeys aren’t live yet.");
    // The journey shows every missing flow, so no "Also not live" line.
    assert.doesNotMatch(flows.why, /Also not live/);
    assert.deepEqual([missingAreaPage("missing-campaigns", twoGaps).index, missingAreaPage("missing-campaigns", twoGaps).total], [3, 3]);
    assert.equal(missingAreaPage("missing-popup", { ...twoGaps, popup: 10 }), null);
  });

  it("draws the whole journey, live and missing, with the count head-on", () => {
    const visual = journeyVisual(twoGaps);
    assert.equal(visual.type, "journey");
    assert.equal(visual.figure, "4 of 7");
    assert.deepEqual(visual.steps.map((step) => step.value), ["welcome", "site-abandonment", "browse-abandonment", "abandoned-cart", "abandoned-checkout", "post-purchase", "win-back"]);
    assert.deepEqual(visual.steps.map((step) => step.status), ["live", "missing", "missing", "live", "live", "missing", "missing"]);
    // The two most relevant missing flows say why they matter.
    assert.deepEqual(visual.steps.filter((step) => step.why).map((step) => step.value), ["browse-abandonment", "post-purchase"]);
    assert.equal(journeyVisual({ flows: ["none"] }).figure, "7 of 7");
    const unsure = journeyVisual({ flows: ["unknown"] });
    assert.ok(unsure.steps.every((step) => step.status === "unknown"));
    assert.equal(unsure.missing, null);
  });

  it("shows popup sign-ups as 1,000 people, against the 10% target", () => {
    // Under 3%: two grids of 100, their rate now against the 10% target.
    const under = popupDotsVisual({ popup: 2 });
    assert.equal(under.type, "compare");
    assert.equal(under.people, 100);
    assert.deepEqual(under.grids.map((grid) => [grid.signups, grid.extra]), [[2, 0], [10, 8]]);
    assert.match(under.grids[1].label, /10%/);
    // The numbers are per 10,000 people; the dots stay 100 per grid.
    assert.equal(under.title, "Every 10,000 people who see your popup");
    assert.deepEqual(under.grids.map((grid) => grid.count), ["200", "1,000"]);
    // No note under the grids.
    assert.equal(under.note, undefined);
    const lowest = popupDotsVisual({ popup: 0.5 });
    assert.deepEqual(lowest.grids.map((grid) => [grid.signups, grid.extra]), [[0, 0], [10, 10]]);
    assert.equal(lowest.grids[0].label, "You now, under 1%");
    assert.equal(lowest.grids[0].count, "<100");
    // Room to grow (3% to 9%): the same two grids.
    const room = popupDotsVisual({ popup: 5 });
    assert.equal(room.type, "compare");
    assert.deepEqual(room.grids.map((grid) => [grid.signups, grid.extra]), [[5, 0], [10, 5]]);
    assert.equal(room.grids[0].label, "You now, about 5%");
    assert.deepEqual(room.grids.map((grid) => grid.count), ["500", "1,000"]);
    const none = popupDotsVisual({ popup: "none" });
    assert.deepEqual([none.filled, none.missed], [0, 100]);
    assert.ok(popupDotsVisual({ popup: "unknown" }));
    assert.equal(popupDotsVisual({ popup: 10 }), null);
    for (const value of ["none", "unknown"]) {
      const visual = popupDotsVisual({ popup: value });
      assert.ok(visual.filled + visual.missed <= visual.people);
      assert.equal(visual.note, undefined);
    }
  });

  it("shows campaigns as four weeks, against 3 or 4 a week", () => {
    const count = (visual, kind) => visual.days.filter((day) => day === kind).length;
    const month = calendarVisual({ campaigns: "2-3-month" });
    assert.equal(month.days.length, 28);
    assert.deepEqual([count(month, "sent"), count(month, "missed")], [3, 11]);
    const weekly = calendarVisual({ campaigns: "1-2-week" });
    assert.deepEqual([count(weekly, "sent"), count(weekly, "missed")], [8, 6]);
    const rare = calendarVisual({ campaigns: "monthly-or-less" });
    assert.deepEqual([count(rare, "sent"), count(rare, "missed")], [1, 13]);
    const none = calendarVisual({ campaigns: "none" });
    assert.deepEqual([count(none, "sent"), count(none, "missed")], [0, 14]);
    const unsure = calendarVisual({ campaigns: "unknown" });
    assert.deepEqual([count(unsure, "sent"), count(unsure, "unknown")], [0, 14]);
    // 3 or 4 sends each week, and the labels never give the month's total.
    assert.deepEqual(CAMPAIGN_CALENDAR.sendDays.map((days) => days.length), [4, 3, 4, 3]);
    for (const visual of [month, weekly, rare, none, unsure]) {
      assert.match(visual.legend.at(-1).label, /3 or 4 a week/);
      assert.doesNotMatch(JSON.stringify(visual.legend) + visual.ariaLabel, /14/);
    }
    // Sends only fall on that week's send days, which change week to week.
    for (const visual of [month, weekly, rare, none]) {
      visual.days.forEach((day, index) => {
        if (day !== "empty") assert.ok(CAMPAIGN_CALENDAR.sendDays[Math.floor(index / 7)].includes(index % 7), `${day} on day ${index}`);
      });
    }
    assert.equal(calendarVisual({ campaigns: "3-plus-week" }), null);
    assert.equal(month.note, undefined);
  });
});
