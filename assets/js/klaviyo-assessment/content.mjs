// Copy and rules for the Klaviyo growth assessment (/klaviyo-assessment).
//
// Everything a founder reads in the flow lives here, along with the rules that
// pick it: which screens can be entered, the revenue opportunity math, what's
// missing, the priorities and report, and the booking settings. The flow
// engine (assessment.mjs) only renders what this module returns.
//
// This module has no DOM or analytics imports, so the tests can load it in
// Node.
//
// The journey follows the 22 December 2026 brief: 3 questions + value,
// 3 questions + value, 2 questions + value, 2 questions, an email screen for
// visitors without a lead link, the report, then a booking screen (open
// times and details together).
// Proof: Angel Ruche may be named on this page only (not the homepage).

// ── Screens, in order ────────────────────────────────────────────────────────

export const SCREENS = [
  { id: 'share', kind: 'question' },
  { id: 'revenue', kind: 'question' },
  { id: 'perception', kind: 'question' },
  { id: 'opportunity', kind: 'value' },
  { id: 'flows', kind: 'question' },
  { id: 'popup', kind: 'question' },
  { id: 'campaigns', kind: 'question' },
  { id: 'missing', kind: 'value' },
  { id: 'owner', kind: 'question' },
  { id: 'bottleneck', kind: 'question' },
  { id: 'execution', kind: 'value' },
  { id: 'outcome', kind: 'question' },
  { id: 'urgency', kind: 'question' },
  // Only for visitors without a recognized lead link. Not counted in the steps.
  { id: 'email', kind: 'email' },
  { id: 'report', kind: 'report' },
  // Open times and details on one screen, after the report. Not counted.
  { id: 'book', kind: 'book' },
  { id: 'booked', kind: 'booked' },
];

export const SCREEN_IDS = SCREENS.map((screen) => screen.id);

// The counted steps: every screen up to the report, without the email screen.
const COUNTED_SCREENS = SCREEN_IDS.filter((id) => !['email', 'book', 'booked'].includes(id));
export const ASSESSMENT_SCREEN_COUNT = COUNTED_SCREENS.length;

// ESSENCE's average Klaviyo-attributed share of store revenue across clients,
// as confirmed by Jacques for this page.
export const BENCHMARK_SHARE = 0.35;

// Brands at or above this monthly revenue get the main invitation and the
// Angel Ruche proof. Everyone can book either way: this only labels bookings
// (route) for analytics, so a gate can be added later from real data.
export const BOOKING_REVENUE_CUTOFF = 100_000;

export const SESSION_MINUTES = 30;

// Bumped whenever the questions change: answers saved under another version
// are dropped (assessment.mjs keys its storage by it).
export const ASSESSMENT_VERSION = 'v4';

// ── Questions ────────────────────────────────────────────────────────────────
// icon: a Lucide icon name from icons.mjs, shown beside the answer.
// secondary: an honest "not sure" style answer, shown lighter and last.
// multiple: several answers, with a Continue button (isMultiple).
// exclusive: on a multiple-choice question, an answer that clears the others
// (and is cleared by them).

export const NOT_SURE = 'unknown';

