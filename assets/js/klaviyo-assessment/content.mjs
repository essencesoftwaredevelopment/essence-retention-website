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
// 3 questions + value, 2 questions + value, 3 questions (goal, urgency and
// how they'd like to work), an email screen for visitors without a lead
// link, the report, then a booking screen (open times and details together).
// The 22 December dev note added the intent question, the educational value
// screen, answer-based priorities and the booking invitation's deliverables.
// Proof: Angel Ruche may be named on this page only (not the homepage).

// ── Screens, in order ────────────────────────────────────────────────────────

export const SCREENS = [
  { id: 'share', kind: 'question' },
  { id: 'revenue', kind: 'question' },
  { id: 'perception', kind: 'question' },
  { id: 'opportunity', kind: 'value' },
  // Each area's question is followed straight away by its page, when the area
  // is missing, has room to grow or wasn't known (isScreenShown). Areas
  // already in place get no page of their own.
  { id: 'flows', kind: 'question' },
  { id: 'missing-flows', kind: 'value', area: 'flows' },
  { id: 'popup', kind: 'question' },
  { id: 'missing-popup', kind: 'value', area: 'popup' },
  { id: 'campaigns', kind: 'question' },
  { id: 'missing-campaigns', kind: 'value', area: 'campaigns' },
  // Only when all three areas are in place: one summary page instead, once
  // all three are answered.
  { id: 'missing', kind: 'value' },
  { id: 'owner', kind: 'question' },
  { id: 'bottleneck', kind: 'question' },
  { id: 'execution', kind: 'value' },
  { id: 'outcome', kind: 'question' },
  { id: 'urgency', kind: 'question' },
  { id: 'intent', kind: 'question' },
  // Only for visitors without a recognized lead link. Not counted in the steps.
  { id: 'email', kind: 'email' },
  { id: 'report', kind: 'report' },
  // Open times and details on one screen, after the report. Not counted.
  { id: 'book', kind: 'book' },
  { id: 'booked', kind: 'booked' },
];

export const SCREEN_IDS = SCREENS.map((screen) => screen.id);

// The area each per-area "what's missing" page covers.
export const AREA_SCREENS = Object.fromEntries(SCREENS.filter((screen) => screen.area).map((screen) => [screen.id, screen.area]));

// Screens outside the step count: the email screen, booking and the
// confirmation.
const UNCOUNTED_SCREENS = ['email', 'book', 'booked'];

// ESSENCE's average Klaviyo-attributed share of store revenue across clients,
// as confirmed by Jacques for this page.
export const BENCHMARK_SHARE = 0.35;

// Brands at or above this monthly revenue get the main invitation and the
// Angel Ruche proof. Everyone can book either way: this only labels bookings
// (route and tier) for analytics, so a gate can be added later from real data.
export const BOOKING_REVENUE_CUTOFF = 100_000;
// From here to the cutoff, a brand wanting specialist help is a discretionary
// fit; below it, everyone gets the report and a softer follow-up.
export const DISCRETIONARY_REVENUE_FLOOR = 50_000;

export const SESSION_MINUTES = 30;

// Bumped whenever the questions change: answers saved under another version
// are dropped (assessment.mjs keys its storage by it).
export const ASSESSMENT_VERSION = 'v7';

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
      { value: '10-20', label: '10% to 20%', low: 0.10, high: 0.20, mid: 0.15, icon: 'signal-low' },
      { value: '20-30', label: '20% to 30%', low: 0.20, high: 0.30, mid: 0.25, icon: 'signal-medium' },
      { value: '30-35', label: '30% to 35%', low: 0.30, high: 0.35, mid: 0.325, icon: 'signal-high' },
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
      { value: 'underperforming', label: "We're not getting the results we should", icon: 'frown', tone: '#d97706' },
      { value: 'stagnated', label: 'It has stagnated or declined', icon: 'trending-down', tone: '#ea580c' },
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
    title: 'What is your average popup sign up rate?',
    // A slider over POPUP_STEPS (a rate in percent), with these two answers
    // under it. 10% is ESSENCE's sign-up rate target: at or above it counts
    // as in place (popupBand).
    slider: true,
    options: [
      { value: 'none', label: "We don't have a popup", icon: 'circle-off' },
      { value: NOT_SURE, label: "I'm not sure", secondary: true, icon: 'circle-help' },
    ],
  },
  campaigns: {
    title: 'How often do you send email campaigns?',
    options: [
      { value: '3-plus-week', label: '3+ per week', icon: 'zap' },
      { value: '1-2-week', label: '1-2 per week', icon: 'calendar' },
      { value: '2-3-month', label: '2-3 per month', icon: 'calendar-range' },
      { value: 'monthly-or-less', label: 'Once per month or less', icon: 'hourglass' },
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
    title: 'What would a successful next 90 days with Klaviyo look like for you?',
    options: [
      { value: 'retention-revenue', label: 'More revenue without increasing ad spend', icon: 'trending-up' },
      { value: 'repeat', label: 'More customers coming back to buy again', icon: 'repeat' },
      { value: 'reliable-team', label: 'A reliable team taking ownership of Klaviyo', icon: 'shield-check' },
      { value: 'brand-emails', label: 'Consistent, high-quality emails that reflect our brand', icon: 'palette' },
    ],
  },
  urgency: {
    title: 'How soon do you want this fixed?',
    options: [
      { value: 'asap', label: 'As soon as possible', icon: 'zap' },
      { value: '30-days', label: 'In the next 30 days', icon: 'calendar' },
      { value: 'quarter', label: 'This quarter', icon: 'calendar-range' },
      // Timing only: how they'd do it is the intent question.
      { value: 'no-timeline', label: 'No set timeline yet', icon: 'compass' },
    ],
  },
  // Commercial intent, kept apart from urgency: wanting results soon doesn't
  // mean wanting a specialist. Never treated as a commitment to buy.
  intent: {
    title: 'If we find meaningful opportunities in your Klaviyo setup, how would you ideally address them?',
    options: [
      { value: 'own', label: 'Have a specialist team manage Klaviyo', icon: 'shield-check' },
      { value: 'support', label: 'Bring in specialists to support our team', icon: 'users' },
      { value: 'internal', label: 'Improve it internally', icon: 'hammer' },
      { value: 'exploring', label: "I'm exploring my options", secondary: true, icon: 'compass' },
    ],
  },
};

// The intent answers that ask for specialist help.
export const SPECIALIST_INTENTS = ['own', 'support'];

export const QUESTION_IDS = Object.keys(QUESTIONS);

// The core flows Q4 asks about, in order.
export const CORE_FLOWS = QUESTIONS.flows.options.filter((option) => option.flow);
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const numberWord = (count) => NUMBER_WORDS[count] ?? String(count);
const CORE_FLOW_COUNT = numberWord(CORE_FLOWS.length);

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

export function formatRevenue(amount) {
  return `${formatUsd(amount)}${amount >= REVENUE_MAX ? '+' : ''}`;
}

// The popup slider's stops, as a sign-up rate in percent: under 1% (stored
// as 0.5), then 1% to 9%, then 10% or more (stored as 10).
export const POPUP_STEPS = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const POPUP_START = 5;

export function formatPopupRate(rate) {
  if (rate < 1) return '<1%';
  return rate >= POPUP_STEPS.at(-1) ? `${rate}%+` : `${rate}%`;
}

// The rate in a sentence: "Under 1%", "About 5%" or "10% or more".
export function popupRatePhrase(rate) {
  if (rate < 1) return 'Under 1%';
  return rate >= POPUP_STEPS.at(-1) ? `${rate}% or more` : `About ${rate}%`;
}

