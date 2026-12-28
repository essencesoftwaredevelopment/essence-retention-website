// Flow engine for the Klaviyo growth assessment (/klaviyo-assessment).
//
// The page has two modes:
//   landing: the hero, the start button and the proof below it.
//   flow:    one screen at a time, with progress, back and exit.
//
// Copy and rules come from content.mjs. Calendly calls go through
// booking-api.mjs; the lead lookup and the answers endpoint through
// leads-api.mjs. Answers persist in sessionStorage, so going back, exiting or
// reloading keeps them. Each screen gets a URL hash and a history entry, so
// the browser back button moves through the flow too.
//
// Booking has its own screen after the report: open times and details
// together. Picking a date or time updates only the parts that change
// (updateBooking) rather than re-rendering the screen.
//
// Styling hooks: body[data-ka-mode], body[data-ka-screen],
// #ka-screen[data-ka-direction="forward|back"], .is-selected on options and
// --ka-progress (0 to 1) on #ka-progress.

import posthog from 'posthog-js';
import {
  AREA_SCREENS,
  ASSESSMENT_VERSION,
  AT_BENCHMARK_LEAD,
  BOOKED_COPY,
  BENCHMARK_SHARE,
  EMAIL_COPY,
  JOURNEY_STATUS,
  MISSING_COPY,
  OPPORTUNITY_COPY,
  OPPORTUNITY_FIGURE_COPY,
  QUESTIONS,
  QUESTION_IDS,
  REPORT_COPY,
  SCREEN_IDS,
  SESSION_COPY,
  SHARE_HELP,
  answerSummary,
  assessmentScreenCount,
  assessmentSnapshot,
  bookingRoute,
  buildReport,
  calculationDetails,
  calendarFileUrl,
  canEnter,
  executionScreen,
  formatCompact,
  formatPercent,
  formatRevenue,
  formatUsd,
  furthestScreen,
  googleCalendarUrl,
  isAnswerAllowed,
  isEstablished,
  isMultiple,
  isSlider,
  sliderSpec,
  isValidAnswer,
  leadLine,
  leadTier,
  missingAreaPage,
  missingObservations,
  nextScreen,
  normalizeAnswer,
  opportunityFigure,
  opportunityHeadline,
  optionLabel,
  previousScreen,
  progressFor,
  questionOptions,
  revenueAmount,
  revenueOpportunity,
  sessionAgenda,
  stepNumber,
  toggleMultiple,
  unknownShareLine,
} from './content.mjs';
import {
  bookSlot,
  clearAvailabilityCache,
  fetchAvailability,
  isTestBooking,
} from './booking-api.mjs';
import {
  answersPayload,
  isLeadCode,
  leadCodeFromSearch,
  lookupLead,
  sendAnswers,
} from './leads-api.mjs';
import { renderIcon } from './icons.mjs';

// posthog-init.mjs awaits its recorder before calling posthog.init. Importing
// it here resolves once that has finished, so events wait for PostHog without
// holding up the flow. It is the same module instance the page already loads.
const analyticsReady = import('../posthog-init.mjs').catch(() => null);

// Storage is keyed by version: answers saved by an older version of the
// questions are dropped.
const STORAGE_PREFIX = 'essence-klaviyo-assessment';
const STORAGE_KEY = `${STORAGE_PREFIX}-${ASSESSMENT_VERSION}`;
const ADVANCE_DELAY_MS = 280;
const INTENT_WINDOW_MS = 800;
const DAYS_SHOWN = 14;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const landing = document.getElementById('ka-landing');
const flow = document.getElementById('ka-flow');
const screenRoot = document.getElementById('ka-screen');
const flowBody = document.getElementById('ka-flow-body');
const footer = document.getElementById('ka-footer');
const footerInner = document.getElementById('ka-footer-inner');
const backButton = document.getElementById('ka-back');
const exitButton = document.getElementById('ka-exit');
const progress = document.getElementById('ka-progress');
const stepCount = document.getElementById('ka-step-count');
const startButtons = Array.from(document.querySelectorAll('[data-ka-start]'));

const emptyLead = () => ({ code: null, status: 'none', firstName: '', domain: '' });

const state = {
  mode: 'landing',
  screen: SCREEN_IDS[0],
  answers: Object.fromEntries(QUESTION_IDS.map((id) => [id, ''])),
  // The work email from the email screen, if they gave one.
  email: '',
  contact: { firstName: '', email: '', website: '', phone: '' },
  // A lead link. status: none, pending (looking up), found (phone-only
  // booking) or rejected (the booking endpoint refused the code: ask for
  // details).
  lead: emptyLead(),
  sessionId: '',
  booked: null,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York',
  schedule: { status: 'idle', slots: [], date: '', iso: '', error: '', submitting: false, askedForDetails: false },
  bookingStarted: false,
  advanceTimer: 0,
  revealObserver: null,
  lastIntentAt: 0,
  completedTracked: false,
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function track(event, properties = {}) {
  const payload = { assessment_version: ASSESSMENT_VERSION, has_lead: state.lead.status === 'found', ...properties };
  analyticsReady.then(() => {
    try {
      posthog.capture(event, payload);
    } catch {
      // Analytics must never break the flow.
    }
  });
}

function identify(email, traits = {}) {
  analyticsReady.then(() => {
    try {
      posthog.identify(email, { email, ...traits });
    } catch {
      // Ignore analytics failures.
    }
  });
}

function knownLead() {
  return state.lead.status === 'found';
}

function context() {
  return { answers: state.answers, knownLead: knownLead(), booked: Boolean(state.booked) };
}

// Only the answers given so far, in their stored form.
function givenAnswers() {
  return Object.fromEntries(QUESTION_IDS
    .filter((id) => isValidAnswer(id, state.answers[id]))
    .map((id) => [id, normalizeAnswer(id, state.answers[id])]));
}

function newSessionId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

// The one place progress is recorded: PostHog as assessment_<event>, and the
// answers endpoint (once it is switched on in leads-api.mjs) with every answer
// so far, the scenario, priorities and qualification (assessmentSnapshot).
// event: started, answered, completed, email_added, booking_started,
// booking_failed or booked. Test sessions (?test=true) are flagged.
function record(event, properties = {}) {
  if (!state.sessionId) {
    state.sessionId = newSessionId();
    persist();
  }
  track(`assessment_${event}`, properties);
  sendAnswers(answersPayload({
    sessionId: state.sessionId,
    lead: state.lead.code,
    version: ASSESSMENT_VERSION,
    event,
    screen: state.mode === 'flow' ? state.screen : 'landing',
    answers: givenAnswers(),
    email: knownLead() ? null : (state.email || state.contact.email || null),
    snapshot: assessmentSnapshot(state.answers),
    details: properties,
    test: isTestBooking(),
  }));
}

function persist() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
      screen: state.screen,
      answers: state.answers,
      email: state.email,
      contact: state.contact,
      lead: state.lead,
      sessionId: state.sessionId,
      booked: state.booked,
    }));
  } catch {
    // Private mode or storage full: the flow still works for this page view.
  }
}

// The screen named in the URL hash, if it is one of the flow's screens.
function hashScreen() {
  const id = window.location.hash.slice(1);
  return SCREEN_IDS.includes(id) ? id : null;
}

function dropOldVersions() {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key && key.startsWith(STORAGE_PREFIX) && key !== STORAGE_KEY) sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore unavailable storage.
  }
}

function restore() {
  dropOldVersions();
  // Test mode (?test=true) starts fresh when the page loads without a screen
  // in the hash: drop stored answers, contact details and any test booking.
  // A refresh on a screen (#flows) keeps everything, as outside test mode.
  if (isTestBooking() && !hashScreen()) {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore unavailable storage.
    }
    return;
  }
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}');
    QUESTION_IDS.forEach((id) => {
      if (isValidAnswer(id, stored.answers?.[id])) state.answers[id] = normalizeAnswer(id, stored.answers[id]);
    });
    Object.keys(state.contact).forEach((field) => {
      if (typeof stored.contact?.[field] === 'string') state.contact[field] = stored.contact[field];
    });
    if (typeof stored.email === 'string') state.email = stored.email;
    if (stored.lead && isLeadCode(stored.lead.code)) {
      state.lead = {
        code: stored.lead.code,
        status: ['found', 'rejected', 'none'].includes(stored.lead.status) ? stored.lead.status : 'none',
        firstName: String(stored.lead.firstName || ''),
        domain: String(stored.lead.domain || ''),
      };
    }
    if (typeof stored.sessionId === 'string' && stored.sessionId) state.sessionId = stored.sessionId;
    state.booked = stored.booked && stored.booked.iso ? stored.booked : null;
    if (typeof stored.screen === 'string') state.screen = stored.screen;
  } catch {
    // Ignore unreadable storage.
  }
}

// ── Lead links ───────────────────────────────────────────────────────────────
// /klaviyo-assessment?lead=<code>. The code stays in the URL and in storage,
// so it survives refresh, back and exit. The lookup runs in the background
// and never blocks the quiz: until it answers, and whenever it fails, the
// visitor is treated as having no lead.

function setLeadInUrl(code) {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set('lead', code);
  else url.searchParams.delete('lead');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

async function startLeadLookup() {
  const fromUrl = leadCodeFromSearch(window.location.search);
  if (fromUrl && fromUrl !== state.lead.code) state.lead = { ...emptyLead(), code: fromUrl };
  if (!state.lead.code) return;
  if (!fromUrl) setLeadInUrl(state.lead.code);
  // Already known from this session, or already refused by the booking.
  if (state.lead.status === 'found' || state.lead.status === 'rejected') return;

  const code = state.lead.code;
  state.lead.status = 'pending';
  const found = await lookupLead(code);
  if (state.lead.code !== code) return;
  state.lead = found ? { code, status: 'found', ...found } : { ...emptyLead(), code };
  persist();
  track('assessment_lead_lookup', { found: Boolean(found) });
  if (state.mode === 'flow' && state.screen === 'book') {
    updateBookingFields();
    updateFooterCta();
  }
}

// "Not you?" on a forwarded link: forget the lead and ask for their details.
function clearLead() {
  track('assessment_lead_cleared');
  state.lead = emptyLead();
  setLeadInUrl(null);
  persist();
  updateBookingFields();
  updateFooterCta();
  screenRoot.querySelector('#ka-firstName')?.focus();
}

// Phone-only booking: the lookup worked and the booking hasn't refused it.
function leadBooking() {
  return state.lead.status === 'found';
}

function hasProgress() {
  return QUESTION_IDS.some((id) => isValidAnswer(id, state.answers[id])) || Boolean(state.booked);
}

function resumeScreen() {
  if (state.booked) return 'booked';
  return canEnter(state.screen, context()) ? state.screen : furthestScreen(context());
}

function formatShortDay(date) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: state.timezone, weekday: 'short', month: 'short', day: 'numeric',
  }).format(date);
}

function formatTime(date, timeZone = state.timezone) {
  return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(date);
}

function dayKey(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: state.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

function timezoneName(timeZone = state.timezone) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
    .formatToParts(new Date())
    .find((item) => item.type === 'timeZoneName');
  return part ? `${timeZone.replace(/_/g, ' ')} (${part.value})` : timeZone;
}

// ── Navigation ───────────────────────────────────────────────────────────────