export const QUESTIONS = {
  share: {
    title: 'What share of your store revenue does Klaviyo drive?',
    help: 'A rough figure for the last 30 days is fine.',
    options: [
      { value: 'under-10', label: 'Under 10%', low: 0, high: 0.10, mid: 0.05, icon: 'signal-zero' },
      { value: '10-20', label: '10% to under 20%', low: 0.10, high: 0.20, mid: 0.15, icon: 'signal-low' },
      { value: '20-30', label: '20% to under 30%', low: 0.20, high: 0.30, mid: 0.25, icon: 'signal-medium' },
      { value: '30-35', label: '30% to under 35%', low: 0.30, high: 0.35, mid: 0.325, icon: 'signal-high' },
      { value: '35-plus', label: '35%+', low: 0.35, high: null, mid: null, icon: 'signal' },
      { value: NOT_SURE, label: "I'm not sure", secondary: true, icon: 'circle-help' },
    ],
  },
  revenue: {
    title: "What's your average monthly online store revenue?",
    help: 'US dollars, approximate.',
    // A slider over REVENUE_STEPS; the answer is the amount in dollars. It
    // starts with no amount: Continue waits until the slider is moved.
    slider: true,
    options: [],
  },
  perception: {
    title: 'How do you feel about your Klaviyo performance?',
    options: [
      // tone: the icon's colour, green (happy) through to red.
      { value: 'happy', label: "We're happy with our performance", icon: 'smile', tone: '#16a34a' },
      { value: 'room', label: "It's reasonably good, with room to improve", icon: 'trending-up', tone: '#65a30d' },
      { value: 'underperforming', label: "We're not getting the results we should", icon: 'minus', tone: '#d97706' },
      { value: 'stagnated', label: 'It has stagnated or declined', icon: 'frown', tone: '#ea580c' },
      { value: 'unknown', label: "We don't really know how it's performing", icon: 'circle-help', tone: '#dc2626' },
    ],
  },
  flows: {
    title: 'Which of these flows are live?',
    help: 'Choose all that apply.',
    multiple: true,
    options: [
      { value: 'welcome', label: 'Welcome', icon: 'mail', flow: true },
      { value: 'abandoned-cart', label: 'Abandoned cart', icon: 'shopping-cart', flow: true },
      { value: 'abandoned-checkout', label: 'Abandoned checkout', icon: 'shopping-bag', flow: true },
      { value: 'site-abandonment', label: 'Site abandonment', icon: 'house', flow: true },
      { value: 'browse-abandonment', label: 'Browse abandonment', icon: 'eye', flow: true },
      { value: 'post-purchase', label: 'Post-purchase', icon: 'package', flow: true },
      { value: 'win-back', label: 'Win-back', icon: 'repeat', flow: true },
      { value: 'none', label: 'None of these', icon: 'circle-off', exclusive: true },
      { value: NOT_SURE, label: "I'm not sure", icon: 'circle-help', exclusive: true, secondary: true },
    ],
  },
  popup: {
    title: 'What share of people who see your popup sign up?',
    options: [
      { value: 'under-3', label: 'Under 3%', icon: 'signal-low' },
      { value: '3-8', label: '3% to 8%', icon: 'signal-medium' },
      { value: 'over-8', label: 'Over 8%', icon: 'signal-high' },
      { value: 'none', label: "We don't have a popup", icon: 'circle-off' },
      { value: NOT_SURE, label: "I'm not sure", secondary: true, icon: 'circle-help' },
    ],
  },
  campaigns: {
    title: 'How often do you send email campaigns?',
    options: [
      { value: '3-plus-week', label: '3 or more a week', icon: 'zap' },
      { value: '1-2-week', label: '1 or 2 a week', icon: 'calendar' },
      { value: '2-3-month', label: '2 or 3 a month', icon: 'calendar-range' },
      { value: 'monthly-or-less', label: 'Once a month or less', icon: 'hourglass' },
      { value: 'none', label: "We don't send campaigns", icon: 'circle-off' },
      { value: NOT_SURE, label: "I'm not sure", secondary: true, icon: 'circle-help' },
    ],
  },
  owner: {
    title: "Who's responsible for improving Klaviyo performance?",
    options: [
      { value: 'founder', label: 'Myself', icon: 'user' },
      { value: 'in-house', label: 'Our in-house marketing team', icon: 'users' },
      { value: 'agency', label: 'An external agency', icon: 'building-2' },
      { value: 'freelancer', label: 'A freelancer', icon: 'laptop' },
      { value: 'nobody', label: 'Nobody consistently', icon: 'user-x' },
    ],
  },
  bottleneck: {
    title: "What's stopping you from getting better results?",
    options: [
      { value: 'time', label: "We don't have enough time", icon: 'clock' },
      { value: 'expertise', label: "We don't have the specialist expertise", icon: 'graduation-cap' },
      { value: 'execution', label: 'We know what to do, but struggle to execute', icon: 'list-checks' },
      { value: 'partner', label: "Our current team or agency isn't delivering", icon: 'circle-alert' },
      { value: 'prioritize', label: "We're unsure what to prioritize", icon: 'compass' },
      { value: 'nothing', label: 'Nothing significant right now', secondary: true, icon: 'circle-check' },
    ],
  },
  outcome: {
    title: 'What would make the biggest difference in the next 90 days?',
    options: [
      { value: 'retention-revenue', label: 'Significantly more retention revenue', icon: 'trending-up' },
      { value: 'repeat', label: 'More customers buying again', icon: 'repeat' },
      { value: 'profitability', label: 'Better profitability without more ad spend', icon: 'dollar-sign' },
      { value: 'reliable-team', label: 'A reliable team owning Klaviyo', icon: 'shield-check' },
      { value: 'list-value', label: 'More value from our email list', icon: 'mail' },
    ],
  },
  urgency: {
    title: 'How soon do you want this fixed?',
    options: [
      { value: 'asap', label: 'As soon as possible', icon: 'zap' },
      { value: '30-days', label: 'In the next 30 days', icon: 'calendar' },
      { value: 'quarter', label: 'This quarter', icon: 'calendar-range' },
      { value: 'just-looking', label: 'Just looking, or doing it ourselves', icon: 'compass' },
    ],
  },
};

export const QUESTION_IDS = Object.keys(QUESTIONS);

// The core flows Q4 asks about, in order.
export const CORE_FLOWS = QUESTIONS.flows.options.filter((option) => option.flow);
const CORE_FLOW_COUNT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][CORE_FLOWS.length] ?? String(CORE_FLOWS.length);

// Q8's answers depend on Q7 (who is responsible): the same answer values, so
// screen 11 and the report still key off them, worded for that owner, in the
// order most likely for them, and without the ones that can't apply (no
// "isn't delivering" when it's the founder or nobody). "Nothing significant"
// stays last for everyone.
export const BOTTLENECK_OPTIONS_BY_OWNER = {
  founder: [
    ['time', "I don't have enough time"],
    ['expertise', "I don't have the specialist expertise"],
    ['execution', 'I know what to do, but struggle to execute'],
    ['prioritize', "I'm unsure what to prioritize"],
  ],
  'in-house': [
    ['time', "Our team doesn't have enough time"],
    ['expertise', 'Our team lacks specialist Klaviyo expertise'],
    ['execution', 'We know what to do, but struggle to execute'],
    ['partner', "Our team isn't delivering the results we need"],
    ['prioritize', "We're unsure what to prioritize"],
  ],
  agency: [
    ['partner', "Our agency isn't delivering"],
    ['execution', 'Work is slow or inconsistent'],
    ['expertise', 'Our agency lacks real Klaviyo expertise'],
    ['prioritize', "There's no clear plan or priorities"],
    ['time', 'Managing the agency takes too much of our time'],
  ],
  freelancer: [
    ['partner', "Our freelancer isn't delivering"],
    ['execution', "Our freelancer doesn't have enough capacity"],
    ['expertise', "One person can't cover strategy, design and builds"],
    ['prioritize', "There's no clear plan or priorities"],
    ['time', 'Managing it takes too much of our time'],
  ],
  nobody: [
    ['time', 'Nobody has time for it'],
    ['expertise', "We don't have the expertise in-house"],
    ['prioritize', "We don't know where to start"],
    ['execution', 'We know what to do, but nobody does it'],
  ],
};