// Each slider question's stops, resting position (not an answer: nothing is
// selected until the slider is moved), readout and labels.
const SLIDERS = {
  revenue: {
    steps: REVENUE_STEPS,
    start: REVENUE_START,
    format: formatRevenue,
    // Shown in place of the amount until the slider is moved.
    placeholder: '$-',
    per: 'per month',
    ariaLabel: 'Average monthly online store revenue',
    label: (amount) => `${formatRevenue(amount)} a month`,
  },
  popup: {
    steps: POPUP_STEPS,
    start: POPUP_START,
    format: formatPopupRate,
    placeholder: '-%',
    per: 'sign up',
    ariaLabel: 'Share of people who see your popup and sign up',
    label: (rate) => popupRatePhrase(rate),
  },
};

export function isSlider(questionId) {
  return Boolean(QUESTIONS[questionId]?.slider);
}

export function sliderSpec(questionId) {
  return isSlider(questionId) ? SLIDERS[questionId] || null : null;
}

// The nearest stop to a value, or null if it isn't a usable number.
export function nearestSliderStep(questionId, amount) {
  const steps = sliderSpec(questionId)?.steps;
  const value = typeof amount === 'string' && amount.trim() !== '' ? Number(amount) : amount;
  if (!steps || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return steps.reduce((best, step) => (Math.abs(step - value) < Math.abs(best - value) ? step : best));
}

export function nearestRevenueStep(amount) {
  return nearestSliderStep('revenue', amount);
}

// The popup answer's band, which picks the report copy: 'under-3', '3-10' or
// '10-plus' for a rate, or the answer itself ('none', "I'm not sure", '').
export function popupBand(answer) {
  const value = normalizeAnswer('popup', answer);
  if (typeof value !== 'number') return value;
  if (value < 3) return 'under-3';
  return value < POPUP_STEPS.at(-1) ? '3-10' : '10-plus';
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
  if (isSlider(questionId) && !findOption(questionId, value)) return nearestSliderStep(questionId, value) ?? '';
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
  if (isSlider(questionId) && typeof value === 'number') return sliderSpec(questionId).label(value);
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
      // The top slider stop means "or more": the math uses it as the base.
      revenueIsExample: amount >= REVENUE_MAX,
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
  // One attribution label everywhere the scenario appears.
  per: 'Klaviyo-attributed revenue',
  currentLabel: 'Estimated current Klaviyo revenue',
  targetLabel: 'At our 35% client average',
  youLabel: 'You',
  averageLabel: 'Our client average',
  note: 'Illustration using your selected revenue and the midpoint of your Klaviyo share range, assuming unchanged total store revenue. This is an attributed-revenue comparison, not a forecast of incremental sales.',
  unknownNote: 'Illustration using your selected revenue, assuming unchanged total store revenue. Not a forecast of incremental sales.',
  atBenchmarkNext: [
    { icon: 'flask-conical', label: 'Incrementality' },
    { icon: 'dollar-sign', label: 'Profitability' },
    { icon: 'repeat', label: 'Repeat purchases' },
    { icon: 'zap', label: 'Execution efficiency' },
  ],
};

// "I'm not sure" on Q1: what 35% of their revenue would be. No gap is
// claimed: their current share is unknown.
export function unknownShareLine(opportunity) {
  return `Klaviyo-attributed revenue a month at our ${formatPercent(BENCHMARK_SHARE)} client average. We can check your current share together on the call.`;
}

// Under the headline figure: the range across their whole share band, so the
// midpoint basis is visible. "$30K to $50K a month across your 10% to 20%
// band", or "Up to $10K..." when the band reaches the average.
export function scenarioRangeLine(opportunity) {
  if (opportunity?.kind !== 'gap') return '';
  const { low, high } = opportunity.monthly;
  const band = opportunity.share.label.charAt(0).toLowerCase() + opportunity.share.label.slice(1);
  const amount = low !== null ? `$${formatCompact(low)} to $${formatCompact(high)}` : `Up to $${formatCompact(high)}`;
  return `${amount} a month across your ${band} band, ${formatPercent(opportunity.example.share, 1)} used as the midpoint.`;
}

// The small print under the scenario, with the $2M+ base named when it
// applies.
export function scenarioNote(opportunity) {
  if (!opportunity || opportunity.kind === 'at-benchmark') return '';
  const base = opportunity.revenue.amount >= REVENUE_MAX
    ? ` Calculated on ${formatUsd(REVENUE_MAX)} a month, the top of the slider, as an illustrative base.`
    : '';
  return `${opportunity.kind === 'gap' ? OPPORTUNITY_COPY.note : OPPORTUNITY_COPY.unknownNote}${base}`;
}

// Screen 4's headline: a reply to their Q3 answer, not a repeat of it, for
// each kind of opportunity. It never changes the numbers (revenueOpportunity
// ignores Q3), and never calls their performance good or bad.
export const OPPORTUNITY_HEADLINES = {
  gap: {
    happy: "It's working. It could be doing a lot more.",
    room: "You're right, there's room. Here's how much.",
    underperforming: "You're right to expect more. Here's how much more.",
    stagnated: "Here's what's waiting past the plateau.",
    unknown: "Here's what your Klaviyo could be adding.",
  },
  'unknown-share': {
    happy: "Here's a benchmark to hold that against.",
    room: "Here's what that room could be worth.",
    underperforming: "Here's what stronger results could look like.",
    stagnated: "Here's what a growing Klaviyo channel could look like.",
    unknown: "Here's a number to start from.",
  },
  'at-benchmark': {
    happy: "You're right to be happy. You're above our 35% client average.",
    room: "You're above our 35% client average. The room is in what comes next.",
    underperforming: "By share, you're above our 35% client average. The gap is elsewhere.",
    stagnated: "You're above our 35% client average. Keeping it there is the work.",
    unknown: "Good news: you're above our 35% client average.",
  },
};

export function opportunityHeadline(opportunity, perception) {
  const headlines = OPPORTUNITY_HEADLINES[opportunity?.kind];
  if (!headlines) return '';
  return headlines[perception] || headlines.unknown;
}

// Screen 4's figure and its subtitle, by kind. The figure is the monthly
// difference for a gap, and 35% of their revenue when their share is unknown.
export const OPPORTUNITY_FIGURE_COPY = {
  eyebrow: 'Your Estimate',
  unknownSubtitle: `Monthly Klaviyo-attributed revenue at our ${formatPercent(BENCHMARK_SHARE)} client average.`,
  disclosure: 'How we calculated this',
};

// "+$40,000" for a gap, "$70,000" when the share is unknown, '' at 35%+.
export function opportunityFigure(opportunity) {
  if (opportunity?.kind === 'gap') return `+${formatUsd(opportunity.example.monthly)}`;
  if (opportunity?.kind === 'unknown-share') return formatUsd(opportunity.potential);
  return '';
}

// What screen 4 keeps behind "How we calculated this": the range, the
// midpoint, the assumptions and what attribution means. [{ label, text }].
export function calculationDetails(opportunity) {
  if (!opportunity || opportunity.kind === 'at-benchmark') return [];
  const percent = formatPercent(BENCHMARK_SHARE);
  const isTop = opportunity.revenue.amount >= REVENUE_MAX;
  const revenue = `${formatUsd(opportunity.revenue.amount)} a month`;
  const assumptions = `Your total store revenue stays at ${revenue}.${isTop ? ' That is the top of the slider, used as an illustrative base.' : ''}`;
  const attribution = 'Klaviyo credits a sale to an email or SMS when someone buys within your attribution window after engaging with it. Some of those buyers would have bought anyway, so this is an estimate of attributed revenue, not guaranteed incremental sales.';

  if (opportunity.kind === 'unknown-share') {
    return [
      { label: 'The calculation', text: `${percent} of ${revenue}, our client average share of store revenue.` },
      { label: 'Your current share', text: "You weren't sure of it, so we haven't estimated a gap. We can check it together on the call." },
      { label: 'Assumptions', text: assumptions },
      { label: 'Attribution', text: attribution },
    ];
  }

  const { example } = opportunity;
  const band = opportunity.share.label.charAt(0).toLowerCase() + opportunity.share.label.slice(1);
  const { low, high } = opportunity.monthly;
  const range = low !== null ? `${formatUsd(low)} to ${formatUsd(high)}` : `Up to ${formatUsd(high)}`;
  return [
    { label: 'Range', text: `${range} a month across your ${band} band.` },
    { label: 'Midpoint', text: `We used ${formatPercent(example.share, 1)}, the middle of your band: about ${formatUsd(example.current)} a month now, against ${formatUsd(example.target)} at our ${percent} client average.` },
    { label: 'Assumptions', text: assumptions },
    { label: 'Attribution', text: attribution },
  ];
}

export const AT_BENCHMARK_LEAD = 'So the opportunity is in sustaining it. Worth checking next:';

// ── Screen 8: what they told us, and why it matters (Q4–Q6) ──────────────────
// One card per area. Every card has an observation (said: their answer back),
// why it matters, and a sensible next step, so two founders with different
// answers read different content. Some cards carry a visual:
//   bars    the popup comparison, per 1,000 popup impressions
//   flows   the one or two most relevant missing journeys, and why each matters
// status: strength (in place), average (room to grow), investigate (not sure)
// or gap. "In place" is about coverage, never a claim about performance.
// told: how the report repeats it.
//
// Popup sign-ups are measured against ESSENCE's 10% sign-up rate target
// (POPUP_TARGET).

export const MISSING_AREAS = [
  { id: 'flows', title: 'Flows', icon: 'workflow' },
  { id: 'popup', title: 'Popup sign-ups', icon: 'user-plus' },
  { id: 'campaigns', title: 'Campaigns', icon: 'send' },
];

// Why each core flow matters: the customer intent it answers.
export const FLOW_INSIGHTS = {
  welcome: 'Turns new subscribers into first-time customers by introducing the brand, products and reasons to buy.',
  'abandoned-checkout': 'Re-engages customers who showed strong purchase intent by starting checkout.',
  'abandoned-cart': 'Reminds customers who added items but did not check out, and answers their objections.',
  'site-abandonment': 'Re-engages known visitors who came back to the site but did not go further.',
  'browse-abandonment': 'Re-engages eligible visitors who viewed products but did not go further.',
  'post-purchase': 'Helps customers get value from their purchase and sets up the next order.',
  'win-back': 'Re-engages customers who have not returned within a period that fits your products.',
};

// The journeys that capture demonstrated purchase intent, and the ones that
// bring customers back.
const INTENT_FLOWS = ['abandoned-checkout', 'abandoned-cart', 'browse-abandonment', 'site-abandonment'];
const REPEAT_FLOWS = ['post-purchase', 'win-back'];

// The default order for missing flows: strongest demonstrated intent first.
// A goal moves its own journeys to the front (orderedMissingFlows).
const FLOW_PRIORITY = ['abandoned-checkout', 'abandoned-cart', 'welcome', 'browse-abandonment', 'post-purchase', 'win-back', 'site-abandonment'];
const GOAL_FLOWS = {
  repeat: REPEAT_FLOWS,
};

// Pairs that overlap: with one live, the other needs checking before it's
// built.
const FLOW_OVERLAPS = [
  ['abandoned-checkout', 'abandoned-cart'],
  ['browse-abandonment', 'site-abandonment'],
];

const flowLabel = (value) => CORE_FLOWS.find((flow) => flow.value === value)?.label || '';
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);