function show(requested, { push = true, direction = 'forward' } = {}) {
  window.clearTimeout(state.advanceTimer);
  const target = state.booked ? 'booked' : (canEnter(requested, context()) ? requested : furthestScreen(context()));
  const previous = state.mode === 'flow' ? state.screen : 'landing';

  state.mode = 'flow';
  state.screen = target;
  persist();

  const url = `${window.location.pathname}${window.location.search}#${target}`;
  if (push && previous !== target) {
    window.history.pushState({ ka: target, prev: previous }, '', url);
  } else {
    window.history.replaceState({ ka: target, prev: window.history.state?.prev || null }, '', url);
  }

  render({ direction });
}

function showLanding({ push = true } = {}) {
  window.clearTimeout(state.advanceTimer);
  const url = `${window.location.pathname}${window.location.search}`;
  if (push && state.mode !== 'landing') {
    window.history.pushState({ ka: 'landing', prev: state.screen }, '', url);
  } else {
    window.history.replaceState({ ka: 'landing', prev: null }, '', url);
  }
  state.mode = 'landing';
  render();
  queueStickyCta();
}

function advance() {
  const next = nextScreen(state.screen, context());
  if (next) show(next);
}

function goBack() {
  if (state.screen === 'booked') return;
  const previous = previousScreen(state.screen, context()) || 'landing';
  track('assessment_back', { from_step: state.screen, to_step: previous });

  // If the last history entry is the previous screen, use it, so the browser
  // history and the flow stay in step. Otherwise go there directly.
  if (window.history.state?.prev === previous) {
    window.history.back();
    return;
  }
  if (previous === 'landing') {
    showLanding({ push: false });
  } else {
    show(previous, { push: false, direction: 'back' });
  }
}

window.addEventListener('popstate', (event) => {
  const target = event.state?.ka || window.location.hash.slice(1);
  if (!target || target === 'landing') {
    state.mode = 'landing';
    render();
    return;
  }
  const direction = SCREEN_IDS.indexOf(target) < SCREEN_IDS.indexOf(state.screen) ? 'back' : 'forward';
  show(target, { push: false, direction });
});

// ── Rendering ────────────────────────────────────────────────────────────────

function render({ direction = 'forward', focus = true } = {}) {
  document.body.dataset.kaMode = state.mode;
  document.body.dataset.kaScreen = state.mode === 'flow' ? state.screen : 'landing';
  landing.hidden = state.mode !== 'landing';
  flow.hidden = state.mode !== 'flow';
  syncStartButtons();

  if (state.mode !== 'flow') return;

  const value = progressFor(state.screen, context());
  progress.style.setProperty('--ka-progress', String(value));
  progress.setAttribute('aria-valuenow', String(Math.round(value * 100)));
  // The step's position, which depends on how many "what's missing" pages
  // these answers get. Sent to analytics; shown as "12 / 16" in test mode
  // (?test=true) only.
  const index = stepNumber(state.screen, context());
  const showCount = isTestBooking() && Boolean(index);
  stepCount.hidden = !showCount;
  stepCount.textContent = showCount ? `${index} / ${assessmentScreenCount(context())}` : '';
  backButton.hidden = state.screen === 'booked';

  screenRoot.dataset.kaDirection = direction;
  // Entrance animation only when arriving on a screen, not on in-place updates.
  screenRoot.dataset.kaAnimate = focus ? 'in' : 'none';
  state.revealObserver?.disconnect();
  screenRoot.innerHTML = renderScreen(state.screen);
  mountReveal();

  // The screen's main action ([data-ka-footer]) lives in the fixed footer,
  // outside the scrolling content. Submit buttons stay tied to their form
  // through the form attribute.
  const footerActions = screenRoot.querySelector('[data-ka-footer]');
  footerInner.replaceChildren(...(footerActions ? [footerActions] : []));
  footer.hidden = !footerActions;
  mountHaptics();

  if (focus) {
    runCountUps(screenRoot);
    mountSliderHint();
    flowBody.scrollTo({ top: 0 });
    screenRoot.querySelector('[data-ka-heading]')?.focus({ preventScroll: true });
    track('assessment_step_viewed', { step: state.screen, step_index: index || null });
    if (state.screen === 'report' && !state.completedTracked) {
      state.completedTracked = true;
      record('completed', { ...answerProperties(), route: bookingRoute(state.answers), tier: leadTier(state.answers) });
    }
  }

  // Open times start loading on the report, so they're ready on the booking
  // screen.
  if (state.screen === 'report' || state.screen === 'book') ensureAvailability();
}

function syncStartButtons() {
  startButtons.forEach((button) => {
    const label = button.querySelector('[data-ka-start-label]') || button;
    // Kept as HTML so the label's own markup (the CTA's time span) survives.
    if (!button.dataset.kaStartHtml) button.dataset.kaStartHtml = label.innerHTML;
    if (hasProgress()) label.textContent = 'Continue my assessment';
    else label.innerHTML = button.dataset.kaStartHtml;
  });
}

function answerProperties() {
  return { ...givenAnswers(), revenue_established: isEstablished(state.answers) };
}

function heading(text, level = 1, { strong, underline } = {}) {
  let html = escapeHtml(text);
  if (strong) html = html.replace(escapeHtml(strong), (match) => `<strong>${match}</strong>`);
  if (underline) html = html.replace(escapeHtml(underline), (match) => `<span class="ka-underline">${match}</span>`);
  // A "\n" in the text is a deliberate line break.
  html = html.replace(/\n/g, '<br />');
  return `<h${level} class="ka-title" data-ka-heading tabindex="-1">${html}</h${level}>`;
}

function continueButton(label = 'Continue') {
  return `<div class="ka-actions" data-ka-footer><button class="button button--primary button--lg ka-button" type="button" data-action="continue">${escapeHtml(label)} <span aria-hidden="true">→</span></button></div>`;
}

function renderScreen(id) {
  if (QUESTIONS[id]) return renderQuestion(id);
  if (AREA_SCREENS[id]) return renderMissingArea(id);
  switch (id) {
    case 'opportunity':
      return renderOpportunityScreen();
    case 'missing':
      return renderMissing();
    case 'execution':
      return renderExecution();
    case 'email':
      return renderEmail();
    case 'report':
      return renderReport();
    case 'book':
      return renderBook();
    case 'booked':
      return renderBooked();
    default:
      return '';
  }
}

// Single choice: radios, and choosing one moves on (no Continue button).
// Multiple choice: checkboxes, and Continue stays disabled until one is picked.
function renderQuestion(id) {
  if (isSlider(id)) return renderSliderQuestion(id);
  const question = QUESTIONS[id];
  const multiple = isMultiple(id);
  const selected = multiple ? normalizeAnswer(id, state.answers[id]) : [state.answers[id]];
  const options = questionOptions(id, state.answers).map((option) => {
    const checked = selected.includes(option.value);
    return `
        <label class="ka-option${multiple ? ' ka-option--multi' : ''}${option.secondary ? ' ka-option--secondary' : ''}${checked ? ' is-selected' : ''}"${option.tone ? ` style="--ka-option-tone:${escapeHtml(option.tone)}"` : ''}>
          <input class="ka-option__input" type="${multiple ? 'checkbox' : 'radio'}" name="${id}" value="${escapeHtml(option.value)}"${checked ? ' checked' : ''} />
          ${renderIcon(option.icon, 'ka-option__icon')}
          <span class="ka-option__label">${escapeHtml(option.label)}</span>
          <span class="ka-option__check" aria-hidden="true"></span>
        </label>`;
  }).join('');
  const actions = multiple ? `
      <div class="ka-actions" data-ka-footer>
        <button class="button button--primary button--lg ka-button" type="submit" form="ka-question-form"${isValidAnswer(id, state.answers[id]) ? '' : ' disabled'}>Continue <span aria-hidden="true">→</span></button>
      </div>` : '';

  return `
    <form class="ka-question" id="ka-question-form" data-question="${id}"${multiple ? ' data-multiple' : ''} novalidate>
      <fieldset class="ka-question__fieldset">
        <legend class="ka-question__legend">${heading(question.title)}</legend>
        ${question.help ? `<p class="ka-question__help">${escapeHtml(question.help)}</p>` : ''}
        <div class="ka-options">${options}${id === 'share' ? renderShareHelp() : ''}
        </div>
      </fieldset>${actions}
    </form>`;
}

// Q1's help, under the answers: a screen recording of where Klaviyo shows
// the share. It is not an answer itself ("I'm not sure" is).
function renderShareHelp() {
  // Loads and plays only once opened (toggleShareHelp); never plays with
  // reduced motion, which shows the poster frame instead.
  const figure = `<video class="ka-share-help__image" src="${escapeHtml(SHARE_HELP.video)}" data-poster="${escapeHtml(SHARE_HELP.poster)}" width="${SHARE_HELP.width}" height="${SHARE_HELP.height}" muted loop playsinline preload="none" aria-label="${escapeHtml(SHARE_HELP.alt)}"></video>`;
  return `
          <div class="ka-share-help-group">
          <button class="ka-option ka-option--secondary ka-option--help" type="button" aria-expanded="false" aria-controls="ka-share-help" data-action="toggle-share-help">
            ${renderIcon(SHARE_HELP.icon, 'ka-option__icon')}
            <span class="ka-option__label">${escapeHtml(SHARE_HELP.label)}</span>
            ${renderIcon('chevron-down', 'ka-option__chevron')}
          </button>
          <div class="ka-share-help" id="ka-share-help" data-open="false">
            <div class="ka-share-help__inner" inert>
              <figure class="ka-share-help__figure">
                ${figure}
                <figcaption class="ka-share-help__caption">${escapeHtml(SHARE_HELP.caption)}</figcaption>
              </figure>
            </div>
          </div>
          </div>`;
}

// Slider questions (revenue, popup sign-up rate): a slider over the stops in
// sliderSpec. It starts with no answer: the thumb rests at the spec's start,
// the readout shows the spec's placeholder ("$- per month"), the thumb gives
// a springy wiggle on arrival, and Continue stays disabled until they
// do. The thumb then moves freely (step="any") for a smooth drag and the
// answer snaps to the nearest stop; arrow keys move one stop at a time. Any
// options the question has (the popup's "We don't have a popup" and "I'm not
// sure") sit under the slider as single-choice answers: picking one clears
// the slider, and moving the slider clears them.
function renderSliderQuestion(id) {
  const question = QUESTIONS[id];
  const spec = sliderSpec(id);
  const answer = state.answers[id];
  const set = typeof answer === 'number' && spec.steps.includes(answer);
  const index = spec.steps.indexOf(set ? answer : spec.start);
  const last = spec.steps.length - 1;
  const text = set ? spec.format(answer) : spec.placeholder;
  const options = question.options.map((option) => {
    const checked = answer === option.value;
    return `
          <label class="ka-option${option.secondary ? ' ka-option--secondary' : ''}${checked ? ' is-selected' : ''}">
            <input class="ka-option__input" type="radio" name="${id}" value="${escapeHtml(option.value)}"${checked ? ' checked' : ''} />
            ${renderIcon(option.icon, 'ka-option__icon')}
            <span class="ka-option__label">${escapeHtml(option.label)}</span>
            <span class="ka-option__check" aria-hidden="true"></span>
          </label>`;
  }).join('');
  return `
    <form class="ka-question ka-question--slider" id="ka-question-form" data-question="${id}" data-slider novalidate>
      <fieldset class="ka-question__fieldset">
        <legend class="ka-question__legend">${heading(question.title)}</legend>
        ${question.help ? `<p class="ka-question__help">${escapeHtml(question.help)}</p>` : ''}
        <div class="ka-slider${set ? '' : ' is-unset'}" style="--ka-fill:${set ? (index / last).toFixed(4) : 0}">
          <p class="ka-slider__readout" aria-hidden="true"><output class="ka-slider__value" data-ka-slider-value>${escapeHtml(text)}</output><span class="ka-slider__per">${escapeHtml(spec.per)}</span></p>
          <input class="ka-slider__input" type="range" min="0" max="${last}" step="any" value="${index}"
            aria-label="${escapeHtml(spec.ariaLabel)}" aria-valuetext="${escapeHtml(set ? spec.label(answer) : 'Nothing selected')}" data-ka-slider="${id}" />
          <div class="ka-slider__scale" aria-hidden="true"><span>${escapeHtml(spec.format(spec.steps[0]))}</span><span>${escapeHtml(spec.format(spec.steps[last]))}</span></div>
        </div>${options ? `
        <div class="ka-options ka-options--slider">${options}
        </div>` : ''}
      </fieldset>
      <div class="ka-actions" data-ka-footer>
        <button class="button button--primary button--lg ka-button" type="submit" form="ka-question-form"${isValidAnswer(id, answer) ? '' : ' disabled'}>Continue <span aria-hidden="true">→</span></button>
      </div>
    </form>`;
}

