// Flow engine for the Klaviyo growth assessment (/klaviyo-assessment).
//
// The page has two modes:
//   landing: the hero, the start button and the proof below it.
//   flow:    one screen at a time, with progress, back and exit.
//
// Copy and rules come from content.mjs. Calendly calls go through
// booking-api.mjs. Answers persist in sessionStorage, so going back, exiting
// or reloading keeps them. Each screen gets a URL hash and a history entry,
// so the browser back button moves through the flow too.
//
// Styling hooks: body[data-ka-mode], body[data-ka-screen],
// #ka-screen[data-ka-direction="forward|back"], .is-selected on options and
// --ka-progress (0 to 1) on #ka-progress.

import posthog from 'posthog-js';
import {
  ASSESSMENT_SCREEN_COUNT,
  AT_BENCHMARK_LEAD,
  BOOKED_COPY,
  BENCHMARK_SHARE,
  NINETY_DAYS,
  OPPORTUNITY_COPY,
  PERCEPTION_LEAD,
  PROCESS_COPY,
  QUESTIONS,
  QUESTION_IDS,
  REPORT_COPY,
  REVENUE_DEFAULT,
  REVENUE_STEPS,
  SCREEN_IDS,
  SESSION_COPY,
  SHARE_HELP,
  buildReport,
  calendarFileUrl,
  canEnter,
  executionScreen,
  formatCompact,
  formatPercent,
  formatRange,
  formatRevenue,
  formatUsd,
  furthestScreen,
  googleCalendarUrl,
  isMultiple,
  isSlider,
  isValidAnswer,
  nextScreen,
  normalizeAnswer,
  optionLabel,
  previousScreen,
  isAnswerAllowed,
  processObservations,
  questionOptions,
  progressFor,
  revenueOpportunity,
  sessionAgenda,
} from './content.mjs';
import {
  MAX_DAYS_AHEAD,
  bookSlot,
  clearAvailabilityCache,
  fetchAvailability,
  isTestBooking,
} from './booking-api.mjs';
import { renderIcon } from './icons.mjs';

// posthog-init.mjs awaits its recorder before calling posthog.init. Importing
// it here resolves once that has finished, so events wait for PostHog without
// holding up the flow. It is the same module instance the page already loads.
const analyticsReady = import('../posthog-init.mjs').catch(() => null);

const STORAGE_KEY = 'essence-klaviyo-assessment';
const ASSESSMENT_VERSION = 'v3';
const ADVANCE_DELAY_MS = 280;
const INTENT_WINDOW_MS = 800;
const DAYS_PER_FETCH = 14;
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

const state = {
  mode: 'landing',
  screen: SCREEN_IDS[0],
  answers: Object.fromEntries(QUESTION_IDS.map((id) => [id, ''])),
  contact: { firstName: '', email: '', website: '', phone: '' },
  contactComplete: false,
  booked: null,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York',
  schedule: { status: 'idle', slots: [], daysLoaded: 0, date: '', iso: '', error: '', submitting: false },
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
  const payload = { assessment_version: ASSESSMENT_VERSION, ...properties };
  analyticsReady.then(() => {
    try {
      posthog.capture(event, payload);
    } catch {
      // Analytics must never break the flow.
    }
  });
}

function context() {
  return { answers: state.answers, contactComplete: state.contactComplete, booked: Boolean(state.booked) };
}

function persist() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
      screen: state.screen,
      answers: state.answers,
      contact: state.contact,
      contactComplete: state.contactComplete,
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

function restore() {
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
    state.contactComplete = Boolean(stored.contactComplete);
    state.booked = stored.booked && stored.booked.iso ? stored.booked : null;
    if (typeof stored.screen === 'string') state.screen = stored.screen;
  } catch {
    // Ignore unreadable storage.
  }
}

function hasProgress() {
  return QUESTION_IDS.some((id) => isValidAnswer(id, state.answers[id])) || Boolean(state.booked);
}

function resumeScreen() {
  if (state.booked) return 'booked';
  return canEnter(state.screen, context()) ? state.screen : furthestScreen(context());
}

function formatDay(date) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: state.timezone, weekday: 'long', month: 'long', day: 'numeric',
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
}

function advance() {
  const next = nextScreen(state.screen);
  if (next) show(next);
}