function joinLabels(labels) {
  if (labels.length <= 1) return labels[0] || '';
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
}

// The core flows they didn't tick, as values, most relevant first. Empty when
// they're not sure.
export function orderedMissingFlows(answers = {}) {
  const live = normalizeAnswer('flows', answers.flows);
  if (!live.length || live.includes(NOT_SURE)) return [];
  const front = GOAL_FLOWS[answers.outcome] || [];
  const order = [...front, ...FLOW_PRIORITY.filter((value) => !front.includes(value))];
  return order.filter((value) => !live.includes(value));
}

// The core flows they didn't tick, as labels, in the question's order.
export function missingFlows(answers = {}) {
  const missing = orderedMissingFlows(answers);
  return CORE_FLOWS.filter((flow) => missing.includes(flow.value)).map((flow) => flow.label);
}

// "Your abandoned cart flow may already cover some of this: check the overlap
// first." for each missing flow whose partner is live.
function overlapNote(answers) {
  const live = normalizeAnswer('flows', answers.flows);
  const notes = FLOW_OVERLAPS.flatMap(([a, b]) => {
    if (live.includes(a) && !live.includes(b)) return [flowLabel(a)];
    if (live.includes(b) && !live.includes(a)) return [flowLabel(b)];
    return [];
  });
  if (!notes.length) return '';
  return `Your live ${joinLabels(notes.map(lowerFirst))} ${notes.length > 1 ? 'flows' : 'flow'} may already cover some of this: check the overlap first.`;
}

function flowsVisual(missing) {
  return {
    type: 'flows',
    items: missing.slice(0, 2).map((value) => ({
      icon: CORE_FLOWS.find((flow) => flow.value === value).icon,
      label: flowLabel(value),
      why: FLOW_INSIGHTS[value],
    })),
  };
}

function flowsObservation(answers) {
  const live = normalizeAnswer('flows', answers.flows);
  if (!live.length) return null;
  if (live.includes(NOT_SURE)) {
    return {
      status: 'investigate',
      headline: "It's worth mapping which flows are live.",
      said: "You're not sure which flows are running.",
      why: 'Flows earn revenue without new sends, so knowing what runs today shows where the gaps are.',
      next: 'In Klaviyo, open Flows and filter by Live, then note each one’s recent revenue.',
      told: "You're not sure which flows are live.",
    };
  }
  const missing = orderedMissingFlows(answers);
  const missingLabels = missingFlows(answers);
  if (live.includes('none')) {
    const said = `None of the ${CORE_FLOW_COUNT} core flows are live.`;
    return {
      status: 'gap',
      headline: 'Shoppers who show intent get no automated follow-up.',
      said,
      visual: flowsVisual(missing),
      why: 'Each flow reaches customers at a different moment of intent, without anyone sending it by hand.',
      next: 'Start with the journeys that capture the most purchase intent, then add the others that fit your purchase cycle.',
      told: said,
    };
  }
  if (!missing.length) {
    const said = `All ${CORE_FLOW_COUNT} core flows are live.`;
    return {
      status: 'strength',
      headline: 'Coverage is in place. Performance is the next question.',
      said,
      why: 'Having a flow live shows coverage, not how well it converts or whether it still fits your customers.',
      next: 'Compare revenue per recipient, conversion, timing and segmentation, and test the biggest flows first.',
      told: said,
    };
  }
  const liveLabels = CORE_FLOWS.filter((flow) => live.includes(flow.value)).map((flow) => flow.label);
  const word = numberWord(missing.length);
  const count = missing.length === 1 ? 'One core journey isn’t' : `${word.charAt(0).toUpperCase()}${word.slice(1)} core journeys aren’t`;
  const rest = missing.length > 2 ? ` Also not live: ${joinLabels(missing.slice(2).map(flowLabel))}.` : '';
  return {
    status: 'gap',
    headline: `${count} live yet.`,
    said: listSentence('Live', liveLabels),
    visual: flowsVisual(missing),
    why: `Each one reaches customers at a moment of intent your other flows don’t cover.${rest}`,
    pageWhy: 'Each one reaches customers at a moment of intent your other flows don’t cover.',
    next: [overlapNote(answers), 'Prioritize the journeys that fit your purchase cycle and capture demonstrated intent.'].filter(Boolean).join(' '),
    told: listSentence('Not live yet', missingLabels),
  };
}

function listSentence(prefix, labels) {
  return `${prefix}: ${labels.join(', ')}.`;
}

// ESSENCE's popup sign-up rate target.
export const POPUP_TARGET = 0.10;

// The popup illustration: sign-ups per 1,000 popup impressions at 3% and at
// the 10% target.
export const POPUP_ILLUSTRATION = { impressions: 1_000, from: 0.03, to: POPUP_TARGET };