// Show the slider at a position (a fractional stop index while dragging) and
// record the stop it rounds to.
function updateSlider(input, position, { snap = false } = {}) {
  const questionId = input.dataset.kaSlider;
  const spec = sliderSpec(questionId);
  const last = spec.steps.length - 1;
  const clamped = Math.min(last, Math.max(0, position));
  const index = Math.round(clamped);
  const amount = spec.steps[index];
  const previous = state.answers[questionId];
  const direction = typeof previous === 'number' && amount < previous ? 'down' : 'up';
  if (snap) input.value = String(index);
  const slider = input.closest('.ka-slider');
  slider.classList.remove('is-unset');
  slider.style.setProperty('--ka-fill', ((snap ? index : clamped) / last).toFixed(4));
  const text = spec.format(amount);
  rollValue(slider.querySelector('[data-ka-slider-value]'), text, direction);
  input.setAttribute('aria-valuetext', spec.label(amount));
  const submit = footer.querySelector('button[type="submit"]');
  if (submit) submit.disabled = false;

  // A rate on the slider replaces an answer picked under it.
  input.closest('form')?.querySelectorAll('.ka-option').forEach((option) => {
    const radio = option.querySelector('input');
    if (radio) radio.checked = false;
    option.classList.remove('is-selected');
  });

  if (state.answers[questionId] !== amount) {
    state.answers[questionId] = amount;
    persist();
  }
}

// The slider readout rolls like a dial: each digit that changes slides out as
// its new digit slides in, upward when the value rises and downward when it
// falls. Digits that stay the same and the symbols around them ($ , % + <)
// don't move. Positions match from the right, so $9,000 to $10,000 rolls the
// 9 to a 0 and brings the 1 in. Coming from the placeholder ("$-"), or with
// reduced motion, the value is simply set.
function rollValue(output, text, direction) {
  const previous = output.dataset.kaValue ?? output.textContent;
  if (previous === text) return;
  output.dataset.kaValue = text;
  const isDigit = (char) => char >= '0' && char <= '9';
  const from = [...previous];
  if (reducedMotion.matches || !from.some(isDigit)) {
    output.textContent = text;
    return;
  }
  const to = [...text];
  output.replaceChildren(...to.map((char, index) => {
    const old = from[from.length - (to.length - index)];
    if (!isDigit(char) || char === old) return document.createTextNode(char);
    const slot = document.createElement('span');
    slot.className = `ka-roll ka-roll--${direction}`;
    const incoming = document.createElement('span');
    incoming.className = 'ka-roll__in';
    incoming.textContent = char;
    slot.append(incoming);
    if (isDigit(old)) {
      const outgoing = document.createElement('span');
      outgoing.className = 'ka-roll__out';
      outgoing.textContent = old;
      slot.append(outgoing);
    }
    return slot;
  }));
}

// An answer picked under the slider: put the slider back to unset.
function resetSlider(form) {
  const input = form?.querySelector('[data-ka-slider]');
  if (!input) return;
  const spec = sliderSpec(input.dataset.kaSlider);
  const slider = input.closest('.ka-slider');
  slider.classList.add('is-unset');
  slider.style.setProperty('--ka-fill', '0');
  input.value = String(spec.steps.indexOf(spec.start));
  input.setAttribute('aria-valuetext', 'Nothing selected');
  delete input.dataset.kaTracked;
  const output = slider.querySelector('[data-ka-slider-value]');
  output.textContent = spec.placeholder;
  output.dataset.kaValue = spec.placeholder;
  const submit = footer.querySelector('button[type="submit"]');
  if (submit) submit.disabled = false;
}

// On arriving at an unset slider, the thumb swings right and back like a
// spring, smaller each time, and settles where it rested, to show it can be
// dragged. Only the thumb moves (input.value): nothing is selected. Touching
// the slider stops it at once; skipped with reduced motion.
const HINT_DELAY_MS = 550;
const HINT_DURATION_MS = 2600;