function goBack() {
  if (state.screen === 'booked') return;
  const previous = previousScreen(state.screen) || 'landing';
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

  const value = progressFor(state.screen);
  progress.style.setProperty('--ka-progress', String(value));
  progress.setAttribute('aria-valuenow', String(Math.round(value * 100)));
  const position = SCREEN_IDS.indexOf(state.screen) + 1;
  const index = position <= ASSESSMENT_SCREEN_COUNT ? position : 0;
  stepCount.textContent = index ? `${index} / ${ASSESSMENT_SCREEN_COUNT}` : '';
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
    flowBody.scrollTo({ top: 0 });
    screenRoot.querySelector('[data-ka-heading]')?.focus({ preventScroll: true });
    track('assessment_step_viewed', { step: state.screen, step_index: index || null });
    if (state.screen === 'report' && !state.completedTracked) {
      state.completedTracked = true;
      track('assessment_completed', { ...answerProperties(), route: buildReport(state.answers)?.route });
    }
  }

  if (state.screen === 'schedule') ensureAvailability();
}

// Re-render the current screen in place: no scroll, focus or step event.
function refresh() {
  render({ focus: false, direction: screenRoot.dataset.kaDirection || 'forward' });
}

function syncStartButtons() {
  startButtons.forEach((button) => {
    const label = button.querySelector('[data-ka-start-label]') || button;
    if (!button.dataset.kaStartText) button.dataset.kaStartText = label.textContent;
    label.textContent = hasProgress() ? 'Continue my assessment' : button.dataset.kaStartText;
  });
}

function answerProperties() {
  return Object.fromEntries(QUESTION_IDS.map((id) => [id, state.answers[id]]));
}

function heading(text, level = 1, { strong, underline } = {}) {
  let html = escapeHtml(text);
  if (strong) html = html.replace(escapeHtml(strong), (match) => `<strong>${match}</strong>`);
  if (underline) html = html.replace(escapeHtml(underline), (match) => `<span class="ka-underline">${match}</span>`);
  return `<h${level} class="ka-title" data-ka-heading tabindex="-1">${html}</h${level}>`;
}

function continueButton(label = 'Continue') {
  return `<div class="ka-actions" data-ka-footer><button class="button button--primary button--lg ka-button" type="button" data-action="continue">${escapeHtml(label)} <span aria-hidden="true">→</span></button></div>`;
}

