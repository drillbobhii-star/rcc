/* RCC: disable expensive pointer and card tilt effects on touch and low-motion devices. */
(() => {
  const motionAllowed = window.matchMedia('(prefers-reduced-motion: reduce)').matches === false;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!motionAllowed || !finePointer) {
    document.documentElement.classList.add('rcc-reduced-effects');
    return;
  }
})();