function mountSliderHint() {
  const input = screenRoot.querySelector('.ka-slider.is-unset [data-ka-slider]');
  if (!input || reducedMotion.matches) return;
  const rest = Number(input.value);
  const amplitude = Number(input.max) * 0.085;
  let start;
  let frame = 0;
  const stop = (event) => {
    cancelAnimationFrame(frame);
    // Arrow keys step from the resting stop, not from mid-swing.
    if (event?.type === 'keydown') input.value = String(rest);
    ['pointerdown', 'keydown', 'input'].forEach((type) => input.removeEventListener(type, stop));
  };
  ['pointerdown', 'keydown', 'input'].forEach((type) => input.addEventListener(type, stop));
  const step = (now) => {
    if (!input.isConnected) return stop();
    if (start === undefined) start = now + HINT_DELAY_MS;
    const elapsed = now - start;
    if (elapsed >= HINT_DURATION_MS) {
      input.value = String(rest);
      return stop();
    }
    if (elapsed > 0) {
      const t = elapsed / 1000;
      // A damped spring: about 0.9 swings a second, fading to nothing by the
      // end (the decay is matched to the duration).
      input.value = String(rest + amplitude * Math.exp(-1.8 * t) * Math.sin(2 * Math.PI * 0.9 * t));
    }
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}

function trackSlider(input) {
  const questionId = input.dataset.kaSlider;
  const amount = state.answers[questionId];
  if (typeof amount !== 'number' || input.dataset.kaTracked === String(amount)) return;
  input.dataset.kaTracked = String(amount);
  record('answered', { question: questionId, answer: amount, answer_label: optionLabel(questionId, amount) });
}

// ── Value screen visuals ─────────────────────────────────────────────────────
// Each type is described in content.mjs. Labels are short; the animation is
// CSS (klaviyo-assessment.css) apart from the count-up numbers.

function iconNode(item, className) {
  return `<span class="${className}" aria-hidden="true">${renderIcon(item.icon, 'ka-visual-icon')}</span>`;
}

function visualTitle(visual) {
  return visual.title ? `<p class="ka-visual__title">${escapeHtml(visual.title)}</p>` : '';
}

function renderSteps(visual) {
  return `
      <div class="ka-visual">
        ${visualTitle(visual)}
        <ol class="ka-steps" data-count="${visual.items.length}">
          ${visual.items.map((item) => `
          <li class="ka-step${item.you ? ' is-you' : ''}">
            ${iconNode(item, 'ka-step__icon')}
            <span class="ka-step__label">${escapeHtml(item.label)}</span>
          </li>`).join('')}
        </ol>
      </div>`;
}

function renderTiles(visual) {
  return `
      <div class="ka-visual">
        ${visualTitle(visual)}
        <ul class="ka-tiles" data-count="${visual.items.length}">
          ${visual.items.map((item) => `
          <li class="ka-tile">
            ${iconNode(item, 'ka-tile__icon')}
            <span class="ka-tile__label">${escapeHtml(item.label)}</span>
          </li>`).join('')}
        </ul>
      </div>`;
}

function renderSplit(visual) {
  return `
      <div class="ka-visual ka-split">
        ${visual.groups.map((group) => `
        <section class="ka-split__panel${group.you ? ' is-you' : ''}">
          <h2 class="ka-split__title">${escapeHtml(group.title)}</h2>
          <ul class="ka-split__items">
            ${group.items.map((item) => `
            <li class="ka-split__item">${iconNode(item, 'ka-split__icon')}<span>${escapeHtml(item.label)}</span></li>`).join('')}
          </ul>
        </section>`).join('')}
      </div>`;
}

function renderMerge(visual) {
  return `
      <div class="ka-visual ka-merge">
        <ul class="ka-merge__inputs">
          ${visual.inputs.map((item) => `
          <li class="ka-step">
            ${iconNode(item, 'ka-step__icon')}
            <span class="ka-step__label">${escapeHtml(item.label)}</span>
          </li>`).join('')}
        </ul>
        <svg class="ka-merge__lines" viewBox="0 0 300 56" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path pathLength="1" d="M50 0 C50 32 150 24 150 56" />
          <path pathLength="1" d="M150 0 L150 56" />
          <path pathLength="1" d="M250 0 C250 32 150 24 150 56" />
        </svg>
        <div class="ka-step ka-merge__output is-you">
          ${iconNode(visual.output, 'ka-step__icon')}
          <span class="ka-step__label">${escapeHtml(visual.output.label)}</span>
        </div>
      </div>`;
}

const VISUAL_RENDERERS = {
  steps: renderSteps,
  tiles: renderTiles,
  split: renderSplit,
  merge: renderMerge,
};

function renderVisuals(screen) {
  return (screen.visuals || []).map((visual) => VISUAL_RENDERERS[visual.type]?.(visual) || '').join('');
}

function renderCaption(screen) {
  return screen.caption ? `<p class="ka-caption">${escapeHtml(screen.caption)}</p>` : '';
}

// A number that counts up from zero when the screen opens (runCountUps). The
// final value is in the markup, so it is right without JavaScript or motion,
// and screen readers read the hidden copy rather than the moving one.
// compact writes thousands as K and millions as M (formatCompact).
function formatCount(value, { prefix = '', suffix = '', decimals = 0, compact = false } = {}) {
  const number = compact
    ? formatCompact(value)
    : value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${prefix}${number}${suffix}`;
}

function countUp(value, { prefix = '', suffix = '', decimals = 0, compact = false } = {}) {
  const text = formatCount(value, { prefix, suffix, decimals, compact });
  return `<span class="ka-count" aria-hidden="true" data-ka-count="${value}" data-ka-prefix="${escapeHtml(prefix)}" data-ka-suffix="${escapeHtml(suffix)}" data-ka-decimals="${decimals}"${compact ? ' data-ka-compact' : ''}>${escapeHtml(text)}</span><span class="sr-only">${escapeHtml(text)}</span>`;
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function runCountUps(root) {
  if (reducedMotion.matches) return;
  const duration = 1100;
  const delay = 250;
  for (const element of root.querySelectorAll('[data-ka-count]')) {
    // A section still waiting to scroll into view counts when it arrives.
    if (element.closest('.is-pending:not(.is-in)')) continue;
    const target = Number(element.dataset.kaCount);
    const decimals = Number(element.dataset.kaDecimals || 0);
    const { kaPrefix: prefix = '', kaSuffix: suffix = '' } = element.dataset;
    const compact = 'kaCompact' in element.dataset;
    const format = (value) => formatCount(value, { prefix, suffix, decimals, compact });
    let start;
    element.textContent = format(0);
    const step = (now) => {
      if (!element.isConnected) return;
      if (start === undefined) start = now + delay;
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = 1 - (1 - progress) ** 3;
      element.textContent = format(target * eased);
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

// ── Scroll reveal (the report) ───────────────────────────────────────────────
// Like the homepage case studies: each [data-ka-reveal] section fades up as it
// scrolls into view inside the flow's scroll area, its [data-ka-words] title
// rises in word by word, and its own animations (bars, steps, count-ups) wait
// until then. The report headline does the same as soon as it opens. With
// reduced motion everything is simply shown.
const WORD_STAGGER_MS = 110;

function splitWords(element) {
  const words = element.textContent.trim().split(/\s+/);
  element.setAttribute('aria-label', words.join(' '));
  element.replaceChildren(...words.flatMap((word, index) => {
    const span = document.createElement('span');
    span.className = 'ka-word';
    span.setAttribute('aria-hidden', 'true');
    span.style.setProperty('--ka-word-delay', `${index * WORD_STAGGER_MS}ms`);
    span.textContent = word;
    return index < words.length - 1 ? [span, document.createTextNode(' ')] : [span];
  }));
  element.classList.add('ka-words');
}

function mountReveal() {
  const sections = [...screenRoot.querySelectorAll('[data-ka-reveal]')];
  if (!sections.length || reducedMotion.matches || !('IntersectionObserver' in window)) return;

  const headline = screenRoot.querySelector('.ka-report > [data-ka-heading]');
  if (headline) {
    splitWords(headline);
    requestAnimationFrame(() => headline.classList.add('is-in'));
  }

  sections.forEach((section) => {
    section.querySelectorAll('[data-ka-words]').forEach(splitWords);
    section.classList.add('is-pending');
  });

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      runCountUps(entry.target);
      observer.unobserve(entry.target);
    });
  }, { root: flowBody, threshold: 0.15, rootMargin: '0px 0px -12% 0px' });
  sections.forEach((section) => observer.observe(section));
  state.revealObserver = observer;
}

function renderProof(proof) {
  if (!proof) return '';
  if (proof.kind === 'figure') {
    return `
      <aside class="ka-proof ka-proof--figure">
        <p class="ka-proof__figure">${countUp(proof.value, { prefix: proof.prefix, suffix: proof.suffix })}</p>
        <p class="ka-proof__label">${escapeHtml(proof.label)}</p>
        <p class="ka-proof__source">${escapeHtml(proof.source)}</p>
      </aside>`;
  }
  if (proof.kind === 'shift') {
    const percent = (value) => countUp(value, { suffix: '%', decimals: 2 });
    return `
      <aside class="ka-proof ka-proof--shift">
        <div class="ka-shift" data-from="${proof.from}" data-to="${proof.to}">
          <div class="ka-shift__row"><span class="ka-shift__label">Before</span><span class="ka-shift__track"><span class="ka-shift__bar"></span></span><span class="ka-shift__value">${percent(proof.from)}</span></div>
          <div class="ka-shift__row is-after"><span class="ka-shift__label">After</span><span class="ka-shift__track"><span class="ka-shift__bar"></span></span><span class="ka-shift__value">${percent(proof.to)}</span></div>
        </div>
        <p class="ka-proof__label">${escapeHtml(proof.label)}</p>
        <p class="ka-proof__source">${escapeHtml(proof.source)}</p>
      </aside>`;
  }
  const link = proof.href
    ? `<a class="ka-proof__link" href="${escapeHtml(proof.href)}" target="_blank" rel="noopener">${renderIcon('play', 'ka-proof__play')}Watch</a>`
    : '';
  return `
      <figure class="ka-proof ka-proof--quote">
        <blockquote class="ka-proof__quote"><p>${escapeHtml(proof.quote)}</p></blockquote>
        <figcaption class="ka-proof__person">
          <span class="ka-proof__name">${escapeHtml(proof.name)}</span>
          <span class="ka-proof__role">${escapeHtml(proof.role)}</span>${link}
        </figcaption>
      </figure>`;
}

// ── Screen 4: the revenue opportunity ────────────────────────────────────────

// Bars: [{ label, value, width (0–1), accent, badge }]. compact: shorter
// columns, for a visual inside an observation card. horizontal: label, bar
// and value on one row, as in the report (screen 4).
function renderBars(rows, ariaLabel, { compact = false, horizontal = false } = {}) {
  const modifiers = `${compact ? ' ka-bars--compact' : ''}${horizontal ? ' ka-bars--horizontal' : ''}`;
  return `
      <div class="ka-bars${modifiers}" role="img" aria-label="${escapeHtml(ariaLabel)}">
        ${rows.map((row) => `
        <div class="ka-bars__row${row.accent ? ' is-accent' : ''}">
          <span class="ka-bars__value">${row.badge ? `<span class="ka-bars__badge">${escapeHtml(row.badge)}</span>` : ''}<span>${escapeHtml(row.value)}</span></span>
          <span class="ka-bars__track"><span class="ka-bars__bar" style="--ka-bar:${Math.max(0.02, Math.min(1, row.width)).toFixed(4)}"></span></span>
          <span class="ka-bars__label">${escapeHtml(row.label)}</span>
        </div>`).join('')}
      </div>`;
}

// The report's figure: one estimate, "~$40K" a month from the middle of their
// share band and their exact revenue, with the annualized figure directly
// under it. No comparison bars and no "How we calculated this": screen 4 has
// already shown both.
function renderOpportunityFigure(opportunity) {
  const percent = formatPercent(BENCHMARK_SHARE);

  if (opportunity.kind === 'gap') {
    const { example } = opportunity;
    // The headline figure is static: no count-up.
    const amount = escapeHtml(`+$${formatCompact(Math.round(example.monthly))}`);
    return `
      <div class="ka-visual ka-scenario__hero">
        <p class="ka-scenario__amount">${amount} Per Month</p>
        <p class="ka-scenario__per">${escapeHtml(OPPORTUNITY_COPY.per)}</p>
        <p class="ka-scenario__annual"><span><strong>+$${escapeHtml(formatCompact(Math.round(example.annual)))}</strong> a year</span></p>
      </div>`;
  }

  // "I'm not sure" on Q1: what 35% of their revenue would be.
  if (opportunity.kind === 'unknown-share') {
    return `
      <div class="ka-visual ka-scenario__hero">
        <p class="ka-scenario__amount">${countUp(Math.round(opportunity.potential), { prefix: '$', compact: true })}</p>
        <p class="ka-scenario__per">${escapeHtml(unknownShareLine(opportunity))}</p>
        <p class="ka-scenario__annual"><span><strong>~$${escapeHtml(formatCompact(Math.round(opportunity.potential * 12)))}</strong> a year</span></p>
      </div>`;
  }

  // 35%+: their share as the figure, then what to check next.
  if (opportunity.kind === 'at-benchmark') {
    return `
      <div class="ka-visual ka-scenario__hero">
        <p class="ka-scenario__amount">35%+</p>
        <p class="ka-scenario__per">Your Klaviyo share of store revenue, against our ${escapeHtml(percent)} client average.</p>
      </div>
      ${renderTiles({ title: AT_BENCHMARK_LEAD, items: OPPORTUNITY_COPY.atBenchmarkNext })}`;
  }
  return '';
}

// Screen 4 only: the range, midpoint, assumptions and attribution, closed
// behind "How we calculated this" so the figure stays the focus.
function renderCalculation(opportunity) {
  const details = calculationDetails(opportunity);
  if (!details.length) return '';
  return `
      <details class="ka-disclosure" data-ka-calculation>
        <summary class="ka-disclosure__summary">${escapeHtml(OPPORTUNITY_FIGURE_COPY.disclosure)}${renderIcon('chevron-down', 'ka-disclosure__chevron')}</summary>
        <dl class="ka-disclosure__body">
          ${details.map((item) => `<div class="ka-disclosure__item"><dt>${escapeHtml(item.label)}</dt><dd>${escapeHtml(item.text)}</dd></div>`).join('')}
        </dl>
      </details>`;
}

// Screen 4: one dominant figure ("+$40,000" a month), two compact horizontal
// bars (now against 35%) and the working behind a disclosure. The annualized
// figure and the percentage badge are kept for the report.
function renderOpportunityHero(opportunity) {
  const percent = formatPercent(BENCHMARK_SHARE);

  if (opportunity.kind === 'gap') {
    const { example } = opportunity;
    return `
      <div class="ka-visual ka-scenario__hero ka-figure">
        <p class="ka-figure__eyebrow">${escapeHtml(OPPORTUNITY_FIGURE_COPY.eyebrow)}</p>
        <p class="ka-scenario__amount ka-figure__amount"><span>${escapeHtml(opportunityFigure(opportunity))}<span class="ka-figure__per" aria-hidden="true">/m</span></span></p>
        <p class="sr-only">per month</p>
      </div>
      ${renderBars([
        { label: OPPORTUNITY_COPY.currentLabel, value: formatUsd(example.current), width: example.current / example.target },
        { label: OPPORTUNITY_COPY.targetLabel, value: formatUsd(example.target), width: 1, accent: true },
      ], `Klaviyo-attributed revenue a month: ${formatUsd(example.current)} estimated now, ${formatUsd(example.target)} at our ${percent} client average`, { horizontal: true })}
      ${renderCalculation(opportunity)}`;
  }

  if (opportunity.kind === 'unknown-share') {
    return `
      <div class="ka-visual ka-scenario__hero ka-figure">
        <p class="ka-figure__eyebrow">${escapeHtml(OPPORTUNITY_FIGURE_COPY.eyebrow)}</p>
        <p class="ka-scenario__amount ka-figure__amount"><span>${escapeHtml(opportunityFigure(opportunity))}<span class="ka-figure__per" aria-hidden="true">/m</span></span></p>
        <p class="sr-only">per month</p>
        <p class="ka-figure__subtitle">${escapeHtml(OPPORTUNITY_FIGURE_COPY.unknownSubtitle)}</p>
      </div>
      ${renderCalculation(opportunity)}`;
  }

  if (opportunity.kind === 'at-benchmark') {
    return `
      ${renderBars([
        { label: OPPORTUNITY_COPY.youLabel, value: '35%+', width: 1, accent: true },
        { label: OPPORTUNITY_COPY.averageLabel, value: percent, width: 1 },
      ], `Klaviyo share of store revenue: 35% or more for you, ${percent} on average for our clients`, { horizontal: true })}
      ${renderTiles({ title: AT_BENCHMARK_LEAD, items: OPPORTUNITY_COPY.atBenchmarkNext })}`;
  }
  return '';
}

function renderOpportunityScreen() {
  const opportunity = revenueOpportunity(state.answers);
  return `
    <article class="ka-insight ka-opportunity" data-kind="${opportunity.kind}">
      ${heading(opportunityHeadline(opportunity, state.answers.perception), 1, { strong: formatPercent(BENCHMARK_SHARE) })}
      ${renderOpportunityHero(opportunity)}
      ${continueButton()}
    </article>`;
}

// ── Screen 8 summary: all three areas in place ───────────────────────────────
// Shown only when flows, popup and campaigns are all in place (isScreenShown).
// Otherwise each area that needs attention gets its own page (8a–8c, below).

const STATUS_ICONS = { strength: 'circle-check', average: 'trending-up', investigate: 'circle-help', gap: 'circle-alert' };

// An observation's visual: the popup comparison bars, or the most relevant
// missing flows with why each matters.
function renderObservationVisual(visual) {
  if (!visual) return '';
  if (visual.type === 'bars') {
    return `
          <div class="ka-observation__visual">
            <p class="ka-visual__title">${escapeHtml(visual.title)}</p>
            ${renderBars(visual.rows, visual.ariaLabel, { compact: true })}
            <p class="ka-bars__note">${escapeHtml(visual.note)}</p>
          </div>`;
  }
  if (visual.type === 'flows') {
    return `
          <ul class="ka-observation__visual ka-flow-gaps">${visual.items.map((item) => `
            <li class="ka-flow-gap">${iconNode(item, 'ka-flow-gap__icon')}<span class="ka-flow-gap__text"><strong>${escapeHtml(item.label)}</strong> ${escapeHtml(item.why)}</span></li>`).join('')}
          </ul>`;
  }
  return '';
}

// One card per area: the observation, its visual, why it matters and the
// next step.
function renderMissing() {
  const { title, observations } = missingObservations(state.answers);
  return `
    <article class="ka-insight ka-process">
      ${heading(title)}
      <ul class="ka-visual ka-observations">
        ${observations.map((item) => `
        <li class="ka-observation" data-status="${item.status}">
          <div class="ka-observation__top">
            ${iconNode(item, 'ka-observation__icon')}
            <span class="ka-observation__area">${escapeHtml(item.title)}</span>
            <span class="ka-observation__status">${renderIcon(STATUS_ICONS[item.status], 'ka-observation__status-icon')}${escapeHtml(MISSING_COPY.statusLabels[item.status])}</span>
          </div>
          <h2 class="ka-observation__headline">${escapeHtml(item.headline)}</h2>
          <p class="ka-observation__said">${escapeHtml(item.said)}</p>
          ${renderObservationVisual(item.visual)}
          <p class="ka-observation__why">${escapeHtml(item.why)}</p>
          ${item.next ? `<p class="ka-observation__next"><span class="ka-observation__next-label">${escapeHtml(MISSING_COPY.nextLabel)}</span>${escapeHtml(item.next)}</p>` : ''}
        </li>`).join('')}
      </ul>
      ${continueButton()}
    </article>`;
}

// ── Screens 8a–8c: one page per area that needs attention ────────────────────
// The area, its status and where the page sits among them ("1 of 2"), the
// headline, their answer back, one visual of what's missing and why it
// matters. No next step: that's for the report. The visuals are black-and-white line drawings; their
// animation is CSS (klaviyo-assessment.css, "What's missing pages").

// The "1 of 3" count shows in test mode (?test=true) only, like the step count.
function renderMissingArea(id) {
  const page = missingAreaPage(id, state.answers);
  if (!page) return '';
  const visual = GAP_VISUALS[page.visual?.type]?.(page.visual) || '';
  return `
    <article class="ka-insight ka-gap" data-area="${page.id}" data-status="${page.status}">
      <p class="ka-gap__kicker">
        ${renderIcon(page.icon, 'ka-gap__kicker-icon')}
        <span class="ka-gap__area">${escapeHtml(page.title)}</span>
        <span class="ka-gap__status">${escapeHtml(MISSING_COPY.statusLabels[page.status])}</span>
        ${isTestBooking() && page.total > 1 ? `<span class="ka-gap__count">${page.index} of ${page.total}</span>` : ''}
      </p>
      ${heading(page.headline)}
      <p class="ka-lead">${escapeHtml(page.said)}</p>
      ${visual}
      <p class="ka-gap__why">${escapeHtml(page.why)}</p>
      ${continueButton()}
    </article>`;
}

// The small print under a visual, if it has any.
function gapNote(visual) {
  return visual.note ? `<p class="ka-gap__note">${escapeHtml(visual.note)}</p>` : '';
}

// A legend under a visual: one swatch (drawn by CSS from data-kind) and label
// per item.
function renderLegend(items) {
  return `
        <ul class="ka-legend">${items.map((item) => `
          <li class="ka-legend__item" data-kind="${item.kind}"><span class="ka-legend__swatch" aria-hidden="true"></span><span>${escapeHtml(item.label)}</span></li>`).join('')}
        </ul>`;
}

// A journey node: a filled dot with a tick when the flow is live, a dashed
// ring that keeps rippling when it isn't, a ring with a question mark when
// they're not sure.
function journeyNode(status) {
  if (status === 'live') {
    return '<svg class="ka-journey__mark" viewBox="0 0 24 24" focusable="false"><circle class="ka-journey__disc" cx="12" cy="12" r="9" /><path class="ka-journey__tick-mark" d="m8.2 12.3 2.6 2.6 5-5.4" /></svg>';
  }
  if (status === 'missing') {
    return '<span class="ka-journey__ripple"></span><svg class="ka-journey__mark" viewBox="0 0 24 24" focusable="false"><circle class="ka-journey__ring" cx="12" cy="12" r="8.5" /></svg>';
  }
  return '<svg class="ka-journey__mark" viewBox="0 0 24 24" focusable="false"><circle class="ka-journey__ring" cx="12" cy="12" r="8.5" /><path class="ka-journey__question" d="M10 9.6a2.1 2.1 0 0 1 4 .7c0 1.4-2 1.9-2 3.1M12 16.2h.01" /></svg>';
}

// Flows: the customer's journey as a line, one moment per core flow. A live
// flow sends an email at its moment; a missing one leaves an empty dashed
// envelope. A summary figure and a 7-segment meter show the count head-on.
function renderJourney(visual) {
  const meter = visual.steps.map((step, index) => `<span class="ka-journey__seg" data-status="${step.status}" style="--i:${index}"></span>`).join('');
  return `
      <figure class="ka-visual ka-journey">
        <figcaption class="ka-journey__summary">
          <span class="ka-journey__figure">${escapeHtml(visual.figure)}</span>
          <span class="ka-journey__caption">${escapeHtml(visual.caption)}</span>
          <span class="ka-journey__meter" aria-hidden="true">${meter}</span>
        </figcaption>
        <ol class="ka-journey__steps">${visual.steps.map((step, index) => `
          <li class="ka-journey__step" data-status="${step.status}" style="--i:${index}">
            <span class="ka-journey__node" aria-hidden="true">${journeyNode(step.status)}</span>
            <span class="ka-journey__text">
              <span class="ka-journey__moment">${escapeHtml(step.moment)}</span>
              <span class="ka-journey__flow">${escapeHtml(step.label)}</span>${step.why ? `
              <span class="ka-journey__why">${escapeHtml(step.why)}</span>` : ''}
            </span>
            <span class="ka-journey__out">
              ${renderIcon(step.status === 'unknown' ? 'circle-help' : 'mail', 'ka-journey__mail')}
              <span class="ka-journey__state">${escapeHtml(JOURNEY_STATUS[step.status])}</span>
            </span>
          </li>`).join('')}
        </ol>
      </figure>`;
}

// Popup: 1,000 people as a dot grid. The faint dots are a pattern; only the
// sign-ups (filled) and the missed sign-ups (rings, around their faint dot)
// are drawn one by one, in reading order so the two groups read as amounts.
const DOT_PITCH = 10;

function renderDots(visual) {
  const { people, columns, filled, missed } = visual;
  const width = columns * DOT_PITCH;
  const height = Math.ceil(people / columns) * DOT_PITCH;
  const position = (index) => `cx="${(index % columns) * DOT_PITCH + DOT_PITCH / 2}" cy="${Math.floor(index / columns) * DOT_PITCH + DOT_PITCH / 2}"`;
  const marks = Array.from({ length: filled + missed }, (_, index) => (index < filled
    ? `<circle class="ka-dots__filled" ${position(index)} r="3" style="--i:${index}" />`
    : `<circle class="ka-dots__missed" ${position(index)} r="3.4" style="--i:${index - filled}" />`)).join('');
  return `
      <figure class="ka-visual ka-dots" style="--ka-filled:${filled}">
        <p class="ka-visual__title">${escapeHtml(visual.title)}</p>
        <svg class="ka-dots__grid" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(visual.ariaLabel)}" focusable="false">
          <defs>
            <pattern id="ka-dots-pattern" width="${DOT_PITCH}" height="${DOT_PITCH}" patternUnits="userSpaceOnUse">
              <circle cx="${DOT_PITCH / 2}" cy="${DOT_PITCH / 2}" r="1.4" fill="currentColor" />
            </pattern>
          </defs>
          <rect class="ka-dots__rest" width="${width}" height="${height}" fill="url(#ka-dots-pattern)" />
          ${marks}
        </svg>
        ${renderLegend(visual.legend)}
        ${gapNote(visual)}
      </figure>`;
}

// Campaigns: four weeks, Monday first. Sends that go out now are solid; the
// sends 3 or 4 a week would add are dashed envelopes that keep pulsing.
function renderCalendar(visual) {
  const icon = { sent: 'mail', missed: 'mail', unknown: 'circle-help' };
  return `
      <figure class="ka-visual ka-cal">
        <div class="ka-cal__grid" role="img" aria-label="${escapeHtml(visual.ariaLabel)}">
          ${visual.weekdays.map((day) => `<span class="ka-cal__weekday" aria-hidden="true">${escapeHtml(day)}</span>`).join('')}
          ${visual.days.map((kind, index) => `<span class="ka-cal__day" data-kind="${kind}" style="--i:${index}" aria-hidden="true">${icon[kind] ? renderIcon(icon[kind], 'ka-cal__icon') : ''}</span>`).join('')}
        </div>
        ${renderLegend(visual.legend)}
        ${gapNote(visual)}
      </figure>`;
}

// Popup under 10%: two grids of 100 dots, now against the 10% target. Each
// shows its sign-up count (per 10,000 people, grid.count) above it; in the target grid the sign-ups they
// already get draw first and the extra ones after, then keep pulsing.
function renderCompareGrid(grid, { people, columns }) {
  const position = (index) => `cx="${(index % columns) * DOT_PITCH + DOT_PITCH / 2}" cy="${Math.floor(index / columns) * DOT_PITCH + DOT_PITCH / 2}"`;
  const size = columns * DOT_PITCH;
  // The extra dots carry on straight after the ones they already get: --k
  // counts from the first extra dot, --base is how many come before it.
  const base = grid.signups - grid.extra;
  const dots = Array.from({ length: people }, (_, index) => {
    if (index >= grid.signups) return `<circle class="ka-compare__rest" ${position(index)} r="1.6" />`;
    const extra = index >= base;
    return `<circle class="ka-compare__signup${extra ? ' is-extra' : ''}" ${position(index)} r="3.4" style="--i:${index}${extra ? `;--k:${index - base}` : ''}" />`;
  }).join('');
  return `
          <div class="ka-compare__item${grid.target ? ' is-target' : ''}">
            <p class="ka-compare__count"><span class="ka-compare__number">${escapeHtml(grid.count)}</span> sign up</p>
            <svg class="ka-compare__grid" style="--base:${base};--extra:${grid.extra}" viewBox="0 0 ${size} ${Math.ceil(people / columns) * DOT_PITCH}" aria-hidden="true" focusable="false">${dots}</svg>
            <p class="ka-compare__label">${escapeHtml(grid.label)}</p>
          </div>`;
}

function renderCompare(visual) {
  return `
      <figure class="ka-visual ka-compare">
        <p class="ka-visual__title">${escapeHtml(visual.title)}</p>
        <div class="ka-compare__grids" role="img" aria-label="${escapeHtml(visual.ariaLabel)}">${visual.grids.map((grid) => renderCompareGrid(grid, visual)).join('')}
        </div>
        ${gapNote(visual)}
      </figure>`;
}

const GAP_VISUALS = {
  journey: renderJourney,
  dots: renderDots,
  compare: renderCompare,
  calendar: renderCalendar,
};

// ── Screen 11: the execution bottleneck ──────────────────────────────────────

function renderExecution() {
  const screen = executionScreen(state.answers);
  return `
    <article class="ka-insight ka-value">
      ${heading(screen.title)}
      ${renderVisuals(screen)}
      ${renderProof(screen.proof)}
      ${continueButton()}
    </article>`;
}

// ── The email screen (no lead link) ──────────────────────────────────────────
// Optional: "Skip for now" opens the report too. It promises no emailed copy.

function renderEmail() {
  const value = state.email || state.contact.email;
  return `
    <form class="ka-details ka-email" id="ka-email-form" novalidate>
      ${heading(EMAIL_COPY.title)}
      <p class="ka-body">${escapeHtml(EMAIL_COPY.body)}</p>
      <div class="ka-fields ka-fields--single">
        <div class="ka-field" data-field="email">
          <label class="ka-field__label" for="ka-capture-email">${escapeHtml(EMAIL_COPY.label)}</label>
          <input class="ka-field__input" id="ka-capture-email" name="email" type="email" autocomplete="email" inputmode="email" value="${escapeHtml(value)}" />
          <p class="ka-field__error" data-error-for="email" role="alert"></p>
        </div>
      </div>
      <p class="ka-field__help ka-email__note">${escapeHtml(EMAIL_COPY.note)} <a href="/booking/privacy">Privacy policy</a>.</p>
      <div class="ka-actions ka-actions--stack" data-ka-footer>
        <button class="button button--primary button--lg ka-button" type="submit" form="ka-email-form">${escapeHtml(EMAIL_COPY.submit)} <span aria-hidden="true">→</span></button>
        <button class="button button--link ka-skip" type="button" data-action="skip-email">${escapeHtml(EMAIL_COPY.skip)}</button>
      </div>
    </form>`;
}

function submitEmail(form) {
  const input = form.querySelector('[name="email"]');
  const email = input.value.trim();
  const error = form.querySelector('[data-error-for="email"]');
  const valid = EMAIL_PATTERN.test(email);
  if (error) error.textContent = valid ? '' : `Enter a valid email, or tap “${EMAIL_COPY.skip}”.`;
  form.querySelector('[data-field="email"]')?.classList.toggle('is-invalid', !valid);
  if (!valid) {
    input.focus();
    return;
  }
  state.email = email;
  if (!state.contact.email) state.contact.email = email;
  persist();
  identify(email);
  record('email_added');
  show('report');
}

// ── The report ───────────────────────────────────────────────────────────────
// A short summary, meant to fit one desktop viewport: the headline, the
// monthly figure with the annualized figure under it, the three priorities
// as one compact list, and a short call proposition with its booking button.
// Desktop hides the fixed footer, so that's the only button; phones keep the
// footer's button too (CSS). No client result for now (screenshots to come). What they told us,
// the deliverables, the priorities' details and the proof stay in
// buildReport.

function renderAgenda(report) {
  return `<ul class="ka-agenda">${sessionAgenda(report).map((item) => `
          <li><span class="ka-agenda__label">${escapeHtml(item.label)}</span><span class="ka-agenda__text">${escapeHtml(item.text)}</span></li>`).join('')}
        </ul>`;
}

function slotsByDay() {
  const days = new Map();
  state.schedule.slots.forEach((slot) => {
    const key = dayKey(slot.start);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(slot);
  });
  return days;
}

function selectedSlot() {
  return state.schedule.slots.find((slot) => slot.iso === state.schedule.iso) || null;
}

// The open times: dates, then the times on the chosen date.
function renderSlots() {
  const { status } = state.schedule;
  const days = slotsByDay();
  if (state.schedule.date && !days.has(state.schedule.date)) state.schedule.date = '';
  if (!state.schedule.date && days.size) state.schedule.date = days.keys().next().value;

  if ((status === 'loading' || status === 'idle') && !days.size) {
    return '<p class="ka-status" role="status">Loading available times…</p>';
  }
  if (status === 'error' && !days.size) {
    return `
      <p class="ka-status" role="alert">We could not load the calendar.</p>
      <div class="ka-actions"><button class="button button--secondary" type="button" data-action="retry-times">Try again</button></div>`;
  }
  if (!days.size) {
    return `<p class="ka-status">There are no open times in the next few weeks. Email <a href="mailto:${SESSION_COPY.email}">${SESSION_COPY.email}</a> and we'll find one.</p>`;
  }

  const dayButtons = Array.from(days.entries()).map(([key, slots]) => `
          <li><button class="ka-day${key === state.schedule.date ? ' is-selected' : ''}" type="button" data-action="select-date" data-date="${key}" aria-pressed="${key === state.schedule.date}">${escapeHtml(formatShortDay(slots[0].start))}</button></li>`).join('');
  const timeButtons = (days.get(state.schedule.date) || []).map((slot) => `
          <li><button class="ka-time${slot.iso === state.schedule.iso ? ' is-selected' : ''}" type="button" data-action="select-time" data-iso="${escapeHtml(slot.iso)}" aria-pressed="${slot.iso === state.schedule.iso}">${escapeHtml(formatTime(slot.start))}</button></li>`).join('');
  return `
      <div class="ka-scheduler">
        <section class="ka-scheduler__days" aria-labelledby="ka-days-title">
          <h3 class="ka-scheduler__title" id="ka-days-title">Date</h3>
          <ul class="ka-scheduler__list">${dayButtons}
          </ul>
        </section>
        <section class="ka-scheduler__times" aria-labelledby="ka-times-title">
          <h3 class="ka-scheduler__title" id="ka-times-title">Time</h3>
          <ul class="ka-scheduler__list">${timeButtons}
          </ul>
        </section>
      </div>`;
}