// The options to show for a question, given the answers so far.
export function questionOptions(questionId, answers = {}) {
  const options = QUESTIONS[questionId]?.options || [];
  const tailored = questionId === 'bottleneck' ? BOTTLENECK_OPTIONS_BY_OWNER[answers.owner] : null;
  if (!tailored) return options;
  const byValue = new Map(options.map((option) => [option.value, option]));
  return [
    ...tailored.map(([value, label]) => ({ ...byValue.get(value), label })),
    ...options.filter((option) => option.secondary),
  ];
}

// Whether an answer is one of the options shown, given the answers so far.
export function isAnswerAllowed(questionId, value, answers = {}) {
  if (!isValidAnswer(questionId, value)) return false;
  if (questionId !== 'bottleneck') return true;
  return questionOptions(questionId, answers).some((option) => option.value === value);
}

// Q1's help: a short looping screen recording of where Klaviyo shows the
// share, under the answers. "I'm not sure" is a real answer as well, for
// anyone who still can't check. Converted from a screen-recording GIF; the
// poster is the frame that points at the percentage, and is all that shows
// with reduced motion.
export const SHARE_HELP = {
  label: 'Where do I find this?',
  icon: 'search',
  video: '/assets/videos/check-klaviyo-share.mp4',
  poster: '/assets/images/check-klaviyo-share-poster.jpg',
  width: 1280,
  height: 612,
  alt: 'Klaviyo home page, scrolled to Business performance summary, pointing at "Attributed revenue (42.33% of total)".',
  caption: 'On your Klaviyo home page, scroll to Business performance summary. Your share is the % next to Attributed revenue.',
};

// The revenue slider's stops: $1,000 apart at the low end, widening to
// $50,000 apart at the high end. The last stop means "or more".
export const REVENUE_STEPS = (() => {
  const steps = [];
  const add = (from, to, by) => { for (let amount = from; amount <= to; amount += by) steps.push(amount); };
  add(1_000, 20_000, 1_000);
  add(25_000, 100_000, 5_000);
  add(110_000, 250_000, 10_000);
  add(275_000, 500_000, 25_000);
  add(550_000, 2_000_000, 50_000);
  return steps;
})();
export const REVENUE_MAX = REVENUE_STEPS.at(-1);
// Where the thumb rests before the slider is first moved. Not an answer:
// nothing is selected until they move it.
export const REVENUE_START = 50_000;

export function isSlider(questionId) {
  return Boolean(QUESTIONS[questionId]?.slider);
}

// The nearest slider stop to an amount, or null if it isn't a usable amount.
export function nearestRevenueStep(amount) {
  const value = typeof amount === 'string' && amount.trim() !== '' ? Number(amount) : amount;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return REVENUE_STEPS.reduce((best, step) => (Math.abs(step - value) < Math.abs(best - value) ? step : best));
}

export function formatRevenue(amount) {
  return `${formatUsd(amount)}${amount >= REVENUE_MAX ? '+' : ''}`;
}

export function findOption(questionId, value) {
  return QUESTIONS[questionId]?.options.find((option) => option.value === value) || null;
}

export function isMultiple(questionId) {
  return Boolean(QUESTIONS[questionId]?.multiple);
}

function isExclusive(questionId, value) {
  return Boolean(findOption(questionId, value)?.exclusive);
}

// The stored form of an answer: a list of known values, in the order they
// were picked, for multiple-choice questions (an exclusive answer stands
// alone), and one known value (or '') for the others.
export function normalizeAnswer(questionId, value) {
  if (isSlider(questionId) && !findOption(questionId, value)) return nearestRevenueStep(value) ?? '';
  if (isMultiple(questionId)) {
    const values = [...new Set((Array.isArray(value) ? value : [value]).filter((item) => findOption(questionId, item)))];
    const exclusive = values.filter((item) => isExclusive(questionId, item));
    return exclusive.length ? [exclusive.at(-1)] : values;
  }
  return findOption(questionId, value) ? value : '';
}

// Ticking or unticking one answer of a multiple-choice question. An exclusive
// answer ("None of these", "I'm not sure") clears the others, and any other
// answer clears the exclusive ones.
export function toggleMultiple(questionId, current, value, checked) {
  const selected = normalizeAnswer(questionId, current);
  if (!findOption(questionId, value)) return selected;
  if (!checked) return selected.filter((item) => item !== value);
  if (isExclusive(questionId, value)) return [value];
  return [...selected.filter((item) => item !== value && !isExclusive(questionId, item)), value];
}

export function isValidAnswer(questionId, value) {
  const answer = normalizeAnswer(questionId, value);
  return Array.isArray(answer) ? answer.length > 0 : Boolean(answer);
}

// The answer that drives the flow: the first pick for multiple choice.
export function primaryAnswer(questionId, value) {
  const answer = normalizeAnswer(questionId, value);
  return Array.isArray(answer) ? answer[0] || '' : answer;
}

// The label a founder saw for an answer. Multiple choice joins the labels in
// the order of the question; a value alone gives its own label.
export function optionLabel(questionId, value, answers = {}) {
  if (isSlider(questionId) && typeof value === 'number') return `${formatRevenue(value)} a month`;
  if (isMultiple(questionId) && Array.isArray(value)) {
    return QUESTIONS[questionId].options.filter((option) => value.includes(option.value)).map((option) => option.label).join(', ');
  }
  return questionOptions(questionId, answers).find((option) => option.value === value)?.label
    || findOption(questionId, value)?.label || '';
}

// Every answer as the founder saw it, for the booking and whoever takes the
// call: [{ question, answer }] in question order.
export function answerSummary(answers = {}) {
  return QUESTION_IDS
    .filter((id) => isValidAnswer(id, answers[id]))
    .map((id) => ({ question: QUESTIONS[id].title, answer: optionLabel(id, normalizeAnswer(id, answers[id]), answers) }));
}

