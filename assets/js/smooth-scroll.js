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
      smoothWheel: true,
      // In-page links (#service-tiers, #client-results, …) glide too, landing
      // clear of the sticky header (same 88px offset as initInitialHashScroll).
      anchors: { offset: -88 }
    }
  });
})();