function field(name, label, { type = 'text', autocomplete = '', inputmode = '', help = '' } = {}) {
  return `
        <div class="ka-field" data-field="${name}">
          <label class="ka-field__label" for="ka-${name}">${escapeHtml(label)}</label>
          <input class="ka-field__input" id="ka-${name}" name="${name}" type="${type}"${autocomplete ? ` autocomplete="${autocomplete}"` : ''}${inputmode ? ` inputmode="${inputmode}"` : ''} value="${escapeHtml(state.contact[name])}" data-ka-contact required />
          ${help ? `<p class="ka-field__help">${help}</p>` : ''}
          <p class="ka-field__error" data-error-for="${name}" role="alert"></p>
        </div>`;
}

const PHONE_HELP = 'Include your country code, for example +1. See our <a href="/booking/privacy">privacy policy</a>.';

// Known lead: phone only, with their name and domain and "Not you?".
// Everyone else: name, email, store website and phone.
function renderBookingFields() {
  if (leadBooking()) {
    return `
      <p class="ka-booking__lead">${escapeHtml(leadLine(state.lead))} <button class="button button--link ka-not-you" type="button" data-action="not-you">${escapeHtml(SESSION_COPY.leadNotYou)}</button></p>
      <div class="ka-fields ka-fields--single">
        ${field('phone', 'Phone', { type: 'tel', autocomplete: 'tel', inputmode: 'tel', help: PHONE_HELP })}
      </div>`;
  }
  const note = state.lead.status === 'rejected' ? `<p class="ka-booking__note" role="status">${escapeHtml(SESSION_COPY.leadRejected)}</p>` : '';
  return `
      ${note}
      <div class="ka-fields">
        ${field('firstName', 'First name', { autocomplete: 'given-name' })}
        ${field('email', 'Work email', { type: 'email', autocomplete: 'email', inputmode: 'email' })}
        ${field('website', 'Store website', { autocomplete: 'url', inputmode: 'url' })}
        ${field('phone', 'Phone', { type: 'tel', autocomplete: 'tel', inputmode: 'tel', help: PHONE_HELP })}
      </div>`;
}

