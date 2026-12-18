// ── "Apply to Partner With Us" opens the booking flow in a modal (desktop) ──
// On screens 900px and up, clicks on links to /booking open the booking page
// in an iframe over the homepage instead of navigating away. It's the same
// page, so the form, availability, booking and analytics are unchanged. On
// smaller screens (and with modifier keys / middle click) links navigate as
// normal.
//
// The iframe is created on first hover/focus of a booking link so the form is
// usually loaded by the time it's clicked, and it's kept after closing so a
// half-filled form survives. Closes on the × button, a backdrop click, Escape
// in this page, or Escape on the booking page's first step (it posts
// "essence:booking-close" to this window).
(function initBookingModal() {
  const BOOKING_PATH = '/booking';
  const desktop = window.matchMedia('(min-width: 900px)');
  const CLOSE_MS = 300;

  let modal = null;
  let frame = null;
  let lastTrigger = null;
  let hideTimer = 0;

  function isBookingLink(el) {
    const link = el && el.closest && el.closest('a[href]');
    if (!link) return null;
    const url = new URL(link.getAttribute('href'), window.location.href);
    const path = url.pathname.replace(/\/(index\.html)?$/, '');
    return url.origin === window.location.origin && path === BOOKING_PATH ? link : null;
  }

  function build() {
    if (modal) return;
    modal = document.createElement('div');
    modal.className = 'booking-modal';
    modal.hidden = true;
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Apply to partner with us');
    // Wheel/touch inside the modal must not drive the page's smooth scroll.
    modal.setAttribute('data-lenis-prevent', '');
    modal.innerHTML = `
      <div class="booking-modal__backdrop" data-booking-close></div>
      <div class="booking-modal__panel">
        <iframe class="booking-modal__frame" title="Apply to partner with us" src="${BOOKING_PATH}"></iframe>
        <button class="booking-modal__close" type="button" data-booking-close aria-label="Close">
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false"><path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
        </button>
      </div>`;
    document.body.appendChild(modal);
    frame = modal.querySelector('.booking-modal__frame');

    modal.addEventListener('click', (event) => {
      if (event.target.closest('[data-booking-close]')) close();
    });
  }

  function open(trigger) {
    build();
    window.clearTimeout(hideTimer);
    lastTrigger = trigger;
    modal.hidden = false;
    // Next frame so the opening transition runs from the hidden state.
    requestAnimationFrame(() => requestAnimationFrame(() => modal.classList.add('is-open')));
    document.documentElement.classList.add('booking-modal-open');
    if (window.essenceScroll && typeof window.essenceScroll.stop === 'function') window.essenceScroll.stop();
    frame.focus();
  }

  function close() {
    if (!modal || modal.hidden || !modal.classList.contains('is-open')) return;
    modal.classList.remove('is-open');
    document.documentElement.classList.remove('booking-modal-open');
    if (window.essenceScroll && typeof window.essenceScroll.start === 'function') window.essenceScroll.start();
    hideTimer = window.setTimeout(() => { modal.hidden = true; }, CLOSE_MS);
    if (lastTrigger && typeof lastTrigger.focus === 'function') lastTrigger.focus({ preventScroll: true });
  }

  // Preload on intent (desktop only).
  const preload = (event) => {
    if (desktop.matches && isBookingLink(event.target)) build();
  };
  document.addEventListener('pointerover', preload);
  document.addEventListener('focusin', preload);

  document.addEventListener('click', (event) => {
    if (!desktop.matches || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = isBookingLink(event.target);
    if (!link) return;
    event.preventDefault();
    open(link);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });

  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data && event.data.type === 'essence:booking-close') close();
  });

  // Resizing down to mobile while open: close it (the page is still there).
  desktop.addEventListener('change', (event) => {
    if (!event.matches) close();
  });
})();