export function popupVisual() {
  const { impressions, from, to } = POPUP_ILLUSTRATION;
  const low = Math.round(impressions * from);
  const high = Math.round(impressions * to);
  return {
    type: 'bars',
    title: `For every ${impressions.toLocaleString('en-US')} popup impressions`,
    rows: [
      { label: `At ${formatPercent(from)}`, value: `${low} subscribers`, width: low / high },
      { label: `At ${formatPercent(to)}`, value: `${high} subscribers`, width: 1, accent: true },
    ],
    ariaLabel: `Sign-ups per ${impressions} popup impressions: ${low} at ${formatPercent(from)}, ${high} at ${formatPercent(to)}`,
    note: `That's about ${(high / low).toFixed(1)}x as many subscribers from the same number of popup impressions.`,
  };
}

const POPUP_OBSERVATIONS = {
  'under-3': {
    status: 'gap',
    headline: "You're losing out on a lot of your traffic.",
    visual: 'popup',
    why: 'More subscribers means more people entering your welcome flow, without needing more website traffic.',
    // No next step on this page.
    next: '',
  },
  '3-10': {
    status: 'average',
    headline: 'You could be retargeting more of your lost website visitors.',
    why: 'Every extra sign-up from the same traffic is another person in your welcome flow.',
    next: 'Test the offer, timing, design and targeting against your current popup.',
  },
  '10-plus': {
    status: 'strength',
    headline: 'Your popup is converting well. The next gains come after sign-up.',
    why: 'A strong sign-up rate only pays off if those subscribers engage and go on to buy.',
    next: 'Look at subscriber quality, welcome flow conversion and list engagement.',
  },
  none: {
    status: 'gap',
    headline: "Visitors who leave can't be educated over email.",
    said: "You don't have a popup.",
    why: "Without an onsite sign-up, visitors who aren't ready to buy can leave uncaptured, so fewer people reach your welcome flow.",
    next: 'Check whether another sign-up method (an embedded form, a quiz or a checkout opt-in) already does this job, then decide whether to add a popup.',
  },
  [NOT_SURE]: {
    status: 'investigate',
    headline: "It's worth checking your popup sign-up rate.",
    said: "You're not sure of your popup sign-up rate.",
    why: 'It shows how many visitors join your list, and so how many enter your welcome flow.',
    next: 'In Klaviyo, open Sign-up forms: each form shows its submit rate.',
  },
};

const REGULAR_CADENCE = {
  status: 'strength',
  headline: 'Your list hears from you regularly.',
  why: 'Cadence alone does not show performance: results depend on who gets each send and what it says.',
  next: 'Look at segmentation, content variety, frequency by audience, deliverability and revenue per recipient.',
};

const CAMPAIGN_OBSERVATIONS = {
  '3-plus-week': { ...REGULAR_CADENCE, said: 'You send 3 or more campaigns a week.' },
  // Regular, but under the 3 or 4 a week we aim for.
  '1-2-week': {
    status: 'average',
    headline: 'Your list could hear from you more often.',
    said: 'You send 1 or 2 campaigns a week.',
    why: 'At 3 or 4 a week, subscribers get more chances to discover products and come back to buy, from the list you already have.',
    next: 'Build up to 3 or 4 sends a week with a mix of value-led, educational and product emails, watching engagement and deliverability as you go.',
  },
  '2-3-month': {
    status: 'gap',
    headline: 'Your list is underutilized.',
    said: 'You send 2 or 3 campaigns a month.',
    why: 'Two or three campaigns a month gives you relatively few chances to educate customers, introduce products and encourage repeat purchases.',
    // No next step on this page.
    next: '',
  },
  'monthly-or-less': {
    status: 'gap',
    headline: 'Your list is underutilized.',
    said: 'You send campaigns once a month or less.',
    why: 'One campaign a month or fewer gives you very few chances to educate customers, introduce products and encourage repeat purchases.',
    // No next step on this page.
    next: '',
  },
  none: {
    status: 'gap',
    headline: "Your list isn't hearing from you.",
    said: "You don't send campaigns.",
    why: 'Without campaigns, subscribers only hear from you through flows, so there is no regular way to introduce products or bring customers back.',
    next: 'Start with a simple, planned calendar, then set cadence from engagement and deliverability.',
  },
  [NOT_SURE]: {
    status: 'investigate',
    headline: "It's worth checking how often campaigns go out.",
    said: "You're not sure how often campaigns go out.",
    why: 'Cadence shapes how many chances you have to bring customers back.',
    next: 'In Klaviyo, open Campaigns and count the sends over the last 30 days.',
  },
};

function areaObservation(id, answers) {
  if (id === 'flows') return flowsObservation(answers);
  if (id === 'popup') {
    const rate = normalizeAnswer('popup', answers.popup);
    const observation = POPUP_OBSERVATIONS[popupBand(rate)];
    if (!observation) return null;
    const said = observation.said || `${popupRatePhrase(rate)} of people who see your popup sign up.`;
    return { told: said, ...observation, said, visual: observation.visual === 'popup' ? popupVisual() : null };
  }
  const observation = CAMPAIGN_OBSERVATIONS[answers.campaigns];
  return observation ? { told: observation.said, ...observation } : null;
}

export const MISSING_COPY = {
  title: "Here's what you told us, and why it matters.",
  matureTitle: 'Your foundations look strong. Here’s where we’d look next.',
  // 'gap' covers more than absent: a low popup rate or rare campaigns are
  // there but behind, so the label names the priority, not a lack.
  statusLabels: { strength: 'In place', average: 'Room to grow', investigate: 'To check', gap: 'Priority' },
  nextLabel: 'Next step',
};

export function missingObservations(answers = {}) {
  const observations = MISSING_AREAS.map((area) => {
    const observation = areaObservation(area.id, answers);
    return observation ? { ...area, ...observation } : null;
  }).filter(Boolean);
  const mature = observations.length === MISSING_AREAS.length && observations.every((item) => item.status === 'strength');
  return { title: mature ? MISSING_COPY.matureTitle : MISSING_COPY.title, mature, observations };
}

// ── Screens 8a–8c: one page per area that needs attention ────────────────────
// Flows, popup and campaigns each get their own page when they are missing,
// have room to grow or weren't known: one point per page, led by a visual
// that shows what's missing head-on. Areas already in place get no page (the
// report still lists them); with all three in place, the single summary page
// ('missing') shows instead.
//
// The visuals are black-and-white line drawings, animated by
// klaviyo-assessment.css and rendered by assessment.mjs:
//   journey   every core flow at the customer moment it answers, live or not
//   dots      1,000 people as dots: who signs up now, and who else would at 10%
//   compare   under 10%: two grids of 100 people, their rate against 10%
//   calendar  four weeks of sends: what goes out now, and what 3 or 4 a week adds

// Whether an area gets its own page. Not answered yet counts as yes, so the
// step count only shrinks as the answers come in.
export function areaNeedsPage(areaId, answers = {}) {
  const observation = areaObservation(areaId, answers);
  return observation ? observation.status !== 'strength' : true;
}

// The answered areas that get a page, in order.
export function areaPages(answers = {}) {
  return MISSING_AREAS
    .filter((area) => areaObservation(area.id, answers) && areaNeedsPage(area.id, answers))
    .map((area) => area.id);
}

// The core flows in the order a customer meets them, with the moment each
// one answers.
export const JOURNEY = [
  { value: 'welcome', moment: 'Joins your list' },
  { value: 'site-abandonment', moment: 'Comes back to the site' },
  { value: 'browse-abandonment', moment: 'Views a product' },
  { value: 'abandoned-cart', moment: 'Adds to cart' },
  { value: 'abandoned-checkout', moment: 'Starts checkout' },
  { value: 'post-purchase', moment: 'Places an order' },
  { value: 'win-back', moment: 'Stops buying' },
];