function bookButton(report) {
  return `<button class="button button--primary button--lg ka-button" type="button" data-action="book">${escapeHtml(report.cta)} <span aria-hidden="true">→</span></button>`;
}

// The booking screen's button: disabled until a time is picked, then "Add
// Contact Info" until the details are filled in, then "Book {day} at {time}".
function footerCtaLabel() {
  const slot = selectedSlot();
  if (state.schedule.submitting) return 'Booking…';
  if (slot && !hasContactDetails()) return SESSION_COPY.addDetails;
  if (slot) return `Book ${formatShortDay(slot.start)} at ${formatTime(slot.start)}`;
  return SESSION_COPY.pickTime;
}

// The three priorities: an icon and a short label each.
function renderPriorities(priorities) {
  return `<ol class="ka-priorities">${priorities.map((item) => `
          <li class="ka-priority">${iconNode(item, 'ka-priority__icon')}<span class="ka-priority__label">${escapeHtml(item.title)}</span></li>`).join('')}
        </ol>`;
}

// The call proposition: their pitch line and the booking button (on phones
// as well as desktop).
function renderCall(report) {
  return `
      <section data-ka-reveal class="ka-call surface-dark" aria-labelledby="ka-r-call">
        <div class="ka-call__copy">
          <h2 class="ka-call__title" id="ka-r-call">${escapeHtml(REPORT_COPY.callTitle)}</h2>
          <p class="ka-call__lead">${escapeHtml(report.pitch || REPORT_COPY.callFallback)}</p>
          <p class="ka-call__meta">${renderIcon('clock', 'ka-call__meta-icon')}${escapeHtml(REPORT_COPY.callMeta)}</p>
        </div>
        <div class="ka-actions ka-call__actions">${bookButton(report)}</div>
      </section>`;
}

function renderReport() {
  const report = buildReport(state.answers);
  return `
    <article class="ka-report" data-route="${report.route}">
      <p class="ka-kicker">${escapeHtml(REPORT_COPY.kicker)}</p>
      ${heading(report.headline)}
      <section data-ka-reveal class="ka-report__section ka-opportunity" data-kind="${report.opportunity.kind}" aria-labelledby="ka-r-opportunity">
        <h2 data-ka-words class="ka-report__title" id="ka-r-opportunity">${escapeHtml(REPORT_COPY.opportunityTitle)}</h2>
        ${renderOpportunityFigure(report.opportunity)}
      </section>
      <section data-ka-reveal class="ka-report__section" aria-labelledby="ka-r-first">
        <h2 data-ka-words class="ka-report__title" id="ka-r-first">${escapeHtml(REPORT_COPY.firstFixTitle)}</h2>
        ${renderPriorities(report.priorities)}
      </section>
      ${renderCall(report)}
      <div class="ka-actions" data-ka-footer>${bookButton(report)}</div>
    </article>`;
}

// ── The booking screen ───────────────────────────────────────────────────────
// Open times, then the details: phone only for a known lead, otherwise name,
// email, store website and phone.