function renderScreen(id) {
  if (QUESTIONS[id]) return renderQuestion(id);
  switch (id) {
    case 'opportunity':
      return renderOpportunityScreen();
    case 'process':
      return renderProcess();
    case 'execution':
      return renderExecution();
    case 'report':
      return renderReport();
    case 'details':
      return renderDetails();
    case 'schedule':
      return renderSchedule();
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

// "I'm not sure" on Q1: a disclosure under the answers with a screenshot of
// where Klaviyo shows the share. It is not an answer itself.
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

// Revenue: a slider over REVENUE_STEPS. The thumb moves freely (step="any")
// for a smooth drag and the amount snaps to the nearest stop; arrow keys move
// one stop at a time. Continue takes the amount shown, so the default counts
// if left alone.
function sliderIndex(amount) {
  const index = REVENUE_STEPS.indexOf(amount);
  return index >= 0 ? index : REVENUE_STEPS.indexOf(REVENUE_DEFAULT);
}

function renderSliderQuestion(id) {
  const question = QUESTIONS[id];
  const answer = state.answers[id];
  const amount = typeof answer === 'number' ? answer : REVENUE_DEFAULT;
  const index = sliderIndex(amount);
  const last = REVENUE_STEPS.length - 1;
  return `
    <form class="ka-question ka-question--slider" id="ka-question-form" data-question="${id}" data-slider novalidate>
      <fieldset class="ka-question__fieldset">
        <legend class="ka-question__legend">${heading(question.title)}</legend>
        ${question.help ? `<p class="ka-question__help">${escapeHtml(question.help)}</p>` : ''}
        <div class="ka-slider" style="--ka-fill:${(index / last).toFixed(4)}">
          <p class="ka-slider__readout" aria-hidden="true"><output class="ka-slider__value" data-ka-slider-value>${escapeHtml(formatRevenue(REVENUE_STEPS[index]))}</output><span class="ka-slider__per">a month</span></p>
          <input class="ka-slider__input" type="range" min="0" max="${last}" step="any" value="${index}"
            aria-label="Average monthly online store revenue" aria-valuetext="${escapeHtml(`${formatRevenue(REVENUE_STEPS[index])} a month`)}" data-ka-slider="${id}" />
          <div class="ka-slider__scale" aria-hidden="true"><span>${escapeHtml(formatRevenue(REVENUE_STEPS[0]))}</span><span>${escapeHtml(formatRevenue(REVENUE_STEPS[last]))}</span></div>
        </div>
      </fieldset>
      <div class="ka-actions" data-ka-footer>
        <button class="button button--primary button--lg ka-button" type="submit" form="ka-question-form">Continue <span aria-hidden="true">→</span></button>
      </div>
    </form>`;
}

// Show the slider at a position (a fractional stop index while dragging) and
// record the stop it rounds to.
function updateSlider(input, position, { snap = false } = {}) {
  const last = REVENUE_STEPS.length - 1;
  const clamped = Math.min(last, Math.max(0, position));
  const index = Math.round(clamped);
  const amount = REVENUE_STEPS[index];
  if (snap) input.value = String(index);
  const slider = input.closest('.ka-slider');
  slider.style.setProperty('--ka-fill', ((snap ? index : clamped) / last).toFixed(4));
  const text = formatRevenue(amount);
  const output = slider.querySelector('[data-ka-slider-value]');
  if (output.textContent !== text) output.textContent = text;
  input.setAttribute('aria-valuetext', `${text} a month`);

  const questionId = input.dataset.kaSlider;
  if (state.answers[questionId] !== amount) {
    state.answers[questionId] = amount;
    persist();
  }
}

function trackSlider(input) {
  const questionId = input.dataset.kaSlider;
  const amount = state.answers[questionId];
  if (input.dataset.kaTracked === String(amount)) return;
  input.dataset.kaTracked = String(amount);
  track('assessment_answered', { question: questionId, answer: amount, answer_label: optionLabel(questionId, amount) });
}

function renderPoints(points, ordered = false) {
  const tag = ordered ? 'ol' : 'ul';
  return `<${tag} class="ka-points">${points.map((point, index) => `
        <li class="ka-point">
          <span class="ka-point__index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
          <strong class="ka-point__title">${escapeHtml(point.title)}</strong>
          <span class="ka-point__detail">${escapeHtml(point.detail)}</span>
        </li>`).join('')}
      </${tag}>`;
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

function countUpRange({ low, high }) {
  const usd = (amount, prefix = '$') => countUp(Math.round(amount), { prefix, compact: true });
  if (low !== null && high !== null) return `${usd(low, '+$')}<span class="ka-range-word ka-range-word--mid">to</span>${usd(high)}`;
  if (high !== null) return `<span class="ka-range-word">up to </span>${usd(high)}`;
  if (low !== null) return usd(low, '+$');
  return '';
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

// Horizontal bars: [{ label, value, width (0–1), accent, badge }].
function renderBars(rows, ariaLabel) {
  return `
      <div class="ka-bars" role="img" aria-label="${escapeHtml(ariaLabel)}">
        ${rows.map((row) => `
        <div class="ka-bars__row${row.accent ? ' is-accent' : ''}">
          <span class="ka-bars__value">${row.badge ? `<span class="ka-bars__badge">${escapeHtml(row.badge)}</span>` : ''}<span>${escapeHtml(row.value)}</span></span>
          <span class="ka-bars__track"><span class="ka-bars__bar" style="--ka-bar:${Math.max(0.02, Math.min(1, row.width)).toFixed(4)}"></span></span>
          <span class="ka-bars__label">${escapeHtml(row.label)}</span>
        </div>`).join('')}
      </div>`;
}

function renderOpportunityFigure(opportunity) {
  const percent = formatPercent(BENCHMARK_SHARE);

  if (opportunity.kind === 'gap') {
    const { monthly, annual, example } = opportunity;
    const hasRange = monthly.low !== null || monthly.high !== null;
    const amount = hasRange ? countUpRange(monthly) : countUp(Math.round(example.monthly), { prefix: '$' });
    const exampleLabel = `${example.revenueIsExample ? 'Example' : 'Midpoint example'}: ${formatUsd(example.revenue)} a month at ${formatPercent(example.share, 1)}`;
    const yearly = hasRange && (annual.low !== null || annual.high !== null)
      ? formatRange(annual)
      : `About ${formatUsd(example.annual)}`;
    return `
      <div class="ka-visual ka-scenario__hero">
        <p class="ka-scenario__amount">${amount}</p>
        <p class="ka-scenario__per">more Klaviyo-attributed revenue a month${hasRange ? '' : ` (${escapeHtml(exampleLabel.toLowerCase())})`}</p>
      </div>
      ${renderBars([
        { label: 'Klaviyo now', value: formatUsd(example.current), width: example.current / example.target },
        { label: `At ${percent}`, value: formatUsd(example.target), width: 1, accent: true, badge: example.relativeIncrease ? `+${Math.round(example.relativeIncrease * 100)}%` : '' },
      ], `Klaviyo-attributed revenue a month: ${formatUsd(example.current)} now, ${formatUsd(example.target)} at ${percent}`)}
      <p class="ka-scenario__annual"><span><strong>${escapeHtml(yearly.startsWith('$') ? `+${yearly}` : yearly)}</strong> a year</span></p>`;
  }


  if (opportunity.kind === 'at-benchmark') {
    return `
      ${renderBars([
        { label: 'You', value: '35%+', width: 1, accent: true },
        { label: 'Our clients', value: percent, width: 1 },
      ], `Klaviyo share of store revenue: 35% or more for you, ${percent} on average for our clients`)}
      ${renderTiles({ title: AT_BENCHMARK_LEAD, items: OPPORTUNITY_COPY.atBenchmarkNext })}`;
  }
  return '';
}

function opportunityTitle(opportunity) {
  if (opportunity.kind === 'at-benchmark') return OPPORTUNITY_COPY.atBenchmarkTitle;
  return OPPORTUNITY_COPY.gapTitle;
}

function renderOpportunityScreen() {
  const opportunity = revenueOpportunity(state.answers);
  const lead = PERCEPTION_LEAD[state.answers.perception];
  return `
    <article class="ka-insight ka-opportunity" data-kind="${opportunity.kind}">
      ${heading(opportunityTitle(opportunity), 1, { strong: formatPercent(BENCHMARK_SHARE), underline: 'average' })}
      ${lead ? `<p class="ka-lead">${escapeHtml(lead)}</p>` : ''}
      ${renderOpportunityFigure(opportunity)}
      ${continueButton()}
    </article>`;
}

// ── Screen 8: the current process ────────────────────────────────────────────

const STATUS_ICONS = { strength: 'circle-check', investigate: 'circle-help', gap: 'circle-alert' };

function renderProcess() {
  const { title, observations } = processObservations(state.answers);
  return `
    <article class="ka-insight ka-process">
      ${heading(title)}
      <ul class="ka-visual ka-observations">
        ${observations.map((item) => `
        <li class="ka-observation" data-status="${item.status}">
          <div class="ka-observation__top">
            ${iconNode(item, 'ka-observation__icon')}
            <span class="ka-observation__area">${escapeHtml(item.title)}</span>
            <span class="ka-observation__status">${renderIcon(STATUS_ICONS[item.status], 'ka-observation__status-icon')}${escapeHtml(PROCESS_COPY.statusLabels[item.status])}</span>
          </div>
          <p class="ka-observation__said">${escapeHtml(item.said)}</p>
          <p class="ka-observation__next">${escapeHtml(item.next)}</p>
        </li>`).join('')}
      </ul>
      ${continueButton()}
    </article>`;
}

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

// ── Screen 14: the report ────────────────────────────────────────────────────

function bookButton(variant = 'primary') {
  return `<button class="button button--${variant} button--lg ka-button" type="button" data-action="book">${escapeHtml(SESSION_COPY.cta)} <span aria-hidden="true">→</span></button>`;
}

function renderAgenda(report) {
  return `<ul class="ka-agenda">${sessionAgenda(report).map((item) => `
          <li><span class="ka-agenda__label">${escapeHtml(item.label)}</span><span class="ka-agenda__text">${escapeHtml(item.text)}</span></li>`).join('')}
        </ul>`;
}

// Everyone gets the same invitation: the dark gradient panel. The route
// (book or soft) is still worked out, for analytics only.
function renderSession(report) {
  return `
      <section data-ka-reveal class="ka-session ka-session--book surface-dark" aria-labelledby="ka-session-title">
        <p class="ka-session__meta">${renderIcon('clock', 'ka-session__meta-icon')}${escapeHtml(SESSION_COPY.meta)}</p>
        <h2 data-ka-words class="ka-session__title" id="ka-session-title">${escapeHtml(SESSION_COPY.title)}</h2>
        ${renderAgenda(report)}
        <div class="ka-actions">${bookButton()}</div>
      </section>`;
}

function renderReport() {
  const report = buildReport(state.answers);
  const list = (items, className = '') => `<ul class="ka-report__list${className}">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
  return `
    <article class="ka-report" data-route="${report.route}">
      <p class="ka-kicker">${escapeHtml(REPORT_COPY.kicker)}</p>
      ${heading(report.headline)}
      <section data-ka-reveal class="ka-report__section ka-opportunity" data-kind="${report.opportunity.kind}" aria-labelledby="ka-r-opportunity">
        <h2 data-ka-words class="ka-report__title" id="ka-r-opportunity">${escapeHtml(REPORT_COPY.opportunityTitle)}</h2>
        ${renderOpportunityFigure(report.opportunity)}
      </section>
      <section data-ka-reveal class="ka-report__section" aria-labelledby="ka-r-told">
        <h2 data-ka-words class="ka-report__title" id="ka-r-told">${escapeHtml(REPORT_COPY.toldTitle)}</h2>
        ${list(report.told)}
        ${report.working.length ? `
        <h3 class="ka-report__subtitle">${escapeHtml(REPORT_COPY.workingTitle)}</h3>
        ${list(report.working, ' is-working')}` : ''}
      </section>
      <section data-ka-reveal class="ka-report__section" aria-labelledby="ka-r-priorities">
        <h2 data-ka-words class="ka-report__title" id="ka-r-priorities">${escapeHtml(REPORT_COPY.prioritiesTitle)}</h2>
        ${renderPoints(report.priorities, true)}
      </section>
      <section data-ka-reveal class="ka-report__section" aria-labelledby="ka-r-help">
        <h2 data-ka-words class="ka-report__title" id="ka-r-help">${escapeHtml(REPORT_COPY.helpTitle)}</h2>
        <p class="ka-report__support"><strong>${escapeHtml(report.support.title)}.</strong> ${escapeHtml(report.support.detail)}</p>
        ${renderProof(report.proof)}
      </section>
      <section data-ka-reveal class="ka-report__section" aria-labelledby="ka-r-ninety">
        <h2 data-ka-words class="ka-report__title" id="ka-r-ninety">${escapeHtml(REPORT_COPY.ninetyTitle)}</h2>
        ${renderSteps({ items: NINETY_DAYS })}
        <p class="ka-bars__note ka-report__note">${escapeHtml(REPORT_COPY.ninetyNote)}</p>
      </section>
      ${renderSession(report)}
      <div class="ka-actions" data-ka-footer>${bookButton()}</div>
    </article>`;
}

function field(name, label, { type = 'text', autocomplete = '', inputmode = '', help = '' } = {}) {
  return `
        <div class="ka-field" data-field="${name}">
          <label class="ka-field__label" for="ka-${name}">${escapeHtml(label)}</label>
          <input class="ka-field__input" id="ka-${name}" name="${name}" type="${type}"${autocomplete ? ` autocomplete="${autocomplete}"` : ''}${inputmode ? ` inputmode="${inputmode}"` : ''} value="${escapeHtml(state.contact[name])}" required />
          ${help ? `<p class="ka-field__help">${escapeHtml(help)}</p>` : ''}
          <p class="ka-field__error" data-error-for="${name}" role="alert"></p>
        </div>`;
}

function renderDetails() {
  return `
    <form class="ka-details" id="ka-details-form" novalidate>
      <p class="ka-kicker">${escapeHtml(SESSION_COPY.kicker)}</p>
      ${heading('Where should we send the calendar invitation?')}
      <p class="ka-body">You'll pick a time next. We use these details to arrange the session. See our <a href="/booking/privacy">privacy policy</a>.</p>
      <div class="ka-fields">
        ${field('firstName', 'First name', { autocomplete: 'given-name' })}
        ${field('email', 'Work email', { type: 'email', autocomplete: 'email', inputmode: 'email' })}
        ${field('website', 'Store website', { autocomplete: 'url', inputmode: 'url' })}
        ${field('phone', 'Phone', { type: 'tel', autocomplete: 'tel', inputmode: 'tel', help: 'Include your country code, for example +1.' })}
      </div>
      <div class="ka-actions" data-ka-footer>
        <button class="button button--primary button--lg ka-button" type="submit" form="ka-details-form">Continue to pick a time <span aria-hidden="true">→</span></button>
      </div>
    </form>`;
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

function renderSchedule() {
  const { status, error, submitting } = state.schedule;
  const days = slotsByDay();
  if (state.schedule.date && !days.has(state.schedule.date)) state.schedule.date = '';
  if (!state.schedule.date && days.size) state.schedule.date = days.keys().next().value;

  let body = '';
  if (status === 'loading' && !days.size) {
    body = '<p class="ka-status" role="status">Loading available times…</p>';
  } else if (status === 'error' && !days.size) {
    body = `
      <p class="ka-status" role="alert">We could not load the calendar.</p>
      <div class="ka-actions"><button class="button button--secondary" type="button" data-action="retry-times">Try again</button></div>`;
  } else if (!days.size) {
    body = `<p class="ka-status">There are no open times in the next few weeks. Email <a href="mailto:${SESSION_COPY.email}">${SESSION_COPY.email}</a> and we'll find one.</p>`;
  } else {
    const dayButtons = Array.from(days.entries()).map(([key, slots]) => `
          <li><button class="ka-day${key === state.schedule.date ? ' is-selected' : ''}" type="button" data-action="select-date" data-date="${key}" aria-pressed="${key === state.schedule.date}">${escapeHtml(formatDay(slots[0].start))}</button></li>`).join('');
    const timeButtons = (days.get(state.schedule.date) || []).map((slot) => `
          <li><button class="ka-time${slot.iso === state.schedule.iso ? ' is-selected' : ''}" type="button" data-action="select-time" data-iso="${escapeHtml(slot.iso)}" aria-pressed="${slot.iso === state.schedule.iso}">${escapeHtml(formatTime(slot.start))}</button></li>`).join('');
    const selected = state.schedule.slots.find((slot) => slot.iso === state.schedule.iso);
    const more = state.schedule.daysLoaded < MAX_DAYS_AHEAD
      ? `<button class="button button--link ka-more" type="button" data-action="more-dates"${status === 'loading' ? ' disabled' : ''}>${status === 'loading' ? 'Loading…' : 'Show later dates'}</button>`
      : '';

    body = `
      <div class="ka-scheduler">
        <section class="ka-scheduler__days" aria-labelledby="ka-days-title">
          <h2 class="ka-scheduler__title" id="ka-days-title">Date</h2>
          <ul class="ka-scheduler__list">${dayButtons}
          </ul>
          ${more}
        </section>
        <section class="ka-scheduler__times" aria-labelledby="ka-times-title">
          <h2 class="ka-scheduler__title" id="ka-times-title">Time</h2>
          <ul class="ka-scheduler__list">${timeButtons}
          </ul>
        </section>
      </div>
      <p class="ka-field__error" role="alert">${escapeHtml(error)}</p>
      <div class="ka-actions" data-ka-footer>
        <button class="button button--primary button--lg ka-button" type="button" data-action="confirm"${!selected || submitting ? ' disabled' : ''}>${submitting ? 'Booking…' : selected ? `Book ${escapeHtml(formatDay(selected.start))} at ${escapeHtml(formatTime(selected.start))}` : 'Pick a time'}</button>
      </div>`;
  }

  return `
    <section class="ka-schedule">
      <p class="ka-kicker">${escapeHtml(SESSION_COPY.kicker)}</p>
      ${heading('Pick a time that works for you')}
      <p class="ka-body">${escapeHtml(SESSION_COPY.meta)}. Times are in ${escapeHtml(timezoneName())}.</p>
      ${body}
    </section>`;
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
  return `
    <article class="ka-booked">
      <p class="ka-booked__badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" width="22" height="22"><path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </p>
      ${heading(`${booked.firstName}, you're booked.`)}
      <p class="ka-booked__when"><strong>${escapeHtml(when)}</strong> (${escapeHtml(timezoneName(booked.timezone))})</p>
      <p class="ka-body">${escapeHtml(SESSION_COPY.meta)}. The invitation is on its way to ${escapeHtml(booked.email)}.</p>
      ${booked.test ? '<p class="ka-note">Test mode: no calendar event was created.</p>' : ''}
      ${report ? `
      <section class="ka-booked__section" aria-labelledby="ka-cover-title">
        <h2 id="ka-cover-title">We'll focus on</h2>
        ${renderAgenda(report)}
      </section>` : ''}
      <p class="ka-booked__prep">${escapeHtml(BOOKED_COPY.prep)}</p>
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

  if (changed) {
    track('assessment_answered', { question: questionId, answer: value, answer_label: optionLabel(questionId, value, state.answers) });
  }
}

// Multiple choice: add or remove a value, keeping the order of picking so the
// first pick stays first.
function toggleAnswer(questionId, value, checked) {
  const current = normalizeAnswer(questionId, state.answers[questionId]);
  const next = checked
    ? (current.includes(value) ? current : [...current, value])
    : current.filter((item) => item !== value);
  state.answers[questionId] = next;
  persist();

  const form = screenRoot.querySelector(`[data-question="${questionId}"]`);
  form?.querySelectorAll('.ka-option').forEach((option) => {
    option.classList.toggle('is-selected', next.includes(option.querySelector('input')?.value));
  });
  const submit = footer.querySelector('button[type="submit"]');
  if (submit) submit.disabled = next.length === 0;

  track('assessment_answered', {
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
// thumb itself has no fixed step.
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
    else if (event.key === 'End') next = REVENUE_STEPS.length - 1;
    if (next === null) return;
    event.preventDefault();
    updateSlider(slider, next, { snap: true });
    trackSlider(slider);
    return;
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
// The same trick as the booking page (booking.js): a transparent iOS switch
// (<input type="checkbox" switch>) laid over each answer and main button.
// Tapping a switch gives iOS Safari's native haptic tick; its change event
// then passes the tap on to the answer or button underneath. Android gets a
// short navigator.vibrate pulse instead. Keyboard use is unchanged: the
// switches are not focusable and are hidden from assistive technology.

function triggerWebHaptic() {
  if (typeof navigator.vibrate === 'function') navigator.vibrate(12);
}

function activateHapticHost(host) {
  if (host instanceof HTMLButtonElement) {
    if (!host.disabled) host.click();
    return;
  }
  if (host instanceof HTMLAnchorElement) {
    host.click();
    return;
  }
  // An answer: a label around its radio or checkbox. A tap on the switch does
  // not reach the label's input, so select it here.
  host.querySelector('.ka-option__input')?.click();
}

function attachHapticOverlay(host) {
  if (host.querySelector(':scope > .ka-haptic')) return;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.className = 'ka-haptic';
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  host.appendChild(input);
  input.addEventListener('click', (event) => event.stopPropagation());
  input.addEventListener('change', () => {
    triggerWebHaptic();
    activateHapticHost(host);
  });
}

function mountHaptics() {
  for (const root of [screenRoot, footerInner]) {
    root.querySelectorAll('.ka-option, .ka-button').forEach(attachHapticOverlay);
  }
}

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
    case 'book':
      track('assessment_booking_started', { route: buildReport(state.answers)?.route, from: action.closest('#ka-footer') ? 'footer' : 'panel' });
      show('details');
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
    case 'more-dates':
      loadMoreAvailability();
      break;
    case 'select-date':
      state.schedule.date = action.dataset.date;
      state.schedule.iso = '';
      state.schedule.error = '';
      refresh();
      screenRoot.querySelector(`[data-date="${action.dataset.date}"]`)?.focus();
      break;
    case 'select-time':
      state.schedule.iso = action.dataset.iso;
      state.schedule.error = '';
      refresh();
      footer.querySelector('[data-action="confirm"]')?.focus();
      break;
    case 'confirm':
      confirmBooking();
      break;
    default:
      break;
  }
}

screenRoot.addEventListener('click', handleClick);
footer.addEventListener('click', handleClick);

screenRoot.addEventListener('input', (event) => {
  const slider = event.target.closest('[data-ka-slider]');
  if (slider) updateSlider(slider, Number(slider.value));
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
    // A slider left at its default still answers with the amount shown.
    const slider = form.querySelector('[data-ka-slider]');
    if (slider && !isValidAnswer(form.dataset.question, state.answers[form.dataset.question])) {
      updateSlider(slider, Number(slider.value), { snap: true });
      trackSlider(slider);
    }
    if (isValidAnswer(form.dataset.question, state.answers[form.dataset.question])) advance();
    return;
  }
  if (form.id === 'ka-details-form') submitDetails(form);
});

// ── Details ──────────────────────────────────────────────────────────────────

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

function submitDetails(form) {
  const values = {
    firstName: form.firstName.value.trim(),
    email: form.email.value.trim(),
    website: form.website.value.trim(),
    phone: form.phone.value.trim(),
  };
  const errors = {
    firstName: values.firstName.length < 2 ? 'Enter your first name.' : '',
    email: EMAIL_PATTERN.test(values.email) ? '' : 'Enter a valid email.',
    website: normalizeWebsite(values.website) ? '' : 'Enter your store website.',
    phone: values.phone.replace(/\D/g, '').length < 7 ? 'Enter a phone number we can reach.' : '',
  };

  let firstInvalid = null;
  Object.entries(errors).forEach(([name, message]) => {
    const error = form.querySelector(`[data-error-for="${name}"]`);
    if (error) error.textContent = message;
    form.querySelector(`[data-field="${name}"]`)?.classList.toggle('is-invalid', Boolean(message));
    if (message && !firstInvalid) firstInvalid = form[name];
  });

  state.contact = { ...values, website: normalizeWebsite(values.website) || values.website };
  persist();
  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  state.contactComplete = true;
  persist();
  const traits = {
    email: state.contact.email,
    first_name: state.contact.firstName,
    phone: state.contact.phone,
    website: state.contact.website,
  };
  analyticsReady.then(() => {
    try {
      posthog.identify(traits.email, traits);
    } catch {
      // Ignore analytics failures.
    }
  });
  track('assessment_details_submitted', { ...answerProperties(), website: state.contact.website });
  show('schedule');
}

// ── Scheduling ───────────────────────────────────────────────────────────────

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
  refresh();
  try {
    mergeSlots(await fetchAvailability({ fromDay: 0, days: DAYS_PER_FETCH }));
    state.schedule.daysLoaded = DAYS_PER_FETCH;
    state.schedule.status = 'ready';
  } catch {
    state.schedule.status = 'error';
  }
  if (state.screen === 'schedule') refresh();
}

async function loadMoreAvailability() {
  if (state.schedule.status === 'loading') return;
  state.schedule.status = 'loading';
  refresh();
  try {
    mergeSlots(await fetchAvailability({ fromDay: state.schedule.daysLoaded, days: DAYS_PER_FETCH }));
    state.schedule.daysLoaded += DAYS_PER_FETCH;
  } catch {
    state.schedule.error = 'We could not load more dates. Try again.';
  }
  state.schedule.status = 'ready';
  if (state.screen === 'schedule') refresh();
}

async function confirmBooking() {
  const slot = state.schedule.slots.find((item) => item.iso === state.schedule.iso);
  if (!slot || state.schedule.submitting) return;

  state.schedule.submitting = true;
  state.schedule.error = '';
  refresh();

  try {
    const result = await bookSlot({
      startIso: slot.iso,
      timezone: state.timezone,
      contact: state.contact,
      revenueLabel: optionLabel('revenue', state.answers.revenue),
      shareLabel: optionLabel('share', state.answers.share),
    });
    state.booked = {
      iso: slot.iso,
      timezone: state.timezone,
      firstName: state.contact.firstName,
      email: state.contact.email,
      test: Boolean(result?.test || isTestBooking()),
    };
    persist();
    track('assessment_booked', {
      ...answerProperties(),
      meeting_start: slot.iso,
      timezone: state.timezone,
      test: state.booked.test,
    });
    state.schedule.submitting = false;
    show('booked');
  } catch (error) {
    state.schedule.submitting = false;
    state.schedule.error = error?.message || 'We could not book that time. Try again.';
    track('assessment_booking_failed', { status: error?.status || null });
    if (error?.status === 400) {
      // The slot was probably taken: reload the calendar.
      clearAvailabilityCache();
      state.schedule = { ...state.schedule, status: 'idle', slots: [], daysLoaded: 0, iso: '' };
      ensureAvailability();
      return;
    }
    refresh();
  }
}

// ── Start, back and exit ─────────────────────────────────────────────────────

startButtons.forEach((button) => {
  button.addEventListener('click', (event) => {
    event.preventDefault();
    const resumed = hasProgress();
    track('assessment_started', { resumed, cta_location: button.dataset.kaStart || '' });
    show(resumed ? resumeScreen() : SCREEN_IDS[0]);
  });
});

backButton.addEventListener('click', goBack);

exitButton.addEventListener('click', () => {
  track('assessment_exited', { step: state.screen });
  showLanding();
});

// ── Boot ─────────────────────────────────────────────────────────────────────

restore();
// A refresh stays on the screen in the hash. show() falls back to the
// furthest screen the stored answers allow, if that one can't be entered.
const requested = hashScreen();
if (requested) {
  show(requested, { push: false });
} else {
  showLanding({ push: false });
}
track('assessment_viewed', { resumable: hasProgress() });
