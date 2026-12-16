/* RCC scroll glass: one class update per animation frame, only when crossing the threshold. */
(() => {
  'use strict';

  const root = document.documentElement;
  const threshold = 18;
  let frame = 0;
  let scrolled = null;

  function updateScrollState() {
    frame = 0;
    const next = window.scrollY > threshold;
    if (next === scrolled) return;
    scrolled = next;
    root.classList.toggle('rcc-page-scrolled', next);
  }

  function scheduleUpdate() {
    if (frame) return;
    frame = window.requestAnimationFrame(updateScrollState);
  }

  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('pageshow', scheduleUpdate, { once: true });
  scheduleUpdate();
})();