function renderBook() {
  return `
    <section class="ka-schedule ka-book">
      <p class="ka-kicker">${escapeHtml(SESSION_COPY.kicker)}</p>
      ${heading(SESSION_COPY.bookTitle)}
      <p class="ka-body">${escapeHtml(SESSION_COPY.meta)}. Times are in ${escapeHtml(timezoneName())}.</p>
      <div class="ka-booking" id="ka-booking-times" tabindex="-1">
        <div data-ka-slots>${renderSlots()}</div>
      </div>
      <div class="ka-booking ka-booking--details">
        <h2 class="ka-booking__title">${escapeHtml(SESSION_COPY.detailsTitle)}</h2>
        <div data-ka-booking-fields>${renderBookingFields()}</div>
        <p class="ka-field__error ka-booking__error" data-ka-booking-error role="alert">${escapeHtml(state.schedule.error)}</p>
      </div>
      <div class="ka-actions" data-ka-footer><button class="button button--primary button--lg ka-button" type="button" data-action="confirm" data-ka-cta${selectedSlot() && !state.schedule.submitting ? '' : ' disabled'}>${escapeHtml(footerCtaLabel())} <span aria-hidden="true">→</span></button></div>
    </section>`;
}

// In-place updates for the booking screen. Each replaces only its own part,
// so typed details and focus are kept.
function updateBookingSlots() {
  const slots = screenRoot.querySelector('[data-ka-slots]');
  if (slots) slots.innerHTML = renderSlots();
}

function updateBookingFields() {
  const fields = screenRoot.querySelector('[data-ka-booking-fields]');
  if (fields) fields.innerHTML = renderBookingFields();
}

function updateBookingError() {
  const error = screenRoot.querySelector('[data-ka-booking-error]');
  if (error) error.textContent = state.schedule.error;
}

function updateFooterCta() {
  const button = footer.querySelector('[data-ka-cta]');
  if (!button) return;
  button.firstChild.textContent = `${footerCtaLabel()} `;
  button.disabled = state.schedule.submitting || !selectedSlot();
}

function updateBooking() {
  if (state.mode !== 'flow' || state.screen !== 'book') return;
  updateBookingSlots();
  updateBookingError();
  updateFooterCta();
}

function scrollToTimes() {
  const times = screenRoot.querySelector('#ka-booking-times');
  if (!times) return;
  times.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
  times.focus({ preventScroll: true });
}

const isAndroid = /Android/i.test(navigator.userAgent);

// Add to calendar: on Android, Google Calendar's add-event page (it opens the
// Calendar app). Elsewhere, the .ics file, which iPhone, iPad and Mac open
// straight in Calendar and Windows opens in Outlook. Google Calendar users on
// other devices get a small link under it.
function renderBooked() {
  const booked = state.booked;
  const start = new Date(booked.iso);
  const when = `${new Intl.DateTimeFormat('en-US', { timeZone: booked.timezone, weekday: 'long', month: 'long', day: 'numeric' }).format(start)} at ${formatTime(start, booked.timezone)}`;
  const report = buildReport(state.answers);
  const calendarHref = isAndroid ? googleCalendarUrl(booked.iso) : calendarFileUrl(booked.iso);
  const inbox = booked.email ? escapeHtml(booked.email) : 'your inbox';
  return `
    <article class="ka-booked">
      <p class="ka-booked__badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" width="22" height="22"><path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </p>
      ${heading(booked.firstName ? `${booked.firstName}, you're booked.` : "You're booked.")}
      <p class="ka-booked__when"><strong>${escapeHtml(when)}</strong> (${escapeHtml(timezoneName(booked.timezone))})</p>
      <p class="ka-body">${escapeHtml(SESSION_COPY.meta)}. The invitation is on its way to ${inbox}.</p>
      ${booked.test ? '<p class="ka-note">Test mode: no calendar event was created.</p>' : ''}
      ${report ? `
      <section class="ka-booked__section" aria-labelledby="ka-cover-title">
        <h2 id="ka-cover-title">We'll focus on</h2>
        ${renderAgenda(report)}
      </section>` : ''}
      <p class="ka-booked__prep">${escapeHtml(BOOKED_COPY.calendar)} ${escapeHtml(BOOKED_COPY.prep)}</p>
      ${isAndroid ? '' : `<p class="ka-inline-action"><a class="button button--link" href="${escapeHtml(googleCalendarUrl(booked.iso))}" target="_blank" rel="noopener">${escapeHtml(BOOKED_COPY.googleCalendar)}</a></p>`}
      <div class="ka-actions" data-ka-footer>
        <a class="button button--primary button--lg ka-button" href="${escapeHtml(calendarHref)}"${isAndroid ? ' target="_blank" rel="noopener"' : ''} data-action="add-to-calendar">${renderIcon('calendar-plus', 'ka-button__icon')}${escapeHtml(BOOKED_COPY.addToCalendar)}</a>
      </div>
    </article>`;
}

// ── Questions ────────────────────────────────────────────────────────────────

function selectAnswer(questionId, value) {
  if (!isValidAnswer(questionId, value)) return;
  const changed = state.answers[questionId] !== value;
  state.answers[questionId] = value;
  // A new owner can rule out the bottleneck picked for the old one (Q8's
  // options follow Q7): clear it so it is asked again.
  if (questionId === 'owner' && state.answers.bottleneck && !isAnswerAllowed('bottleneck', state.answers.bottleneck, state.answers)) {
    state.answers.bottleneck = '';
  }
  persist();

  const form = screenRoot.querySelector(`[data-question="${questionId}"]`);
  form?.querySelectorAll('.ka-option').forEach((option) => {
    option.classList.toggle('is-selected', option.querySelector('input')?.value === value);
  });
  if (isSlider(questionId)) resetSlider(form);

  if (changed) {
    record('answered', { question: questionId, answer: value, answer_label: optionLabel(questionId, value, state.answers) });
  }
}

// Multiple choice: tick or untick one answer. "None of these" and "I'm not
// sure" clear the others, and the others clear them (toggleMultiple), so
// every box is brought in line with the result.
function toggleAnswer(questionId, value, checked) {
  const next = toggleMultiple(questionId, state.answers[questionId], value, checked);
  state.answers[questionId] = next;
  persist();

  const form = screenRoot.querySelector(`[data-question="${questionId}"]`);
  form?.querySelectorAll('.ka-option').forEach((option) => {
    const input = option.querySelector('input');
    const on = next.includes(input?.value);
    if (input) input.checked = on;
    option.classList.toggle('is-selected', on);
  });
  const submit = footer.querySelector('button[type="submit"]');
  if (submit) submit.disabled = next.length === 0;

  record('answered', {
    question: questionId,
    answer: value,
    answer_label: optionLabel(questionId, value),
    selected: checked,
    answers: next,
  });
}

function scheduleAdvance(questionId) {
  window.clearTimeout(state.advanceTimer);
  state.advanceTimer = window.setTimeout(() => {
    if (state.screen === questionId) advance();
  }, ADVANCE_DELAY_MS);
}

// Single choice moves on when an option is chosen deliberately: a tap or
// click, or Space/Enter on the keyboard. Arrow keys also fire click on radios
// but only move the selection, so a keyboard user can look through the
// options first.
screenRoot.addEventListener('pointerdown', (event) => {
  if (event.target.closest('.ka-option')) state.lastIntentAt = Date.now();
});

// The slider's keys move one stop (or five with Page Up/Down), since the
// thumb itself has no fixed step. The first key press from the unset
// position starts at the spec's start.
const SLIDER_KEYS = {
  ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5,
};

screenRoot.addEventListener('keydown', (event) => {
  const slider = event.target.closest('[data-ka-slider]');
  if (slider) {
    const current = Math.round(Number(slider.value));
    let next = null;
    if (event.key in SLIDER_KEYS) next = current + SLIDER_KEYS[event.key];
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = sliderSpec(slider.dataset.kaSlider).steps.length - 1;
    if (next === null) return;
    event.preventDefault();
    updateSlider(slider, next, { snap: true });
    trackSlider(slider);
  }
}, true);

screenRoot.addEventListener('keydown', (event) => {
  const radio = event.target.closest('.ka-option__input[type="radio"]');
  if (!radio) return;
  if (event.key === ' ') {
    state.lastIntentAt = Date.now();
  } else if (event.key === 'Enter') {
    // Enter does not select a radio by itself: select and move on here, and
    // stop the form's implicit submission.
    event.preventDefault();
    selectAnswer(radio.name, radio.value);
    radio.checked = true;
    scheduleAdvance(radio.name);
  }
});

// ── Haptics ──────────────────────────────────────────────────────────────────
// Footer buttons use the same trick as the booking page (booking.js): a
// transparent iOS switch (<input type="checkbox" switch>) laid over the
// button. Tapping it gives iOS Safari's native haptic tick, and its change
// event passes the tap on to the button. The footer never scrolls, so this is
// safe there.
// Never lay a switch over anything in the scrolling area: iOS reads a drag on
// it as dragging the toggle, so the screen can't be scrolled from that spot.
// Answers get a transparent label instead, holding a hidden switch: the label
// has no touch handling, so scrolling works, and a real tap on it still
// toggles the switch. It has to be a real tap: since iOS 26.5 a scripted click
// on a switch gives no haptic (triggerTapHaptic only works before that).
// Android gets a short navigator.vibrate pulse. Keyboard use is unchanged: the
// switches are not focusable and are hidden from assistive technology.

function makeHapticSwitch() {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  return input;
}

const supportsSwitch = 'switch' in HTMLInputElement.prototype;
let hiddenHapticLabel = null;

function triggerTapHaptic() {
  if (typeof navigator.vibrate === 'function') {
    navigator.vibrate(12);
    return;
  }
  if (!supportsSwitch) return;
  if (!hiddenHapticLabel) {
    hiddenHapticLabel = document.createElement('label');
    hiddenHapticLabel.setAttribute('aria-hidden', 'true');
    hiddenHapticLabel.style.display = 'none';
    hiddenHapticLabel.appendChild(makeHapticSwitch());
    document.body.appendChild(hiddenHapticLabel);
  }
  hiddenHapticLabel.click();
}

function attachHapticOverlay(button) {
  if (button.querySelector(':scope > .ka-haptic')) return;
  const input = makeHapticSwitch();
  input.className = 'ka-haptic';
  button.appendChild(input);
  input.addEventListener('click', (event) => event.stopPropagation());
  input.addEventListener('change', () => {
    if (typeof navigator.vibrate === 'function') navigator.vibrate(12);
    if (button.disabled) return;
    button.click();
  });
}

// Only where the switch is the way to get a haptic (iOS).
function attachOptionHaptic(option) {
  const answer = option.querySelector('.ka-option__input');
  if (!answer || option.querySelector(':scope > .ka-option__haptic')) return;
  const label = document.createElement('label');
  label.className = 'ka-option__haptic';
  label.setAttribute('aria-hidden', 'true');
  const input = makeHapticSwitch();
  label.appendChild(input);
  option.appendChild(label);
  input.addEventListener('click', (event) => event.stopPropagation());
  // The inner label takes the tap, so pass it on to the radio or checkbox.
  input.addEventListener('change', (event) => {
    event.stopPropagation();
    answer.click();
  });
}

function mountHaptics() {
  if (supportsSwitch && typeof navigator.vibrate !== 'function') {
    screenRoot.querySelectorAll('.ka-option').forEach(attachOptionHaptic);
  }
  footerInner.querySelectorAll('.ka-button').forEach(attachHapticOverlay);
}

// detail is 0 for keyboard and scripted clicks. A tap on an answer's label
// also clicks its input, so that second click is skipped. Answers with their
// own haptic label have already ticked.
screenRoot.addEventListener('click', (event) => {
  if (!event.detail || event.target.closest('.ka-option__input, .ka-option__haptic')) return;
  if (event.target.closest('.ka-option, .ka-button')) triggerTapHaptic();
});

function toggleShareHelp(button) {
  const panel = document.getElementById(button.getAttribute('aria-controls'));
  if (!panel) return;
  const open = button.getAttribute('aria-expanded') !== 'true';
  button.setAttribute('aria-expanded', String(open));
  panel.dataset.open = String(open);
  panel.querySelector('.ka-share-help__inner')?.toggleAttribute('inert', !open);
  const video = panel.querySelector('video');
  if (video) {
    // Nothing loads until it is first opened.
    if (open && !video.poster) video.poster = video.dataset.poster;
    if (open && !reducedMotion.matches) {
      video.currentTime = 0;
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }
  if (open) {
    track('assessment_share_help_opened');
    // Bring the screenshot into view once it has started to open.
    window.setTimeout(() => panel.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'nearest' }), 120);
  }
}


function startBooking(from) {
  if (state.bookingStarted) return;
  state.bookingStarted = true;
  record('booking_started', { route: bookingRoute(state.answers), tier: leadTier(state.answers), from });
}

function handleClick(event) {
  const input = event.target.closest('.ka-option__input');
  if (input) {
    // Checkboxes are handled on change.
    if (input.type !== 'radio') return;
    selectAnswer(input.name, input.value);
    if (Date.now() - state.lastIntentAt < INTENT_WINDOW_MS) scheduleAdvance(input.name);
    return;
  }

  const action = event.target.closest('[data-action]');
  if (!action || action.disabled) return;
  switch (action.dataset.action) {
    case 'continue':
      advance();
      break;
    case 'skip-email':
      track('assessment_email_skipped');
      show('report');
      break;
    case 'book':
      startBooking(action.closest('#ka-footer') ? 'footer' : 'panel');
      show('book');
      break;
    case 'confirm':
      confirmBooking();
      break;
    case 'toggle-share-help':
      toggleShareHelp(action);
      break;
    case 'add-to-calendar':
      track('assessment_add_to_calendar', { method: isAndroid ? 'google' : 'ics' });
      break;
    case 'retry-times':
      state.schedule.status = 'idle';
      ensureAvailability();
      break;
    case 'select-date':
      state.schedule.date = action.dataset.date;
      state.schedule.iso = '';
      state.schedule.error = '';
      updateBooking();
      screenRoot.querySelector(`[data-date="${action.dataset.date}"]`)?.focus();
      break;
    case 'select-time':
      startBooking('time');
      state.schedule.iso = action.dataset.iso;
      state.schedule.error = '';
      updateBooking();
      screenRoot.querySelector(`[data-iso="${CSS.escape(action.dataset.iso)}"]`)?.focus();
      break;
    case 'not-you':
      clearLead();
      break;
    default:
      break;
  }
}

screenRoot.addEventListener('click', handleClick);
// toggle does not bubble: listen in the capture phase.
screenRoot.addEventListener('toggle', (event) => {
  if (event.target.matches?.('[data-ka-calculation]') && event.target.open) {
    track('assessment_calculation_opened', { screen: state.screen });
  }
}, true);
footer.addEventListener('click', handleClick);

screenRoot.addEventListener('input', (event) => {
  const slider = event.target.closest('[data-ka-slider]');
  if (slider) {
    updateSlider(slider, Number(slider.value));
    return;
  }
  // Booking fields keep their values in state, so in-place updates of the
  // booking section never lose what was typed.
  const contactInput = event.target.closest('[data-ka-contact]');
  if (contactInput && contactInput.name in state.contact) {
    state.contact[contactInput.name] = contactInput.value;
    persist();
    if (!contactErrors()[contactInput.name]) showFieldError(contactInput.name, '');
    updateFooterCta();
  }
});

screenRoot.addEventListener('change', (event) => {
  const slider = event.target.closest('[data-ka-slider]');
  if (slider) {
    // Released: settle the thumb on the stop shown.
    updateSlider(slider, Number(slider.value), { snap: true });
    trackSlider(slider);
    return;
  }
  const input = event.target.closest('.ka-option__input');
  if (!input) return;
  if (input.type === 'checkbox') {
    toggleAnswer(input.name, input.value, input.checked);
  } else {
    selectAnswer(input.name, input.value);
  }
});

screenRoot.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.matches('[data-question]')) {
    if (isValidAnswer(form.dataset.question, state.answers[form.dataset.question])) advance();
    return;
  }
  if (form.id === 'ka-email-form') submitEmail(form);
});

// ── Booking ──────────────────────────────────────────────────────────────────

function normalizeWebsite(value) {
  const trimmed = value.trim().replace(/\s+/g, '');
  if (!trimmed) return '';
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withProtocol);
    return url.hostname.includes('.') ? withProtocol : '';
  } catch {
    return '';
  }
}

function trimmedContact() {
  return Object.fromEntries(Object.entries(state.contact).map(([key, value]) => [key, String(value || '').trim()]));
}

// The message for each booking field shown, '' when the field is fine.
function contactErrors(values = trimmedContact()) {
  const errors = {};
  if (!leadBooking()) {
    errors.firstName = values.firstName.length < 2 ? 'Enter your first name.' : '';
    errors.email = EMAIL_PATTERN.test(values.email) ? '' : 'Enter a valid email.';
    errors.website = normalizeWebsite(values.website) ? '' : 'Enter your store website.';
  }
  errors.phone = values.phone.replace(/\D/g, '').length < 7 ? 'Enter a phone number we can reach.' : '';
  return errors;
}

function hasContactDetails() {
  return Object.values(contactErrors()).every((message) => !message);
}

function showFieldError(name, message) {
  const error = screenRoot.querySelector(`[data-error-for="${name}"]`);
  if (error) error.textContent = message;
  screenRoot.querySelector(`[data-field="${name}"]`)?.classList.toggle('is-invalid', Boolean(message));
}

// Checks the booking fields shown, marks the invalid ones and focuses the
// first. Returns true when they're all fine. The first tap on "Add Contact
// Info" only takes them to the empty fields, without marking those as errors.
function validateBookingFields() {
  const values = trimmedContact();
  const firstAsk = !state.schedule.askedForDetails;
  state.schedule.askedForDetails = true;

  let firstInvalid = null;
  for (const [name, message] of Object.entries(contactErrors(values))) {
    showFieldError(name, firstAsk && !values[name] ? '' : message);
    if (message && !firstInvalid) firstInvalid = screenRoot.querySelector(`#ka-${name}`);
  }
  if (firstInvalid) {
    firstInvalid.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
    firstInvalid.focus({ preventScroll: true });
    return false;
  }
  state.contact = { ...values, website: leadBooking() ? values.website : normalizeWebsite(values.website) };
  persist();
  return true;
}