// ── Formatting ───────────────────────────────────────────────────────────────

export function formatUsd(amount) {
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

// Thousands as K and millions as M, to one decimal: 500, 2.5K, 12K, 1.2M.
export function formatCompact(amount) {
  const rounded = Math.round(amount);
  const [divisor, unit] = rounded >= 999_950 ? [1_000_000, 'M'] : rounded >= 1_000 ? [1_000, 'K'] : [1, ''];
  return `${(rounded / divisor).toLocaleString('en-US', { maximumFractionDigits: 1 })}${unit}`;
}

// "$5,000 to $12,500", "Up to $2,500" or "From $25,000".
export function formatRange({ low, high }) {
  if (low !== null && high !== null) return `${formatUsd(low)} to ${formatUsd(high)}`;
  if (high !== null) return `Up to ${formatUsd(high)}`;
  if (low !== null) return `From ${formatUsd(low)}`;
  return '';
}

export function formatPercent(share, decimals = 0) {
  return `${(share * 100).toFixed(decimals).replace(/\.0+$/, '')}%`;
}

// ── Screen 4: the revenue opportunity (Q1–Q3) ────────────────────────────────
// The gap between the founder's Klaviyo-attributed revenue and what it would
// be at ESSENCE's 35% client average, at the same store revenue. It uses Q1
// and Q2 only: never a bigger number because of how they feel.
//
// kind:
//   gap              a positive scenario: range, midpoint example, annualized
//   unknown-share    "I'm not sure" on Q1: revenue x 35%, the real number on the call
//   at-benchmark     35%+: no gap shown
//
// monthly: the revenue amount against both ends of the share band. low uses
// the top of the share band, high the bottom. A low of 0 becomes null (no
// positive lower bound, for 30–35%).
// example: the share band's midpoint (5% for under 10%). Rounded only for
// display.

// The monthly revenue answer in dollars, or null if not answered.
export function revenueAmount(answers = {}) {
  const amount = normalizeAnswer('revenue', answers.revenue);
  return typeof amount === 'number' ? amount : null;
}

export function revenueOpportunity(answers = {}) {
  const share = findOption('share', answers.share);
  const amount = revenueAmount(answers);
  // Both are required answers: there is no report without them.
  if (!share || amount === null) return null;
  const revenue = { amount, label: formatRevenue(amount) };

  if (share.value === '35-plus') return { kind: 'at-benchmark', share, revenue };
  if (share.value === NOT_SURE) return { kind: 'unknown-share', share, revenue, potential: amount * BENCHMARK_SHARE };

  const low = amount * Math.max(0, BENCHMARK_SHARE - share.high);
  const high = amount * Math.max(0, BENCHMARK_SHARE - share.low);
  const monthly = { low: low > 0 ? low : null, high };

  const base = amount;
  const current = base * share.mid;
  const target = base * BENCHMARK_SHARE;
  const difference = target - current;

  return {
    kind: 'gap',
    share,
    revenue,
    monthly,
    annual: {
      low: monthly.low === null ? null : monthly.low * 12,
      high: monthly.high === null ? null : monthly.high * 12,
    },
    example: {
      revenue: base,
      share: share.mid,
      revenueIsExample: false,
      current,
      target,
      monthly: difference,
      annual: difference * 12,
      // Not shown for under 10%: the 5% stand-in would make it look huge.
      relativeIncrease: share.value === 'under-10' ? null : BENCHMARK_SHARE / share.mid - 1,
    },
  };
}

export const OPPORTUNITY_COPY = {
  gapTitle: 'Our partners average 35% of store revenue from Klaviyo.',
  atBenchmarkTitle: "You're already at or above our 35% client average.",
  atBenchmarkNext: [
    { icon: 'flask-conical', label: 'Incrementality' },
    { icon: 'dollar-sign', label: 'Profitability' },
    { icon: 'repeat', label: 'Repeat purchases' },
    { icon: 'zap', label: 'Execution efficiency' },
  ],
};

// "I'm not sure" on Q1: what 35% of their revenue would be.
export function unknownShareLine(opportunity) {
  return `At ${formatPercent(BENCHMARK_SHARE)}, Klaviyo would bring in $${formatCompact(opportunity.potential)} a month. We'll find your real number on the call.`;
}

// One short line under the screen 4 headline, repeating Q3. It never says
// whether they're right, or whether performance is good or bad. The same
// lines at 35%+.
export const PERCEPTION_LEAD = {
  happy: "You said you're happy with performance.",
  room: "You said there's room to improve.",
  underperforming: "You said you're not getting the results you should.",
  stagnated: 'You said it has stagnated or declined.',
  unknown: "You said you don't really know how it's performing.",
};

export const AT_BENCHMARK_LEAD = 'So the opportunity is in sustaining it. Worth checking next:';

// ── Screen 8: what they told us, and what's missing (Q4–Q6) ──────────────────
// status: strength, average (typical, not good), investigate (not sure) or
// gap. Only strength counts as working. said: the echo on the card.
// detail: what's missing, or the benchmark. told: how the report repeats it.

export const CHECK_ON_CALL = "We'll check this on the call.";
export const POPUP_BENCHMARK = 'Standard popups usually get 3% to 8%.';

export const MISSING_AREAS = [
  { id: 'flows', title: 'Flows', icon: 'workflow' },
  { id: 'popup', title: 'Popup sign-ups', icon: 'user-plus' },
  { id: 'campaigns', title: 'Campaigns', icon: 'send' },
];

// The core flows they didn't tick, as labels. Empty when they're not sure.
export function missingFlows(answers = {}) {
  const live = normalizeAnswer('flows', answers.flows);
  if (!live.length || live.includes(NOT_SURE)) return [];
  return CORE_FLOWS.filter((flow) => !live.includes(flow.value)).map((flow) => flow.label);
}

function listSentence(prefix, labels) {
  return `${prefix}: ${labels.join(', ')}.`;
}

function flowsObservation(answers) {
  const live = normalizeAnswer('flows', answers.flows);
  if (!live.length) return null;
  if (live.includes(NOT_SURE)) {
    return { status: 'investigate', said: CHECK_ON_CALL, detail: '', told: "You're not sure which flows are live." };
  }
  const missing = missingFlows(answers);
  if (live.includes('none')) {
    const said = `None of the ${CORE_FLOW_COUNT} core flows are live.`;
    return { status: 'gap', said, detail: listSentence('Not live yet', missing), told: said };
  }
  const liveLabels = CORE_FLOWS.filter((flow) => live.includes(flow.value)).map((flow) => flow.label);
  if (!missing.length) {
    const said = `All ${CORE_FLOW_COUNT} core flows are live.`;
    return { status: 'strength', said, detail: 'Tune entry rules, relevance and timing rather than rebuilding.', told: said };
  }
  return {
    status: 'gap',
    said: listSentence('Live', liveLabels),
    detail: listSentence('Not live yet', missing),
    told: listSentence('Not live yet', missing),
  };
}

const POPUP_OBSERVATIONS = {
  'under-3': { status: 'gap', said: 'Under 3% of people who see your popup sign up.', told: 'Under 3% of people who see your popup sign up.' },
  // Typical, not good: never marked as working.
  '3-8': { status: 'average', said: '3% to 8% of people who see your popup sign up.', told: '3% to 8% of people who see your popup sign up.' },
  'over-8': { status: 'strength', said: 'Over 8% of people who see your popup sign up.', told: 'Over 8% of people who see your popup sign up.' },
  none: { status: 'gap', said: "You don't have a popup.", told: "You don't have a popup." },
  [NOT_SURE]: { status: 'investigate', said: CHECK_ON_CALL, told: "You're not sure of your popup sign-up rate." },
};

const CAMPAIGN_OBSERVATIONS = {
  '3-plus-week': { status: 'strength', said: 'You send 3 or more campaigns a week.' },
  '1-2-week': { status: 'strength', said: 'You send 1 or 2 campaigns a week.' },
  '2-3-month': { status: 'gap', said: 'You send 2 or 3 campaigns a month.' },
  'monthly-or-less': { status: 'gap', said: 'You send campaigns once a month or less.' },
  none: { status: 'gap', said: "You don't send campaigns." },
  [NOT_SURE]: { status: 'investigate', said: CHECK_ON_CALL, told: "You're not sure how often campaigns go out." },
};

function areaObservation(id, answers) {
  if (id === 'flows') return flowsObservation(answers);
  if (id === 'popup') {
    const observation = POPUP_OBSERVATIONS[answers.popup];
    return observation ? { ...observation, detail: POPUP_BENCHMARK } : null;
  }
  const observation = CAMPAIGN_OBSERVATIONS[answers.campaigns];
  return observation ? { detail: '', told: observation.said, ...observation } : null;
}

export const MISSING_COPY = {
  title: "Here's what you told us, and what's missing.",
  matureTitle: 'Your foundations look strong. Here’s where we’d look next.',
  statusLabels: { strength: 'Working', average: 'Room to grow', investigate: 'To check', gap: 'Missing' },
};

export function missingObservations(answers = {}) {
  const observations = MISSING_AREAS.map((area) => {
    const observation = areaObservation(area.id, answers);
    return observation ? { ...area, ...observation } : null;
  }).filter(Boolean);
  const mature = observations.length === MISSING_AREAS.length && observations.every((item) => item.status === 'strength');
  return { title: mature ? MISSING_COPY.matureTitle : MISSING_COPY.title, mature, observations };
}

// ── Screen 11: the execution bottleneck (Q7–Q8) ──────────────────────────────
// The headline answers the bottleneck. The main visual shows the working
// model for the current owner; the bottleneck adds one example. Visual types
// are rendered by assessment.mjs:
//   steps   icons in a row joined by a line. you: true marks the brand's step.
//   tiles   a row of labelled icons, with an optional title.
//   split   who does what: one panel per side.

const INDEPENDENT_REVIEW = {
  type: 'steps',
  title: 'Before any change',
  items: [
    { icon: 'search', label: 'Independent review' },
    { icon: 'list-checks', label: 'Keep, fix, build' },
    { icon: 'target', label: 'Agree on measures' },
  ],
};

// Screen 11: who does what. The same for every owner.
export const DIVISION_OF_WORK = {
  type: 'split',
  groups: [
    {
      title: 'ESSENCE',
      items: [
        { icon: 'settings', label: 'Account Audit' },
        { icon: 'users', label: 'Segmentation' },
        { icon: 'calendar-range', label: 'Campaign Planning' },
        { icon: 'workflow', label: 'Flow Structure' },
        { icon: 'pen-line', label: 'Copywriting' },
        { icon: 'palette', label: 'Design' },
        { icon: 'clock', label: 'Scheduling' },
        { icon: 'flask-conical', label: 'A/B Tests' },
        { icon: 'chart-column', label: 'Reporting' },
      ],
    },
    {
      title: 'You',
      you: true,
      items: [
        { icon: 'video', label: 'Monthly Call' },
        { icon: 'circle-check', label: 'Approval' },
        { icon: 'eye', label: 'View Reporting' },
      ],
    },
  ],
};

export const BOTTLENECKS = {
  time: {
    title: 'Get your time back. Keep the final say.',
    example: {
      type: 'steps',
      title: 'Your part: a quick approval',
      items: [
        { icon: 'pen-tool', label: 'We prepare' },
        { icon: 'smartphone', label: 'You approve', you: true },
        { icon: 'send', label: 'We launch' },
        { icon: 'chart-column', label: 'We report' },
      ],
    },
  },
  expertise: {
    title: "You shouldn't need to become a Klaviyo expert.",
    example: {
      type: 'steps',
      title: 'A sample lifecycle map',
      items: [
        { icon: 'mail', label: 'Welcome' },
        { icon: 'shopping-cart', label: 'Cart' },
        { icon: 'package', label: 'Post-purchase' },
        { icon: 'repeat', label: 'Win-back' },
      ],
    },
  },
  execution: {
    title: 'From priority to live, without the bottleneck.',
    example: {
      type: 'steps',
      title: 'How each piece of work moves',
      items: [
        { icon: 'target', label: 'Priority' },
        { icon: 'pen-tool', label: 'Design' },
        { icon: 'wrench', label: 'Build' },
        { icon: 'circle-check', label: 'Approve', you: true },
        { icon: 'chart-column', label: 'Measure' },
      ],
    },
  },
  partner: {
    title: 'Start with an independent view.',
    example: INDEPENDENT_REVIEW,
  },
  prioritize: {
    title: 'Know exactly what to do first.',
    example: {
      type: 'tiles',
      title: 'We rank every opportunity by',
      items: [
        { icon: 'trending-up', label: 'Impact' },
        { icon: 'search', label: 'Evidence' },
        { icon: 'hourglass', label: 'Effort' },
      ],
    },
  },
  nothing: {
    title: 'A strong position. Specialists can add capacity.',
    example: null,
  },
};

// Proof: Angel Ruche at the revenue cutoff and above, Linear Bar below it.
// Angel Ruche may be named on this page only.
export const PROOF = {
  angelRuche: {
    kind: 'figure',
    value: 112,
    prefix: '$',
    suffix: 'K',
    label: 'Klaviyo-attributed revenue in one month: 40.6% of store revenue.',
    source: 'Angel Ruche, Sep 20 – Oct 20, 2026.',
  },
  linear: {
    kind: 'quote',
    quote: 'Everyone on the team has been a pleasure to work with.',
    name: 'Linear Bar',
    role: 'Email went from 0% to 33% of store revenue in six weeks.',
    href: '',
  },
};

export function isEstablished(answers = {}) {
  return (revenueAmount(answers) ?? 0) >= BOOKING_REVENUE_CUTOFF;
}

export function proofFor(answers = {}) {
  return revenueAmount(answers) !== null && !isEstablished(answers) ? PROOF.linear : PROOF.angelRuche;
}

export function executionScreen(answers = {}) {
  const bottleneck = BOTTLENECKS[answers.bottleneck];
  if (!answers.owner || !bottleneck) return null;
  const visuals = [DIVISION_OF_WORK];
  if (bottleneck.example) visuals.push(bottleneck.example);
  // No proof on this screen: it read as out of place. Proof stays in the report.
  return { title: bottleneck.title, visuals };
}

// ── The report (all 10 answers) ──────────────────────────────────────────────

const OUTCOME_HEADLINES = {
  'retention-revenue': 'Build a stronger retention revenue channel',
  repeat: 'Get more customers buying again',
  profitability: 'Grow retention revenue without more ad spend',
  'reliable-team': 'Put a reliable team in charge of Klaviyo',
  'list-value': 'Get more value from your email list',
};

const OWNER_SUFFIX = {
  founder: 'without running Klaviyo yourself.',
  'in-house': "without increasing your team's workload.",
  agency: 'with agreed priorities and success measures.',
  freelancer: 'with strategy, creative and build in one team.',
  nobody: 'with a clear owner and a plan.',
};

const PERCEPTION_TOLD = {
  happy: "You're happy with current performance.",
  room: 'You see room to improve.',
  underperforming: 'You feel it should be producing stronger results.',
  stagnated: "You've seen performance stagnate or decline.",
  unknown: "You're not sure how well it's performing.",
};

// Each priority links a stated problem to an action and what it supports.
// They are hypotheses until real account data is reviewed, and never carry
// their own revenue figure: that would double count the 35% scenario.
const PRIORITIES = {
  revenueChannel: { title: 'Grow retention revenue', detail: 'Find the flows and campaigns with the most room to grow, and fix those first.' },
  repeat: { title: 'Grow repeat purchases', detail: 'Post-purchase, replenishment and win-back journeys, to bring customers back.' },
  profitability: { title: 'Protect margin', detail: 'Segment offers by behavior, so discounts go where they change a decision.' },
  handover: { title: 'Agree what to hand over', detail: 'Decide which work a specialist team takes on, to ease the execution load.' },
  listValue: { title: 'Get more from your list', detail: 'Segment by engagement and lifecycle stage, so each send fits who gets it.' },
  coreFlows: { title: 'Build the core flows', detail: `${CORE_FLOWS.slice(0, -1).map((flow, i) => (i ? flow.label.toLowerCase() : flow.label)).join(', ')} and ${CORE_FLOWS.at(-1).label.toLowerCase()}.` },
  inventory: { title: "Map what's live", detail: 'Inventory live flows and their activity before deciding what to change.' },
  popupLift: { title: 'Lift popup sign-ups', detail: `${POPUP_BENCHMARK} Test the offer, timing and design.` },
  popupAdd: { title: 'Add a sign-up popup', detail: `Capture more visitors before they leave. ${POPUP_BENCHMARK}` },
  campaignCalendar: { title: 'Send campaigns more often', detail: 'A planned calendar of value-led, educational, promotional and product emails.' },
  campaignStart: { title: 'Start a campaign calendar', detail: 'A planned calendar of value-led, educational, promotional and product emails.' },
  review: { title: 'Get an independent review', detail: 'Review current work and agree success measures before any transition.' },
  roadmap: { title: 'Build a ranked roadmap', detail: 'Order opportunities by impact, evidence and effort.' },
  tune: { title: 'Tune the flows you have', detail: 'Refine entry rules, timing and relevance, to lift revenue per recipient.' },
  nextTests: { title: 'Plan the next tests', detail: 'Choose the next experiments by expected impact.' },
};

const OUTCOME_PRIORITY = {
  'retention-revenue': 'revenueChannel',
  repeat: 'repeat',
  profitability: 'profitability',
  'reliable-team': 'handover',
  'list-value': 'listValue',
};

const BOTTLENECK_PRIORITY = {
  partner: 'review',
  prioritize: 'roadmap',
  time: 'handover',
  expertise: 'handover',
  execution: 'handover',
};

// Missing flows get their own priority, naming the first two not live yet.
function missingFlowsPriority(missing) {
  const named = missing.slice(0, 2).join(' and ').toLowerCase();
  return {
    key: 'missingFlows',
    title: 'Launch the missing flows',
    detail: `Starting with ${named}, the journeys that win first and repeat orders.`,
  };
}

// Up to three priorities, in this order: their Q9 goal, missing flows, popup,
// campaigns, then the Q8 obstacle. Tuning what's live and planning tests fill
// in when fewer than three apply.
export function reportPriorities(answers = {}) {
  const items = [];
  const add = (key) => { if (key && PRIORITIES[key]) items.push({ key, ...PRIORITIES[key] }); };

  add(OUTCOME_PRIORITY[answers.outcome]);

  const flows = normalizeAnswer('flows', answers.flows);
  const missing = missingFlows(answers);
  if (flows.includes(NOT_SURE)) add('inventory');
  else if (flows.includes('none')) add('coreFlows');
  else if (missing.length) items.push(missingFlowsPriority(missing));

  if (answers.popup === 'under-3') add('popupLift');
  if (answers.popup === 'none') add('popupAdd');

  if (answers.campaigns === '2-3-month' || answers.campaigns === 'monthly-or-less') add('campaignCalendar');
  if (answers.campaigns === 'none') add('campaignStart');

  add(BOTTLENECK_PRIORITY[answers.bottleneck]);

  if (flows.length && !flows.includes(NOT_SURE) && !flows.includes('none')) add('tune');
  add('nextTests');

  const seen = new Set();
  return items.filter((item) => !seen.has(item.key) && seen.add(item.key)).slice(0, 3);
}

// The obstacle as they saw it on Q8, worded for whoever owns Klaviyo.
export function obstacleLabel(answers = {}) {
  if (!answers.bottleneck || answers.bottleneck === 'nothing') return '';
  return optionLabel('bottleneck', answers.bottleneck, answers);
}

export const LEAVE_WITH = [
  { icon: 'target', label: 'Your real gap, from your live account' },
  { icon: 'list-checks', label: 'The first two fixes, in order' },
  { icon: 'hammer', label: "What we'd build first" },
];

export const REPORT_COPY = {
  kicker: 'Your Klaviyo Revenue Opportunity Report',
  opportunityTitle: 'Your opportunity',
  firstFixTitle: 'The first thing we’d fix',
  toldTitle: "What you've told us",
  workingTitle: "What's working",
  otherFixesTitle: 'Then',
  proofTitle: 'A recent result',
  leaveWithTitle: "What you'll leave the call with",
};

// The report's booking button, from the opportunity. "Walk me through my
// $30K to $50K" when there's a range. It opens the booking screen.
export function bookingCta(opportunity) {
  if (!opportunity) return SESSION_COPY.cta;
  if (opportunity.kind === 'unknown-share') return 'Find my real number';
  if (opportunity.kind === 'at-benchmark') return 'Show me what to work on next';
  const { low, high } = opportunity.monthly;
  if (low !== null && high !== null) return `Walk me through my ~$${formatCompact(opportunity.example.monthly)}`;
  return 'Walk me through my gap';
}

// Everyone can book, from the same panel. The route only labels the booking
// for analytics, so a gate can be added later:
//   "book": brands at or above the revenue cutoff that want it fixed.
//   "soft": everyone else.
export function bookingRoute(answers = {}) {
  return isEstablished(answers) && answers.urgency && answers.urgency !== 'just-looking' ? 'book' : 'soft';
}

export function buildReport(answers = {}) {
  if (!QUESTION_IDS.every((id) => isAnswerAllowed(id, answers[id], answers))) return null;

  const told = [PERCEPTION_TOLD[answers.perception]];
  const working = [];
  for (const area of MISSING_AREAS) {
    const observation = areaObservation(area.id, answers);
    if (!observation) continue;
    (observation.status === 'strength' ? working : told).push(observation.told);
  }
  // The Q8 obstacle is always told, in the words they picked.
  const obstacle = obstacleLabel(answers);
  if (obstacle) told.push(`${obstacle}.`);
  else working.push('No major obstacle right now.');

  const opportunity = revenueOpportunity(answers);
  const priorities = reportPriorities(answers);
  return {
    headline: `${OUTCOME_HEADLINES[answers.outcome]} ${OWNER_SUFFIX[answers.owner]}`,
    opportunity,
    told,
    working,
    priorities,
    firstFix: priorities[0],
    otherFixes: priorities.slice(1),
    proof: proofFor(answers),
    leaveWith: LEAVE_WITH,
    cta: bookingCta(opportunity),
    outcome: optionLabel('outcome', answers.outcome),
    obstacle,
    route: bookingRoute(answers),
  };
}

// ── The email screen (visitors without a lead link) ──────────────────────────
// It must not promise an emailed copy of the report until that email exists.

export const EMAIL_COPY = {
  title: 'Your report is ready.',
  body: 'Where can we reach you about your results?',
  label: 'Work email',
  submit: 'Show my report',
  skip: 'Skip for now',
  note: 'We may follow up about your results.',
};

// ── Booking ──────────────────────────────────────────────────────────────────

export const SESSION_COPY = {
  kicker: 'Klaviyo Revenue Opportunity Session',
  title: "Let's turn your priorities into a Klaviyo growth plan.",
  meta: `${SESSION_MINUTES} minutes with a retention specialist`,
  cta: 'Book my revenue opportunity session',
  bookTitle: 'Pick a time that works for you',
  pickTime: 'Pick a time',
  detailsTitle: 'Your details',
  leadNotYou: 'Not you?',
  leadRejected: 'Add your details to finish booking.',
  email: 'jacques@essenceretention.com',
};

export function leadLine(lead) {
  return `Booking for ${lead.firstName} at ${lead.domain}.`;
}

// The agenda for the booking panel and the confirmation: the stated outcome,
// the obstacle and the first two priorities.
export function sessionAgenda(report) {
  if (!report) return [];
  const items = [{ label: 'Your goal', text: report.outcome }];
  if (report.obstacle) items.push({ label: 'Your obstacle', text: report.obstacle });
  report.priorities.slice(0, 2).forEach((priority) => items.push({ label: 'Priority', text: priority.title }));
  return items;
}

export const BOOKED_COPY = {
  prep: 'Bring any numbers you have. No preparation needed.',
  addToCalendar: 'Add to calendar',
  googleCalendar: 'Use Google Calendar',
  eventTitle: 'Klaviyo Revenue Opportunity Session with ESSENCE Retention',
  eventDetails: 'Your Calendly invitation has the meeting link. Questions: jacques@essenceretention.com',
};

// Google Calendar's "add event" page; on Android it opens the Calendar app.
export function googleCalendarUrl(startIso, minutes = SESSION_MINUTES) {
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return '';
  const end = new Date(start.getTime() + minutes * 60_000);
  const stamp = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: BOOKED_COPY.eventTitle,
    dates: `${stamp(start)}/${stamp(end)}`,
    details: BOOKED_COPY.eventDetails,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

// The calendar file (api/klaviyo-assessment-calendar.mjs), served as
// text/calendar: iPhone, iPad and Mac open it straight in Calendar, and
// Windows opens it in Outlook.
export function calendarFileUrl(startIso) {
  return `/api/klaviyo-assessment-calendar?start=${encodeURIComponent(startIso)}`;
}

// ── Navigation rules ─────────────────────────────────────────────────────────
// context: { answers, knownLead, booked }. knownLead: a lead link whose
// lookup worked, so the email screen is skipped.

// Whether a screen can be shown, given what has been answered so far. Used on
// load (a stored step or a URL hash) and for the browser back/forward buttons.
// A screen needs every question before it; the confirmation needs a booking.
export function canEnter(screenId, { answers = {}, knownLead = false, booked = false } = {}) {
  const index = SCREEN_IDS.indexOf(screenId);
  if (index < 0) return false;
  if (screenId === 'booked') return booked;
  if (screenId === 'email' && knownLead) return false;
  const before = SCREEN_IDS.slice(0, index).filter((id) => QUESTIONS[id]);
  return before.every((id) => isAnswerAllowed(id, answers[id], answers));
}

// The furthest screen that can be entered: where a returning visitor resumes.
// The email and booking screens are never resume points: they get the report.
export function furthestScreen(context = {}) {
  let furthest = SCREEN_IDS[0];
  for (const id of SCREEN_IDS) {
    if (id !== 'email' && id !== 'book' && canEnter(id, context)) furthest = id;
  }
  return furthest;
}

function stepThrough(screenId, context, delta) {
  let index = SCREEN_IDS.indexOf(screenId);
  if (index < 0) return null;
  for (index += delta; index >= 0 && index < SCREEN_IDS.length; index += delta) {
    const id = SCREEN_IDS[index];
    if (id === 'booked') return null;
    if (id === 'email' && context.knownLead) continue;
    return id;
  }
  return null;
}

export function previousScreen(screenId, context = {}) {
  return stepThrough(screenId, context, -1);
}

export function nextScreen(screenId, context = {}) {
  return stepThrough(screenId, context, 1);
}

// The step number shown in the bar (1 to ASSESSMENT_SCREEN_COUNT), or 0 for
// the email, booking and confirmation screens.
export function stepNumber(screenId) {
  return COUNTED_SCREENS.indexOf(screenId) + 1;
}

// Progress through the assessment, 0 to 1. The email screen sits just before
// the report; booking and the confirmation show a full bar.
export function progressFor(screenId) {
  if (screenId === 'book' || screenId === 'booked') return 1;
  if (screenId === 'email') return (ASSESSMENT_SCREEN_COUNT - 0.5) / ASSESSMENT_SCREEN_COUNT;
  const step = stepNumber(screenId);
  return step ? step / ASSESSMENT_SCREEN_COUNT : 0;
}

// Every icon the flow uses, for the tests.
export function allIcons() {
  const icons = [];
  const fromVisual = (visual) => {
    if (!visual) return;
    for (const item of visual.items || []) icons.push(item.icon);
    for (const group of visual.groups || []) for (const item of group.items) icons.push(item.icon);
  };
  for (const question of Object.values(QUESTIONS)) for (const option of question.options) icons.push(option.icon);
  fromVisual(DIVISION_OF_WORK);
  Object.values(BOTTLENECKS).forEach((bottleneck) => fromVisual(bottleneck.example));
  MISSING_AREAS.forEach((area) => icons.push(area.icon));
  [...OPPORTUNITY_COPY.atBenchmarkNext, ...LEAVE_WITH].forEach((item) => icons.push(item.icon));
  icons.push(SHARE_HELP.icon, 'chevron-down', 'clock', 'calendar-plus', 'play');
  return [...new Set(icons)];
}
