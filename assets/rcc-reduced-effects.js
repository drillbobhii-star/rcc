/* RCC: mark active scroll motion and limit expensive pointer/tilt effects on
   reduced-motion or coarse-pointer devices without cutting scroll tracking. */
(() => {
  const root = document.documentElement;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (reducedMotion || !finePointer) {
    root.classList.add('rcc-reduced-effects');
  }

  let scrollTimer = 0;
  let active = false;

  const setScrolling = (isScrolling) => {
    if (isScrolling === active) return;
    active = isScrolling;
    root.classList.toggle('rcc-is-scrolling', isScrolling);
  };

  window.addEventListener('scroll', () => {
    setScrolling(true);
    window.clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(() => setScrolling(false), 120);
  }, { passive: true });
})();
