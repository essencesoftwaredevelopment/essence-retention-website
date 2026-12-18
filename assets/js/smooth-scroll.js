// ── Smooth scrolling: Locomotive Scroll v5 (built on Lenis) ─────────────────
// v5 keeps native scrolling (it eases window scroll rather than transforming a
// container like v4 did), so the sticky header, window scroll listeners, GSAP
// ScrollTrigger and IntersectionObservers all keep working unchanged.
// Skipped for reduced-motion users; touch devices keep native scrolling.
(function initSmoothScroll() {
  if (typeof window.LocomotiveScroll !== 'function') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  window.essenceScroll = new window.LocomotiveScroll({
    lenisOptions: {
      lerp: 0.1,
      smoothWheel: true
    }
  });
})();

// ── In-page links: scroll to the section without adding #hash to the URL ───
// Clicks on links like href="#service-tiers" are handled here instead of by
// the browser (or Lenis), so the address bar stays clean. Lands clear of the
// sticky header (88px), or 24px from the top where it isn't pinned
// (homepage on mobile). Incoming URLs that already carry a hash are still
// handled by initInitialHashScroll in site-interactions.js.
(function initHashlessAnchors() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // 88px under a sticky header; 24px where it isn't sticky or is hidden
  // (homepage on mobile shows only a logo that scrolls away).
  function headerOffset() {
    const header = document.querySelector('.site-header');
    if (!header) return 24;
    const style = getComputedStyle(header);
    const pinned = style.display !== 'none' && (style.position === 'sticky' || style.position === 'fixed');
    return pinned ? 88 : 24;
  }

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const link = event.target.closest('a[href^="#"]');
    if (!link) return;

    const id = decodeURIComponent(link.getAttribute('href').slice(1));
    const target = id && document.getElementById(id);
    if (!target) return;

    event.preventDefault();
    const offset = headerOffset();

    if (window.essenceScroll && typeof window.essenceScroll.scrollTo === 'function') {
      window.essenceScroll.scrollTo(target, { offset: -offset });
    } else {
      const top = target.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }
  });
})();