export const JOURNEY_STATUS = { live: 'Email goes out', missing: 'Nothing sent', unknown: 'Not checked' };

// Every moment in the journey, live or missing. The two most relevant
// missing flows (the same order as the priorities) say why they matter.
export function journeyVisual(answers = {}) {
  const live = normalizeAnswer('flows', answers.flows);
  if (!live.length) return null;
  const unknown = live.includes(NOT_SURE);
  const missing = orderedMissingFlows(answers);
  const explained = missing.slice(0, 2);
  const total = JOURNEY.length;
  const steps = JOURNEY.map(({ value, moment }) => {
    const status = unknown ? 'unknown' : missing.includes(value) ? 'missing' : 'live';
    return {
      value,
      moment,
      label: flowLabel(value),
      status,
      why: explained.includes(value) ? FLOW_INSIGHTS[value] : '',
    };
  });
  const missingLabels = steps.filter((step) => step.status === 'missing').map((step) => step.label);
  return {
    type: 'journey',
    total,
    missing: unknown ? null : missing.length,
    figure: unknown ? `${total}` : `${missing.length} of ${total}`,
    caption: unknown ? 'customer moments to check for a follow-up' : 'customer moments get no follow-up',
    steps,
    ariaLabel: unknown
      ? `The ${total} customer moments a core flow answers. It's not known which are live.`
      : `${missing.length} of ${total} customer moments get no follow-up: ${joinLabels(missingLabels)}.`,
  };
}

// The popup grid: 1,000 people, sign-ups now and the extra ones at the 10%
// target.
export const POPUP_GRID = { people: 1_000, columns: 40 };

// Under 10% (the "under 3%" and "room to grow" bands): two grids side by
// side, their rate against the 10% sign-up rate ESSENCE aims for, so the gap
// reads head-on. The numbers are per 10,000 people who see the popup; each
// grid draws 100 dots, so a dot stands for 100 people. Under 1% shows no
// dots and "<100" (short enough for the big number on a phone).
export const POPUP_COMPARE = { audience: 10_000, people: 100, columns: 10 };

export function popupCompareVisual(rate) {
  const { audience, people, columns } = POPUP_COMPARE;
  const now = rate < 1 ? 0 : Math.round(people * rate / 100);
  const target = Math.round(people * POPUP_TARGET);
  const nowCount = Math.round(audience * rate / 100);
  const targetCount = Math.round(audience * POPUP_TARGET);
  const count = (value) => value.toLocaleString('en-US');
  const nowLabel = rate < 1 ? 'under 1%' : `about ${rate}%`;
  return {
    type: 'compare',
    people,
    columns,
    title: `Every ${count(audience)} people who see your popup`,
    grids: [
      { label: `You now, ${nowLabel}`, signups: now, extra: 0, count: rate < 1 ? `<${count(audience / 100)}` : count(nowCount) },
      { label: `At ${formatPercent(POPUP_TARGET)}, our target`, signups: target, extra: target - now, target: true, count: count(targetCount) },
    ],
    ariaLabel: rate < 1
      ? `Of every ${count(audience)} people who see your popup, fewer than ${count(audience / 100)} sign up now. At ${formatPercent(POPUP_TARGET)}, ${count(targetCount)} would.`
      : `Of every ${count(audience)} people who see your popup, about ${count(nowCount)} sign up now. At ${formatPercent(POPUP_TARGET)}, ${count(targetCount)} would.`,
  };
}

export function popupDotsVisual(answers = {}) {
  const rate = normalizeAnswer('popup', answers.popup);
  const band = popupBand(rate);
  if (band === 'under-3' || band === '3-10') return popupCompareVisual(rate);
  const { people } = POPUP_GRID;
  const low = Math.round(people * POPUP_ILLUSTRATION.from);
  const high = Math.round(people * POPUP_ILLUSTRATION.to);
  const at = (share) => formatPercent(share);
  const cases = {
    none: {
      title: `Every ${people.toLocaleString('en-US')} people who visit your site`,
      filled: 0,
      missed: high,
      filledLabel: 'None join through a popup now',
      missedLabel: `Up to ${high} could join at a ${at(POPUP_ILLUSTRATION.to)} sign-up rate`,
    },
    [NOT_SURE]: {
      title: `Every ${people.toLocaleString('en-US')} people who see a popup`,
      filled: low,
      missed: high - low,
      filledLabel: `${low} sign up at ${at(POPUP_ILLUSTRATION.from)}`,
      missedLabel: `${high - low} more at ${at(POPUP_ILLUSTRATION.to)}. Your rate decides which`,
    },
  };
  const item = cases[band];
  if (!item) return null;
  return {
    type: 'dots',
    people,
    columns: POPUP_GRID.columns,
    ...item,
    legend: [
      { kind: 'filled', label: item.filledLabel },
      { kind: 'missed', label: item.missedLabel },
      { kind: 'rest', label: 'Leave without signing up' },
    ],
    ariaLabel: `${item.title}: ${item.filledLabel.toLowerCase()}; ${item.missedLabel.toLowerCase()}.`,
  };
}

// The campaign calendar: four weeks, Monday first, at the 3 or 4 sends a week
// we aim for (4, 3, 4, 3). The days change from week to week, so it reads
// like a real calendar rather than a fixed slot (Monday = 0). The labels say
// "3 or 4 a week", never the month's total.
export const CAMPAIGN_CALENDAR = { weeks: 4, sendDays: [[0, 2, 4, 5], [1, 3, 6], [0, 2, 3, 5], [1, 4, 6]] };

const CAMPAIGN_TARGET = '3 or 4 a week';

// Their sends now, as days of the four weeks (0 = the first Monday), picked
// by hand from the send days so they fall irregularly among the suggested
// ones rather than in a spaced-out pattern.
const CAMPAIGN_SENDS = {
  '1-2-week': { sentDays: [0, 4, 10, 13, 14, 17, 22, 27], sentLabel: '1 or 2 sends a week now', missedLabel: `More at ${CAMPAIGN_TARGET}` },
  '2-3-month': { sentDays: [4, 10, 19], sentLabel: '2 or 3 sends a month now', missedLabel: `More at ${CAMPAIGN_TARGET}` },
  'monthly-or-less': { sentDays: [16], sentLabel: 'One send a month or less now', missedLabel: `More at ${CAMPAIGN_TARGET}` },
  none: { sentDays: [], sentLabel: 'No campaigns now', missedLabel: `Sends at ${CAMPAIGN_TARGET}` },
  [NOT_SURE]: { sentDays: [], unknown: true, sentLabel: 'How many go out now?', missedLabel: `Sends at ${CAMPAIGN_TARGET}` },
};

export function calendarVisual(answers = {}) {
  const item = CAMPAIGN_SENDS[answers.campaigns];
  if (!item) return null;
  const { weeks, sendDays } = CAMPAIGN_CALENDAR;
  const slots = [];
  for (let week = 0; week < weeks; week += 1) sendDays[week].forEach((day) => slots.push(week * 7 + day));
  const sent = item.sentDays;
  const days = Array.from({ length: weeks * 7 }, (_, index) => {
    if (sent.includes(index)) return 'sent';
    if (slots.includes(index)) return item.unknown ? 'unknown' : 'missed';
    return 'empty';
  });
  return {
    type: 'calendar',
    weekdays: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
    days,
    // Not sure: the 3-or-4-a-week days only, as question marks.
    legend: item.unknown
      ? [{ kind: 'unknown', label: `${item.missedLabel}. ${item.sentLabel}.` }]
      : [{ kind: 'sent', label: item.sentLabel }, { kind: 'missed', label: item.missedLabel }],
    ariaLabel: item.unknown
      ? `Four weeks of campaigns: ${item.missedLabel}. It's not known how many go out now.`
      : `Four weeks of campaigns: ${item.sentLabel.toLowerCase()}; ${item.missedLabel.toLowerCase()}.`,
  };
}

