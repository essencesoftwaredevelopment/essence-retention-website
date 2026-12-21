// Copy and rules for the Klaviyo growth assessment (/klaviyo-assessment).
//
// Everything a founder reads in the flow lives here, along with the rules that
// pick it: which screens can be entered, the revenue opportunity math, the
// observations, priorities and report, and who is invited to book. The flow
// engine (assessment.mjs) only renders what this module returns.
//
// This module has no DOM or analytics imports, so the tests can load it in
// Node.
//
// The journey follows the 21 December 2026 brief: 3 questions + value,
// 3 questions + value, 2 questions + value, 2 questions + the report.
// Proof: Angel Ruche may be named on this page only (not the homepage).

// ── Screens, in order ────────────────────────────────────────────────────────

export const SCREENS = [
  { id: 'share', kind: 'question' },
  { id: 'revenue', kind: 'question' },
  { id: 'perception', kind: 'question' },
  { id: 'opportunity', kind: 'value' },
  { id: 'flows', kind: 'question' },
  { id: 'testing', kind: 'question' },
  { id: 'decisions', kind: 'question' },
  { id: 'process', kind: 'value' },
  { id: 'owner', kind: 'question' },
  { id: 'bottleneck', kind: 'question' },
  { id: 'execution', kind: 'value' },
  { id: 'outcome', kind: 'question' },
  { id: 'path', kind: 'question' },
  { id: 'report', kind: 'report' },
  { id: 'details', kind: 'details' },
  { id: 'schedule', kind: 'schedule' },
  { id: 'booked', kind: 'booked' },
];

export const SCREEN_IDS = SCREENS.map((screen) => screen.id);

// The assessment is the first 14 screens. Booking comes after.
export const ASSESSMENT_SCREEN_COUNT = 14;

// ESSENCE's average Klaviyo-attributed share of store revenue across clients,
// as confirmed by Jacques for this page.
export const BENCHMARK_SHARE = 0.35;

export const SESSION_MINUTES = 30;