function mergeSlots(slots) {
  const seen = new Set(state.schedule.slots.map((slot) => slot.iso));
  slots.forEach((slot) => {
    if (!seen.has(slot.iso)) {
      seen.add(slot.iso);
      state.schedule.slots.push(slot);
    }
  });
  state.schedule.slots.sort((a, b) => a.start - b.start);
}

async function ensureAvailability() {
  if (state.schedule.status !== 'idle') return;
  state.schedule.status = 'loading';
  updateBooking();
  try {
    mergeSlots(await fetchAvailability({ fromDay: 0, days: DAYS_SHOWN }));
    state.schedule.status = 'ready';
  } catch {
    state.schedule.status = 'error';
  }
  updateBooking();
}

async function confirmBooking() {
  const slot = selectedSlot();
  if (!slot || state.schedule.submitting) return;
  if (!validateBookingFields()) return;

  const withLead = leadBooking();
  state.schedule.submitting = true;
  state.schedule.error = '';
  updateBooking();

  try {
    const result = await bookSlot({
      startIso: slot.iso,
      timezone: state.timezone,
      contact: state.contact,
      answers: answerSummary(state.answers),
      lead: withLead ? state.lead.code : null,
    });
    state.booked = {
      iso: slot.iso,
      timezone: state.timezone,
      firstName: withLead ? state.lead.firstName : state.contact.firstName,
      // A lead's email never reaches the page.
      email: withLead ? '' : state.contact.email,
      test: Boolean(result?.test || isTestBooking()),
    };
    persist();
    if (!withLead) identify(state.contact.email, { first_name: state.contact.firstName, phone: state.contact.phone, website: state.contact.website });
    record('booked', {
      ...answerProperties(),
      revenue: revenueAmount(state.answers),
      route: bookingRoute(state.answers),
      tier: leadTier(state.answers),
      meeting_start: slot.iso,
      timezone: state.timezone,
      booked_with_lead: withLead,
      // false when Calendly only took the booking without the answers
      // question: the answers then live only in the assessment record.
      answers_in_calendly: result?.answersIncluded !== false,
      test: state.booked.test,
    });
    state.schedule.submitting = false;
    show('booked');
  } catch (error) {
    state.schedule.submitting = false;
    record('booking_failed', { status: error?.status || null, code: error?.code || null });
    if (error?.code === 'lead-rejected') {
      // The booking endpoint doesn't take the code (yet): ask for the
      // details, starting from what the link told us.
      state.lead.status = 'rejected';
      state.contact.firstName ||= state.lead.firstName;
      state.contact.website ||= state.lead.domain;
      state.schedule.error = '';
      persist();
      updateBookingFields();
      updateBooking();
      screenRoot.querySelector('#ka-firstName')?.focus();
      return;
    }
    state.schedule.error = error?.message || 'We could not book that time. Try again.';
    if (error?.code === 'slot-taken') {
      // The slot was taken: reload the calendar.
      clearAvailabilityCache();
      state.schedule = { ...state.schedule, status: 'idle', slots: [], iso: '' };
      ensureAvailability();
      scrollToTimes();
      return;
    }
    updateBooking();
  }
}

// ── Start, back and exit ─────────────────────────────────────────────────────

startButtons.forEach((button) => {
  button.addEventListener('click', (event) => {
    event.preventDefault();
    const resumed = hasProgress();
    record('started', { resumed, cta_location: button.dataset.kaStart || '' });
    show(resumed ? resumeScreen() : SCREEN_IDS[0]);
  });
});

// Mobile sticky CTA: shown once the hero's button is above the viewport, and
// hidden again once the final CTA is on screen, so only one shows at a time.
// CSS keeps it off on wider screens.
const stickyCta = document.getElementById('ka-sticky-cta');
const heroStart = document.querySelector('[data-ka-start="hero"]');
const finalStart = document.querySelector('[data-ka-start="final"]');
let stickyQueued = false;

function updateStickyCta() {
  stickyQueued = false;
  if (!stickyCta || !heroStart) return;
  const pastHero = heroStart.getBoundingClientRect().bottom < 0;
  const atFinal = finalStart ? finalStart.getBoundingClientRect().top < window.innerHeight : false;
  stickyCta.classList.toggle('is-visible', state.mode === 'landing' && pastHero && !atFinal);
}

function queueStickyCta() {
  if (stickyQueued) return;
  stickyQueued = true;
  requestAnimationFrame(updateStickyCta);
}

window.addEventListener('scroll', queueStickyCta, { passive: true });
window.addEventListener('resize', queueStickyCta);

backButton.addEventListener('click', goBack);

exitButton.addEventListener('click', () => {
  track('assessment_exited', { step: state.screen });
  showLanding();
});

// ── Boot ─────────────────────────────────────────────────────────────────────

restore();
startLeadLookup();
// A refresh stays on the screen in the hash. show() falls back to the
// furthest screen the stored answers allow, if that one can't be entered.
const requested = hashScreen();
if (requested) {
  show(requested, { push: false });
} else {
  showLanding({ push: false });
}
track('assessment_viewed', { resumable: hasProgress() });