const AREA_VISUALS = { flows: journeyVisual, popup: popupDotsVisual, campaigns: calendarVisual };

// One area's page: its observation, its visual, and where it sits among the
// pages shown (index of total).
export function missingAreaPage(screenId, answers = {}) {
  const areaId = AREA_SCREENS[screenId];
  const area = MISSING_AREAS.find((item) => item.id === areaId);
  const observation = area ? areaObservation(areaId, answers) : null;
  if (!observation || observation.status === 'strength') return null;
  const pages = areaPages(answers);
  return {
    ...area,
    ...observation,
    // The journey shows every missing flow, so the page drops the card's
    // "Also not live" line.
    why: observation.pageWhy || observation.why,
    visual: AREA_VISUALS[areaId](answers),
    index: pages.indexOf(areaId) + 1,
    total: pages.length,
  };
}

// ── Screen 11: the execution bottleneck (Q7–Q8) ──────────────────────────────
// The headline answers the bottleneck. Under it, only the "We handle" and
// "You" cards: no other sections. Visual types are rendered by assessment.mjs:
//   steps   icons in a row joined by a line. you: true marks the brand's step.
//   tiles   a row of labelled icons, with an optional title.
//   split   who does what: one panel per side.

// Screen 11: who does what. The same for every owner.
export const DIVISION_OF_WORK = {
  type: 'split',
  groups: [
    {
      title: 'We handle',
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
  // \n is a line break in the headline.
  time: { title: 'Get your time back.\nStay in control.' },
  expertise: { title: "You shouldn't need to become a Klaviyo expert." },
  execution: { title: 'From plan to live, without the chaos.' },
  partner: { title: 'Reliable delivery, every single month.' },
  prioritize: { title: 'We plan and execute.\nYou just sign off.' },
  nothing: { title: 'A strong position. Specialists can add capacity.' },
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
  // No proof on this screen: it read as out of place. Proof stays in the report.
  return { title: bottleneck.title, visuals: [DIVISION_OF_WORK] };
}

// ── The report (all 11 answers) ──────────────────────────────────────────────

const OUTCOME_HEADLINES = {
  'retention-revenue': 'Build a stronger retention revenue channel',
  repeat: 'Get more customers buying again',
  'reliable-team': 'Put a reliable team in charge of Klaviyo',
  'brand-emails': 'Send consistent, on-brand emails',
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

// ── Priorities ──
// Each priority is a concrete starting point tied to one answer (basis: the
// question it comes from). The stated goal only changes their relative
// weight: it is never a priority itself, so "Grow retention revenue" can't
// be the first recommendation. They are hypotheses to validate on the call,
// never findings from an account audit, and never carry their own revenue
// figure (that would double count the 35% scenario).
//
// Every answer to Q4, Q5 and Q6 yields one candidate, so there are always at
// least three. Uncertain answers yield "check" priorities, and mature answers
// "review and improve" ones, never a rebuild.

const CAPACITY_BOTTLENECKS = ['time', 'execution'];

const campaignLabel = (answers) => lowerFirst(CAMPAIGN_OBSERVATIONS[answers.campaigns].said.replace(/^You send /, '').replace(/\.$/, ''));

function flowCandidate(answers) {
  const live = normalizeAnswer('flows', answers.flows);
  if (!live.length) return null;
  if (live.includes(NOT_SURE)) {
    return {
      key: 'inventory', weight: 40, basis: 'flows', group: 'flows',
      title: 'Map which flows are live',
      detail: "You weren't sure which flows are running. Check live flows and their recent revenue before deciding what to build.",
    };
  }
  if (live.includes('none')) {
    return {
      key: 'coreFlows', weight: 70, basis: 'flows', group: 'flows',
      title: 'Build the core journeys, highest intent first',
      detail: 'You told us no core flows are live. Start with welcome and abandoned checkout, then add the journeys that fit your purchase cycle.',
    };
  }
  const missing = orderedMissingFlows(answers);
  if (!missing.length) {
    return {
      key: 'tune', weight: 30, basis: 'flows', group: 'flows',
      title: 'Review and improve your live flows',
      detail: `All ${CORE_FLOW_COUNT} core flows are live. Compare revenue per recipient, conversion, timing and segmentation, and test the biggest flows first.`,
    };
  }

  // The lead flow sets the theme; the others follow in the same priority.
  const lead = missing[0];
  const theme = INTENT_FLOWS.includes(lead) ? INTENT_FLOWS : REPEAT_FLOWS.includes(lead) ? REPEAT_FLOWS : ['welcome'];
  const themed = missing.filter((value) => theme.includes(value));
  const others = missing.filter((value) => !theme.includes(value));
  const named = joinLabels(themed.map((value) => lowerFirst(flowLabel(value))));
  const verb = themed.length > 1 ? "aren't" : "isn't";
  const then = others.length ? ` Also review the other missing journeys: ${joinLabels(others.map((value) => lowerFirst(flowLabel(value))))}.` : '';

  let title;
  let detail;
  if (theme === INTENT_FLOWS) {
    const overlap = overlapNote(answers);
    title = 'Review and build high-intent abandonment journeys';
    const start = overlap ? `${overlap.replace(/\.$/, '')}, then prioritize` : 'Prioritize';
    detail = `You told us ${named} ${verb} live. ${start} the journeys that capture demonstrated purchase intent.${then}`;
  } else if (theme === REPEAT_FLOWS) {
    title = themed.length > 1 ? 'Build post-purchase and win-back journeys' : `Build a ${lowerFirst(flowLabel(lead))} journey`;
    detail = `You told us ${named} ${verb} live. These are the journeys that bring customers back for the next order.${then}`;
  } else {
    title = 'Build a welcome journey for new subscribers';
    detail = `You told us your welcome flow isn't live. It's how new subscribers become first-time customers.${then}`;
  }
  const weight = theme === INTENT_FLOWS ? 60 : theme === REPEAT_FLOWS ? 50 : 58;
  return { key: 'missingFlows', weight, basis: 'flows', group: 'flows', theme: theme === INTENT_FLOWS ? 'intent' : theme === REPEAT_FLOWS ? 'repeat' : 'welcome', title, detail };
}

const POPUP_CANDIDATES = {
  'under-3': {
    key: 'popupLift', weight: 45,
    title: 'Improve subscriber acquisition',
    detail: (rate) => `Your reported popup sign-up rate is ${popupRatePhrase(rate).toLowerCase()}, so examine the offer, targeting, timing and design.`,
  },
  none: {
    key: 'popupAdd', weight: 46,
    title: 'Review how visitors join your list',
    detail: "You don't have a popup. Check whether another sign-up method does this job, and whether a popup should be added.",
  },
  [NOT_SURE]: {
    key: 'popupCheck', weight: 26,
    title: 'Check your popup sign-up rate',
    detail: "You weren't sure of the rate. It shows how many visitors reach your welcome flow, so it's worth confirming first.",
  },
  '3-10': {
    key: 'popupTest', weight: 20,
    title: 'Test your popup offer and timing',
    detail: (rate) => `You reported a sign-up rate of about ${rate}%. Our target is 10%. Test the offer, timing, design and targeting against your current popup.`,
  },
  '10-plus': {
    key: 'welcomeConversion', weight: 15,
    title: 'Turn strong sign-ups into first orders',
    detail: 'Your popup converts well. Check subscriber quality and how well your welcome flow converts them.',
  },
};

function campaignCandidate(answers) {
  switch (answers.campaigns) {
    case '2-3-month':
    case 'monthly-or-less':
      return {
        key: 'campaignCalendar', weight: 44,
        title: 'Establish a sustainable campaign calendar',
        detail: CAPACITY_BOTTLENECKS.includes(answers.bottleneck)
          ? `You send ${campaignLabel(answers)} and told us capacity is limited. Agree what ESSENCE would take ownership of and set an evidence-led delivery schedule.`
          : `You send ${campaignLabel(answers)}. Review engagement and deliverability, then set an evidence-led cadence.`,
      };
    case 'none':
      return {
        key: 'campaignStart', weight: 46,
        title: 'Start a planned campaign calendar',
        detail: "You don't send campaigns. Start with a simple calendar of value-led, educational and product emails, then set cadence from engagement.",
      };
    case NOT_SURE:
      return {
        key: 'campaignCheck', weight: 25,
        title: 'Check your campaign cadence',
        detail: "You weren't sure how often campaigns go out. Count the last 30 days of sends and their engagement before changing anything.",
      };
    case '1-2-week':
      return {
        key: 'campaignFrequency', weight: 30,
        title: 'Build up to 3 or 4 campaigns a week',
        detail: `You send ${campaignLabel(answers)}. Add sends with a mix of value-led, educational and product emails, watching engagement and deliverability as you go.`,
      };
    case '3-plus-week':
      return {
        key: 'campaignRefine', weight: 18,
        title: 'Make each campaign work harder',
        detail: `You send ${campaignLabel(answers)}. Look at segmentation, content variety, frequency by audience and revenue per recipient.`,
      };
    default:
      return null;
  }
}

function bottleneckCandidate(answers) {
  const obstacle = obstacleLabel(answers);
  if (!obstacle) return null;
  const said = `You said: “${obstacle}”.`;
  if (answers.bottleneck === 'partner') {
    return { key: 'review', weight: 38, title: 'Get an independent review', detail: `${said} Review current work and agree success measures before deciding on any transition.` };
  }
  if (answers.bottleneck === 'prioritize') {
    return { key: 'roadmap', weight: 33, title: 'Rank what to do first', detail: `${said} Order the opportunities by impact, evidence and effort.` };
  }
  return { key: 'handover', weight: 35, title: 'Agree what a specialist team takes on', detail: `${said} Decide which work ESSENCE would own, and how approvals would work.` };
}

// How the 90-day goal shifts the weights.
function goalBoost(candidate, outcome) {
  const { key, theme } = candidate;
  const isFlowBuild = key === 'missingFlows' || key === 'coreFlows';
  const isCampaign = key.startsWith('campaign');
  const isTeam = ['handover', 'review', 'roadmap'].includes(key);
  switch (outcome) {
    case 'retention-revenue':
      return isFlowBuild ? 15 : key === 'tune' ? 10 : 0;
    case 'repeat':
      if (key === 'missingFlows') return theme === 'repeat' ? 20 : 5;
      return isCampaign || key === 'tune' ? 10 : 0;
    case 'reliable-team':
      return isTeam ? 40 : 0;
    // Consistent, on-brand emails: the campaign calendar first.
    case 'brand-emails':
      return isCampaign ? 20 : key === 'tune' ? 8 : 0;
    default:
      return 0;
  }
}

// The icon beside each priority in the report's compact list. Flow builds
// take theirs from the journeys they name.
const PRIORITY_ICONS = {
  inventory: 'search',
  coreFlows: 'workflow',
  tune: 'chart-column',
  popupLift: 'user-plus',
  popupAdd: 'user-plus',
  popupCheck: 'eye',
  popupTest: 'flask-conical',
  welcomeConversion: 'shopping-bag',
  campaignCalendar: 'calendar-range',
  campaignStart: 'calendar-plus',
  campaignFrequency: 'calendar-range',
  campaignCheck: 'calendar',
  campaignRefine: 'send',
  review: 'shield-check',
  roadmap: 'list-checks',
  handover: 'users',
};

const FLOW_THEME_ICONS = { intent: 'shopping-cart', repeat: 'repeat', welcome: 'mail' };

function priorityIcon(item) {
  return (item.key === 'missingFlows' && FLOW_THEME_ICONS[item.theme]) || PRIORITY_ICONS[item.key] || 'circle-check';
}

// Every candidate priority, heaviest first.
function priorityCandidates(answers = {}) {
  const rate = normalizeAnswer('popup', answers.popup);
  const popup = POPUP_CANDIDATES[popupBand(rate)];
  const candidates = [
    flowCandidate(answers),
    popup ? { ...popup, detail: typeof popup.detail === 'function' ? popup.detail(rate) : popup.detail, basis: 'popup' } : null,
    (() => { const item = campaignCandidate(answers); return item ? { ...item, basis: 'campaigns' } : null; })(),
    (() => { const item = bottleneckCandidate(answers); return item ? { ...item, basis: 'bottleneck' } : null; })(),
  ].filter(Boolean);
  return candidates
    .map((item, index) => ({ item, index, score: item.weight + goalBoost(item, answers.outcome) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ item }) => ({ key: item.key, title: item.title, detail: item.detail, basis: item.basis, icon: priorityIcon(item) }));
}

// Up to three ranked priorities, each tied to an answer.
export function reportPriorities(answers = {}) {
  return priorityCandidates(answers).slice(0, 3);
}

// The obstacle as they saw it on Q8, worded for whoever owns Klaviyo.
export function obstacleLabel(answers = {}) {
  if (!answers.bottleneck || answers.bottleneck === 'nothing') return '';
  return optionLabel('bottleneck', answers.bottleneck, answers);
}

// ── The invitation ──
// What they'll leave the call with, in the invitation itself, before the
// button. A complimentary, no-obligation strategy discussion: it never
// promises account access, a full audit, a free rebuild or a written
// roadmap.
export const SESSION_DELIVERABLES = [
  { icon: 'target', label: 'Review the biggest revenue opportunities in your current setup' },
  { icon: 'list-checks', label: 'Establish which two changes are worth prioritizing' },
  { icon: 'hammer', label: "Outline what we'd focus on during the initial audit and structure buildout" },
];

// One line on how the call helps with their obstacle, or, with no obstacle,
// with how they'd like to work.
const BOTTLENECK_PITCH = {
  time: 'Short on time? See how we’d take Klaviyo execution off your plate.',
  execution: 'See how we’d turn your priorities into live work, on schedule.',
  expertise: 'Specialist Klaviyo knowledge, without building it in-house.',
  partner: 'An independent view of your setup, and what a transition could look like.',
  prioritize: 'We’ll help you rank what to do first.',
};

const INTENT_PITCH = {
  own: 'See what it looks like when specialists own Klaviyo for you.',
  support: 'See how specialists could support your marketing team.',
  internal: 'What your team can implement, and where specialists would speed it up.',
  exploring: 'No commitment: your options and where to start.',
};

export function sessionPitch(answers = {}) {
  return BOTTLENECK_PITCH[answers.bottleneck] || INTENT_PITCH[answers.intent] || '';
}

// The agenda line for how they'd like to work.
const INTENT_AGENDA = {
  own: 'What a specialist team managing Klaviyo would cover',
  support: 'How specialists would support your marketing team',
  internal: 'What your team can implement first',
  exploring: 'Your options, with no commitment',
};

export const REPORT_COPY = {
  kicker: 'Your Klaviyo Revenue Opportunity Report',
  opportunityTitle: 'Your opportunity',
  firstFixTitle: 'What we’d investigate first',
  toldTitle: "What you've told us",
  workingTitle: "What's already in place",
  otherFixesTitle: 'Then',
  // The short call proposition at the end of the report. Its lead line is
  // the report's pitch (sessionPitch), personal to their obstacle or how
  // they'd like to work.
  callTitle: 'Your next step',
  callMeta: `${SESSION_MINUTES}-minute call. Free, no obligation.`,
  callFallback: 'We’ll go through your numbers and agree where to start.',
};

// The report's booking button, from the opportunity: "Review my $40K Klaviyo
// opportunity" with the same figure as the scenario above it. It opens the
// booking screen.
export function bookingCta(opportunity) {
  if (!opportunity) return SESSION_COPY.cta;
  if (opportunity.kind === 'unknown-share') return 'Find my Klaviyo revenue opportunity';
  if (opportunity.kind === 'at-benchmark') return 'Review my next Klaviyo growth opportunities';
  return `Review my $${formatCompact(Math.round(opportunity.example.monthly))} Klaviyo opportunity`;
}

// Qualification, for analytics only: everyone can book from the same panel.
//   primary        $100k+ a month and wants specialist help
//   discretionary  $100k+ doing it themselves, or $50k to $100k wanting help
//   nurture        everyone else: the report, and a softer follow-up
// A real gate only comes in if low-fit bookings take up real capacity.
export function leadTier(answers = {}) {
  const revenue = revenueAmount(answers) ?? 0;
  const specialist = SPECIALIST_INTENTS.includes(answers.intent);
  if (revenue >= BOOKING_REVENUE_CUTOFF) return specialist ? 'primary' : 'discretionary';
  if (revenue >= DISCRETIONARY_REVENUE_FLOOR && specialist) return 'discretionary';
  return 'nurture';
}

// The older two-way label, kept for analytics continuity: "book" for the
// primary tier, "soft" for everyone else.
export function bookingRoute(answers = {}) {
  return leadTier(answers) === 'primary' ? 'book' : 'soft';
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
    deliverables: SESSION_DELIVERABLES,
    pitch: sessionPitch(answers),
    cta: bookingCta(opportunity),
    outcome: optionLabel('outcome', answers.outcome),
    obstacle,
    intent: answers.intent,
    tier: leadTier(answers),
    route: bookingRoute(answers),
  };
}

// Everything the sales team needs about one assessment, for the answers
// endpoint: the answers as the founder saw them, the scenario, the ranked
// priorities and the qualification. Self-reported, never verified account
// data. Null until there's enough to say anything.
export function assessmentSnapshot(answers = {}) {
  const given = Object.fromEntries(QUESTION_IDS.filter((id) => isValidAnswer(id, answers[id])).map((id) => [id, normalizeAnswer(id, answers[id])]));
  if (!Object.keys(given).length) return null;
  const opportunity = revenueOpportunity(given);
  const scenario = opportunity && {
    kind: opportunity.kind,
    revenue: opportunity.revenue.amount,
    revenueIsBase: opportunity.revenue.amount >= REVENUE_MAX,
    share: opportunity.share.label,
    ...(opportunity.kind === 'gap' ? {
      shareMidpoint: opportunity.example.share,
      currentMonthly: Math.round(opportunity.example.current),
      targetMonthly: Math.round(opportunity.example.target),
      gapMonthly: Math.round(opportunity.example.monthly),
      gapAnnual: Math.round(opportunity.example.annual),
      gapMonthlyLow: opportunity.monthly.low === null ? null : Math.round(opportunity.monthly.low),
      gapMonthlyHigh: Math.round(opportunity.monthly.high),
    } : {}),
    ...(opportunity.kind === 'unknown-share' ? { atAverageMonthly: Math.round(opportunity.potential) } : {}),
  };
  const complete = QUESTION_IDS.every((id) => isAnswerAllowed(id, given[id], given));
  return {
    summary: answerSummary(given),
    scenario: scenario || null,
    priorities: complete ? reportPriorities(given).map(({ key, title, basis }) => ({ key, title, basis })) : [],
    owner: given.owner || null,
    bottleneck: obstacleLabel(given) || given.bottleneck || null,
    outcome: given.outcome || null,
    urgency: given.urgency || null,
    intent: given.intent || null,
    tier: revenueAmount(given) === null ? null : leadTier(given),
    route: revenueAmount(given) === null ? null : bookingRoute(given),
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
  title: "Let's turn your revenue opportunity into a Klaviyo growth plan.",
  meta: `${SESSION_MINUTES} minutes with a retention specialist`,
  offer: 'Complimentary and no obligation. No account access needed: if your Klaviyo dashboard is handy, we can check the numbers together on a screen share.',
  cta: 'Book my revenue opportunity session',
  bookTitle: 'Pick a time that works for you',
  pickTime: 'Pick a time',
  addDetails: 'Add Contact Info',
  detailsTitle: 'Your details',
  leadNotYou: 'Not you?',
  leadRejected: 'Add your details to finish booking.',
  email: 'jacques@essenceretention.com',
};

export function leadLine(lead) {
  return `Booking for ${lead.firstName} at ${lead.domain}.`;
}

// The agenda for the confirmation: the stated goal, the obstacle, the first
// two priorities and how they'd like to work.
export function sessionAgenda(report) {
  if (!report) return [];
  const items = [{ label: 'Your goal', text: report.outcome }];
  if (report.obstacle) items.push({ label: 'Your obstacle', text: report.obstacle });
  report.priorities.slice(0, 2).forEach((priority) => items.push({ label: 'Priority', text: priority.title }));
  if (INTENT_AGENDA[report.intent]) items.push({ label: 'How you’d like to work', text: INTENT_AGENDA[report.intent] });
  return items;
}

export const BOOKED_COPY = {
  calendar: 'Add it to your calendar now, so it doesn’t get lost.',
  prep: 'If they’re easy to find, have your recent Klaviyo and Shopify figures handy. Nothing else to prepare.',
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

// Whether a screen is part of this founder's flow at all. The email screen
// is skipped for a known lead. Each area page shows when its area needs
// attention (or isn't answered yet); the summary page only when all three
// areas are answered and in place.
export function isScreenShown(screenId, { answers = {}, knownLead = false } = {}) {
  if (screenId === 'email') return !knownLead;
  if (AREA_SCREENS[screenId]) return areaNeedsPage(AREA_SCREENS[screenId], answers);
  if (screenId === 'missing') return MISSING_AREAS.every((area) => !areaNeedsPage(area.id, answers));
  return true;
}

// Whether a screen can be shown, given what has been answered so far. Used on
// load (a stored step or a URL hash) and for the browser back/forward buttons.
// A screen needs every question before it; the confirmation needs a booking.
export function canEnter(screenId, { answers = {}, knownLead = false, booked = false } = {}) {
  const index = SCREEN_IDS.indexOf(screenId);
  if (index < 0) return false;
  if (screenId === 'booked') return booked;
  const before = SCREEN_IDS.slice(0, index).filter((id) => QUESTIONS[id]);
  if (!before.every((id) => isAnswerAllowed(id, answers[id], answers))) return false;
  return isScreenShown(screenId, { answers, knownLead });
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
    if (!isScreenShown(id, context)) continue;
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

// The counted steps for these answers: every screen shown up to the report,
// without the email screen. Area pages not answered yet are counted, so the
// total only goes down as answers come in.
function countedScreens(context = {}) {
  return SCREEN_IDS.filter((id) => !UNCOUNTED_SCREENS.includes(id) && isScreenShown(id, context));
}

export function assessmentScreenCount(context = {}) {
  return countedScreens(context).length;
}

// The most steps anyone sees: all three area pages.
export const ASSESSMENT_SCREEN_COUNT = assessmentScreenCount();

// The step number shown in the bar (1 to assessmentScreenCount), or 0 for
// the email, booking and confirmation screens.
export function stepNumber(screenId, context = {}) {
  return countedScreens(context).indexOf(screenId) + 1;
}

// Progress through the assessment, 0 to 1. The email screen sits just before
// the report; booking and the confirmation show a full bar.
export function progressFor(screenId, context = {}) {
  if (screenId === 'book' || screenId === 'booked') return 1;
  const count = assessmentScreenCount(context);
  if (screenId === 'email') return (count - 0.5) / count;
  const step = stepNumber(screenId, context);
  return step ? step / count : 0;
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
  MISSING_AREAS.forEach((area) => icons.push(area.icon));
  [...OPPORTUNITY_COPY.atBenchmarkNext, ...SESSION_DELIVERABLES].forEach((item) => icons.push(item.icon));
  icons.push(...Object.values(PRIORITY_ICONS), ...Object.values(FLOW_THEME_ICONS), 'circle-check');
  icons.push(SHARE_HELP.icon, 'chevron-down', 'clock', 'calendar-plus', 'play');
  return [...new Set(icons)];
}