// ── Questions ────────────────────────────────────────────────────────────────
// icon: a Lucide icon name from icons.mjs, shown beside the answer.
// secondary: an honest "not sure" style answer, shown lighter and last.
// A question with multiple: true would take several answers (isMultiple).
// None does: every question is single choice and a tap moves on.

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
    ],
  },
  revenue: {
    title: "What's your average monthly online store revenue?",
    help: 'US dollars, approximate.',
    // A slider over REVENUE_STEPS; the answer is the amount in dollars.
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
    title: 'How developed are your automated email flows?',
    options: [
      { value: 'none', label: 'We have 0 active flows', icon: 'circle-off' },
      { value: 'basic', label: 'We have a few basic flows (1-3)', icon: 'mail' },
      { value: 'most', label: 'We have most essential flows (4-5)', icon: 'workflow' },
      { value: 'comprehensive', label: 'We have comprehensive, tailored journeys (6+)', icon: 'git-branch' },
      { value: 'unknown', label: "I'm not sure what's live", secondary: true, icon: 'circle-help' },
    ],
  },
  testing: {
    title: 'When did you last test and optimize your flows?',
    options: [
      { value: '30-days', label: 'Within the last 30 days', icon: 'zap' },
      { value: '90-days', label: 'Within the last 90 days', icon: 'calendar' },
      { value: 'over-3-months', label: 'More than three months ago', icon: 'calendar-range' },
      { value: 'rarely', label: 'We rarely test our flows', icon: 'hourglass' },
      // Treated as "not sure": it cannot tell a never apart from an unknown.
      { value: 'unknown', label: "Never, or I'm not sure", secondary: true, icon: 'circle-help' },
    ],
  },
  decisions: {
    title: 'How do you decide what to improve in Klaviyo?',
    options: [
      { value: 'data-driven', label: 'A clear, data-driven strategy', icon: 'chart-column' },
      { value: 'no-roadmap', label: 'We review results, but have no roadmap', icon: 'search' },
      { value: 'intuition', label: 'We go with what we think will work', icon: 'lightbulb' },
      { value: 'reactive', label: 'We fix things when problems come up', icon: 'wrench' },
      { value: 'nobody', label: "Nobody's consistently looking", icon: 'user-x' },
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
  path: {
    title: "What's the ideal way to get there?",
    options: [
      { value: 'managed', label: 'A specialist team manages Klaviyo', icon: 'shield-check' },
      { value: 'support', label: 'Specialists support our team', icon: 'user-plus' },
      { value: 'restructure', label: 'Specialists restructure our setup', icon: 'wrench' },
      { value: 'internal', label: 'We improve it internally', icon: 'house' },
      { value: 'exploring', label: "I'm just exploring my options", icon: 'compass' },
    ],
  },
};

export const QUESTION_IDS = Object.keys(QUESTIONS);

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

// Q1 has no "not sure" answer: "I'm not sure" opens a short looping screen
// recording of where Klaviyo shows the share, and they then pick a band.
// Converted from a screen-recording GIF; the poster is the frame that
// points at the percentage, and is all that shows with reduced motion.
export const SHARE_HELP = {
  label: "I'm not sure",
  icon: 'circle-help',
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
export const REVENUE_DEFAULT = 50_000;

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

// The stored form of an answer: a list of known values, in the order they
// were picked, for multiple-choice questions, and one known value (or '') for
// the others.
export function normalizeAnswer(questionId, value) {
  if (isSlider(questionId) && !findOption(questionId, value)) return nearestRevenueStep(value) ?? '';
  if (isMultiple(questionId)) {
    const values = (Array.isArray(value) ? value : [value]).filter((item) => findOption(questionId, item));
    return [...new Set(values)];
  }
  return findOption(questionId, value) ? value : '';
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

export function optionLabel(questionId, value, answers = {}) {
  if (isSlider(questionId) && typeof value === 'number') return `${formatRevenue(value)} a month`;
  return questionOptions(questionId, answers).find((option) => option.value === value)?.label
    || findOption(questionId, value)?.label || '';
}

// ── Formatting ───────────────────────────────────────────────────────────────

export function formatUsd(amount) {
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

// Thousands as K and millions as M, to one decimal: 500, 2.5K, 12K, 1.2M.
// Used only for screen 4's big monthly range.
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

// One short line under the screen 4 headline, from Q3.
export const PERCEPTION_LEAD = {
  happy: "You're happy with performance. This is a comparison, not a diagnosis.",
  room: 'At your scale, even a small gap can matter.',
  underperforming: "You're correct that it's not doing as well as it could.",
  unknown: "Not sure how it's doing? This gives you a baseline to compare against.",
};

export const AT_BENCHMARK_LEAD = 'So the opportunity is in sustaining it. Worth checking next:';

// ── Screen 8: the current process (Q4–Q6) ────────────────────────────────────
// status: strength, investigate (uncertain) or gap (acknowledged by the
// founder). said: the short echo on the card. told: how the report repeats
// it. next: the practical step.

export const PROCESS_AREAS = [
  { id: 'flows', title: 'Flow coverage', icon: 'workflow' },
  { id: 'testing', title: 'Testing', icon: 'flask-conical' },
  { id: 'decisions', title: 'Priorities', icon: 'list-checks' },
];

export const PROCESS_OBSERVATIONS = {
  flows: {
    basic: { status: 'gap', said: 'A few basic flows', told: 'You have a few basic flows.', next: 'Prioritize the lifecycle journeys your customers need most.' },
    most: { status: 'strength', said: 'Most essential flows', told: 'You have most essential flows live.', next: 'Look for missed lifecycle moments and compare revenue per recipient.' },
    comprehensive: { status: 'strength', said: 'Comprehensive journeys', told: 'You run comprehensive, tailored journeys.', next: 'Tune entry rules, relevance and timing rather than rebuilding.' },
    none: { status: 'gap', said: 'No active flows', told: 'You have no active flows.', next: 'Start with welcome, cart, post-purchase and repeat-purchase journeys.' },
    unknown: { status: 'investigate', said: "Not sure what's live", told: "You're not sure which flows are live.", next: 'Start with an inventory of live flows and their activity.' },
  },
  testing: {
    '30-days': { status: 'strength', said: 'Tested in the last 30 days', told: 'You tested your flows in the last 30 days.', next: 'Keep the rhythm, and judge results against volume.' },
    '90-days': { status: 'strength', said: 'Tested in the last 90 days', told: 'You tested your flows in the last 90 days.', next: 'Plan the next test from what the last one showed.' },
    'over-3-months': { status: 'gap', said: 'Over three months ago', told: "Your flows haven't been tested in over three months.", next: 'Set a testing cadence that fits your volume.' },
    rarely: { status: 'gap', said: 'Rarely tested', told: 'You rarely test your flows.', next: 'Set a testing cadence that fits your volume.' },
    unknown: { status: 'investigate', said: 'Not sure', told: "You're not sure when flows were last tested.", next: 'Find out what was tested, and what changed.' },
  },
  decisions: {
    'data-driven': { status: 'strength', said: 'Data-driven strategy', told: 'You have a clear, data-driven strategy.', next: 'Check that priorities and resources still line up.' },
    'no-roadmap': { status: 'gap', said: 'Reviewed, no roadmap', told: 'You review results, but have no clear roadmap.', next: 'Rank opportunities by impact, evidence and effort.' },
    intuition: { status: 'gap', said: 'What we think will work', told: 'Improvements are based on what you think will work.', next: 'Use structured reporting to decide what to test.' },
    reactive: { status: 'gap', said: 'Fixed when problems arise', told: 'Improvements happen when problems come up.', next: 'Move to a regular prioritization and testing rhythm.' },
    nobody: { status: 'gap', said: 'Nobody looking consistently', told: "Nobody's consistently looking for improvements.", next: 'Give it an owner and a regular review rhythm.' },
  },
};

export const PROCESS_COPY = {
  title: "Having Klaviyo set up isn't the same as growing it.",
  matureTitle: 'Your foundations look strong. Here’s where we’d look next.',
  statusLabels: { strength: 'Working', investigate: 'Worth checking', gap: 'Opportunity' },
};

export function processObservations(answers = {}) {
  const observations = PROCESS_AREAS.map((area) => {
    const observation = PROCESS_OBSERVATIONS[area.id][answers[area.id]];
    return observation ? { ...area, ...observation } : null;
  }).filter(Boolean);
  const mature = observations.length === PROCESS_AREAS.length && observations.every((item) => item.status === 'strength');
  return { title: mature ? PROCESS_COPY.matureTitle : PROCESS_COPY.title, mature, observations };
}

// ── Screen 11: the execution bottleneck (Q7–Q8) ──────────────────────────────
// The headline answers the bottleneck. The main visual shows the working
// model for the current owner; the bottleneck adds one example. Visual types
// are rendered by assessment.mjs:
//   steps   icons in a row joined by a line. you: true marks the brand's step.
//   tiles   a row of labelled icons, with an optional title.
//   split   who does what: one panel per side.
//   merge   several icons joining into one.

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

// Proof: Angel Ruche for $100k+ (and undisclosed revenue), Linear Bar below
// $100k. Angel Ruche may be named on this page only.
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

export function proofFor(answers = {}) {
  const amount = revenueAmount(answers);
  return amount !== null && amount < 100_000 ? PROOF.linear : PROOF.angelRuche;
}

export function executionScreen(answers = {}) {
  const bottleneck = BOTTLENECKS[answers.bottleneck];
  if (!answers.owner || !bottleneck) return null;
  const visuals = [DIVISION_OF_WORK];
  if (bottleneck.example) visuals.push(bottleneck.example);
  return { title: bottleneck.title, visuals, proof: proofFor(answers) };
}

// ── Screen 14: the report (all 10 answers) ───────────────────────────────────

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

const BOTTLENECK_TOLD = {
  time: 'Time is the main obstacle.',
  expertise: 'Specialist expertise is the main gap.',
  execution: 'Execution is the main obstacle.',
  partner: "Your current team or agency isn't delivering.",
  prioritize: "You're unsure what to prioritize.",
};

const PARTNER_TOLD = {
  'in-house': "Your team isn't delivering the results you need.",
  agency: "Your agency isn't delivering.",
  freelancer: "Your freelancer isn't delivering.",
};

// Each priority links a stated problem to an action and what it supports.
// They are hypotheses until real account data is reviewed, and never carry
// their own revenue figure: that would double count the 35% scenario.
const PRIORITIES = {
  coverage: { title: 'Fill the lifecycle gaps', detail: 'Validate which high-intent journeys are missing, to win more first and repeat orders.' },
  inventory: { title: "Map what's live", detail: 'Inventory live flows and their activity before deciding what to change.' },
  tune: { title: 'Tune the flows you have', detail: 'Refine entry rules, timing and relevance, to lift revenue per recipient.' },
  cadence: { title: 'Set a testing cadence', detail: 'An evidence-based testing rhythm, to keep improving efficiency.' },
  testAudit: { title: "Check what's been tested", detail: 'Find out what was tested and what changed, before planning the next test.' },
  roadmap: { title: 'Build a ranked roadmap', detail: 'Order opportunities by impact, evidence and effort.' },
  handover: { title: 'Agree what to hand over', detail: 'Decide which work a specialist team takes on, to ease the execution load.' },
  review: { title: 'Get an independent review', detail: 'Review current work and agree success measures before any transition.' },
  repeat: { title: 'Grow repeat purchases', detail: 'Post-purchase, replenishment and win-back journeys, to bring customers back.' },
  profitability: { title: 'Protect margin', detail: 'Segment offers by behavior, so discounts go where they change a decision.' },
  listValue: { title: 'Get more from your list', detail: 'Segment by engagement and lifecycle stage, so each send fits who gets it.' },
  nextTests: { title: 'Plan the next tests', detail: 'Your process is solid: choose the next experiments by expected impact.' },
};

const OUTCOME_PRIORITY = {
  repeat: 'repeat',
  profitability: 'profitability',
  'list-value': 'listValue',
  'reliable-team': 'handover',
};

// Up to three priorities: the stated 90-day outcome first, then the gaps the
// founder reported (Q4–Q6), then the bottleneck (Q8), then tuning what works.
export function reportPriorities(answers = {}) {
  const keys = [];
  if (OUTCOME_PRIORITY[answers.outcome]) keys.push(OUTCOME_PRIORITY[answers.outcome]);
  if (answers.flows === 'basic' || answers.flows === 'none') keys.push('coverage');
  if (answers.flows === 'unknown') keys.push('inventory');
  if (answers.testing === 'over-3-months' || answers.testing === 'rarely') keys.push('cadence');
  if (answers.testing === 'unknown') keys.push('testAudit');
  if (PROCESS_OBSERVATIONS.decisions[answers.decisions]?.status === 'gap') keys.push('roadmap');
  if (answers.bottleneck === 'partner') keys.push('review');
  if (answers.bottleneck === 'prioritize') keys.push('roadmap');
  if (['time', 'expertise', 'execution'].includes(answers.bottleneck)) keys.push('handover');
  if (answers.flows === 'most' || answers.flows === 'comprehensive') keys.push('tune');
  if (new Set(keys).size < 2) keys.push('nextTests');
  return [...new Set(keys)].slice(0, 3).map((key) => ({ key, ...PRIORITIES[key] }));
}

export const PATH_SUPPORT = {
  managed: { title: 'Done-for-you management', detail: 'We run strategy, copy, design, builds and reporting. You approve before anything is sent.', specialist: true },
  support: { title: 'Specialists alongside your team', detail: 'We take on the execution your team lacks time for. Direction and approval stay with you.', specialist: true },
  restructure: { title: 'Restructure and improve', detail: "We audit what exists, keep what's working and rebuild only what's limiting results.", specialist: true },
  internal: { title: 'Your next step', detail: 'Start with the first priority above, and review the results every month.', specialist: false },
  exploring: { title: 'When you’re ready', detail: 'Keep this report. The priorities above are a solid place to start.', specialist: false },
};

export const NINETY_DAYS = [
  { icon: 'search', label: 'Validate the data' },
  { icon: 'list-checks', label: 'Plan the priorities' },
  { icon: 'trending-up', label: 'Execute and optimize' },
];

export const REPORT_COPY = {
  kicker: 'Your Klaviyo Revenue Opportunity Report',
  opportunityTitle: 'Your opportunity',
  toldTitle: "What you've told us",
  workingTitle: "What's working",
  prioritiesTitle: 'What we’d change first',
  helpTitle: 'How we could help',
  ninetyTitle: 'Your next 90 days',
  ninetyNote: 'Execution depends on your account and an agreed scope.',
};

// Everyone can book. The route only changes how the invitation looks:
//   "book": the main invitation, for $100k+ brands that want specialist help.
//   "soft": the same booking, presented more quietly, for everyone else.
export function bookingRoute(answers = {}) {
  const established = (revenueAmount(answers) ?? 0) >= 100_000;
  return established && PATH_SUPPORT[answers.path]?.specialist ? 'book' : 'soft';
}

export function buildReport(answers = {}) {
  if (!QUESTION_IDS.every((id) => isValidAnswer(id, answers[id]))) return null;

  const told = [PERCEPTION_TOLD[answers.perception]];
  const working = [];
  for (const area of PROCESS_AREAS) {
    const observation = PROCESS_OBSERVATIONS[area.id][answers[area.id]];
    (observation.status === 'strength' ? working : told).push(observation.told);
  }
  const bottleneckTold = answers.bottleneck === 'partner' && PARTNER_TOLD[answers.owner]
    ? PARTNER_TOLD[answers.owner]
    : BOTTLENECK_TOLD[answers.bottleneck];
  if (bottleneckTold) told.push(bottleneckTold);
  if (answers.bottleneck === 'nothing') working.push('No major obstacle right now.');

  const support = PATH_SUPPORT[answers.path];
  return {
    headline: `${OUTCOME_HEADLINES[answers.outcome]} ${OWNER_SUFFIX[answers.owner]}`,
    opportunity: revenueOpportunity(answers),
    told: told.slice(0, 4),
    working,
    priorities: reportPriorities(answers),
    support,
    proof: support.specialist ? proofFor(answers) : null,
    outcome: optionLabel('outcome', answers.outcome),
    obstacle: answers.bottleneck === 'nothing' ? '' : optionLabel('bottleneck', answers.bottleneck, answers),
    route: bookingRoute(answers),
  };
}

// ── Booking ──────────────────────────────────────────────────────────────────

export const SESSION_COPY = {
  kicker: 'Klaviyo Revenue Opportunity Session',
  title: "Let's turn your priorities into a Klaviyo growth plan.",
  meta: `${SESSION_MINUTES} minutes with a retention specialist`,
  cta: 'Book my revenue opportunity session',
  email: 'jacques@essenceretention.com',
};

// The agenda for the session panel and the confirmation: the stated outcome,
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

// Whether a screen can be shown, given what has been answered so far. Used on
// load (a stored step or a URL hash) and for the browser back/forward buttons.
// A screen needs every question before it; the schedule needs contact details
// too, and the confirmation a booking.
export function canEnter(screenId, { answers = {}, contactComplete = false, booked = false } = {}) {
  const index = SCREEN_IDS.indexOf(screenId);
  if (index < 0) return false;
  if (screenId === 'booked') return booked;
  const before = SCREEN_IDS.slice(0, index).filter((id) => QUESTIONS[id]);
  if (!before.every((id) => isAnswerAllowed(id, answers[id], answers))) return false;
  if (screenId === 'schedule') return contactComplete;
  return true;
}

// The furthest screen that can be entered: where a returning visitor resumes.
export function furthestScreen(context) {
  let furthest = SCREEN_IDS[0];
  for (const id of SCREEN_IDS) {
    if (canEnter(id, context)) furthest = id;
  }
  return furthest;
}

export function previousScreen(screenId) {
  const index = SCREEN_IDS.indexOf(screenId);
  return index > 0 ? SCREEN_IDS[index - 1] : null;
}

export function nextScreen(screenId) {
  const index = SCREEN_IDS.indexOf(screenId);
  return index >= 0 && index < SCREEN_IDS.length - 1 ? SCREEN_IDS[index + 1] : null;
}

// Progress through the 14 assessment screens, 0 to 1. Booking screens show a
// full bar.
export function progressFor(screenId) {
  const index = SCREEN_IDS.indexOf(screenId);
  if (index < 0) return 0;
  return Math.min(1, (index + 1) / ASSESSMENT_SCREEN_COUNT);
}

// Every icon the flow uses, for the tests.
export function allIcons() {
  const icons = [];
  const fromVisual = (visual) => {
    if (!visual) return;
    for (const item of visual.items || []) icons.push(item.icon);
    for (const group of visual.groups || []) for (const item of group.items) icons.push(item.icon);
    for (const item of visual.inputs || []) icons.push(item.icon);
    if (visual.output) icons.push(visual.output.icon);
  };
  for (const question of Object.values(QUESTIONS)) for (const option of question.options) icons.push(option.icon);
  fromVisual(DIVISION_OF_WORK);
  Object.values(BOTTLENECKS).forEach((bottleneck) => fromVisual(bottleneck.example));
  PROCESS_AREAS.forEach((area) => icons.push(area.icon));
  [...OPPORTUNITY_COPY.atBenchmarkNext, ...NINETY_DAYS].forEach((item) => icons.push(item.icon));
  icons.push(SHARE_HELP.icon, 'chevron-down');
  return [...new Set(icons)];
}
