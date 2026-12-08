/* RCC: disable expensive pointer and card tilt effects on touch and low-motion devices,
   and mark active scroll motion so blur and composite layers stay responsive. */
(() => {
  const root = document.documentElement;
  const motionAllowed = window.matchMedia('(prefers-reduced-motion: reduce)').matches === false;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!motionAllowed || !finePointer) {
    root.classList.add('rcc-reduced-effects');
  }

  if (!motionAllowed) return;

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
