(() => {
  'use strict';
  const requestedView = new URLSearchParams(window.location.search).get('view');
  if (requestedView === 'studio' || requestedView === 'social') {
    document.body.classList.remove('rcc-neo-ui');
    return;
  }
  const $ = id => document.getElementById(id);
  const welcome = $('rccNeoWelcome');
  const companion = $('rccNeoCompanion');
  const storageKey = 'rcc.neo.welcome.seen.v2';
  function markWelcomeSeen() { try { localStorage.setItem(storageKey, '1'); } catch {} }
  function closeWelcome(focusHome = true) {
    if (!welcome) return;
    welcome.hidden = true;
    document.body.classList.remove('rcc-neo-welcome-open');
    markWelcomeSeen();
    if (focusHome) { $('catalogHeading')?.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  }
  function showWelcome() {
    if (!welcome) return;
    let seen = false;
    try { seen = localStorage.getItem(storageKey) === '1'; } catch {}
    if (seen) return;
    welcome.hidden = false;
    document.body.classList.add('rcc-neo-welcome-open');
    welcome.querySelector('[data-rcc-welcome-next]')?.focus({ preventScroll: true });
  }
  function stepTwo() {
    $('rccNeoWelcomeOne').hidden = true;
    $('rccNeoWelcomeTwo').hidden = false;
    welcome?.setAttribute('aria-labelledby', 'rccNeoWelcomeStepTwoTitle');
    $('rccNeoWelcomeTwo')?.querySelector('button[data-rcc-welcome-enter]')?.focus({ preventScroll: true });
  }
  function goHome() {
    closeWelcome(false);
    $('libraryTab')?.click();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    $('catalogHeading')?.focus({ preventScroll: true });
  }
  function openCompanion() {
    if (!companion) return;
    if (typeof companion.showModal === 'function') companion.showModal();
    else companion.setAttribute('open', '');
  }
  function closeCompanion() {
    if (!companion) return;
    if (typeof companion.close === 'function') companion.close();
    else companion.removeAttribute('open');
  }
  welcome?.addEventListener('click', event => { if (event.target === welcome) closeWelcome(); });
  welcome?.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const focusable = [...welcome.querySelectorAll('button:not([disabled]),a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')]
      .filter(node => !node.closest('[hidden]') && node.getClientRects().length);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  welcome?.querySelectorAll('[data-rcc-welcome-close]').forEach(button => button.addEventListener('click', () => closeWelcome()));
  welcome?.querySelectorAll('[data-rcc-welcome-enter]').forEach(button => button.addEventListener('click', goHome));
  welcome?.querySelector('[data-rcc-open-guided-tour]')?.addEventListener('click', () => {
    closeWelcome(false);
    window.RCCGuidedTour?.open?.();
  });
  welcome?.querySelector('[data-rcc-welcome-next]')?.addEventListener('click', stepTwo);
  welcome?.querySelector('.rcc-neo-welcome-logo')?.addEventListener('click', goHome);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && welcome && !welcome.hidden) closeWelcome(); });
  document.querySelectorAll('[data-rcc-open-companion]').forEach(button => button.addEventListener('click', openCompanion));
  companion?.querySelector('[data-rcc-close-companion]')?.addEventListener('click', closeCompanion);
  companion?.addEventListener('click', event => { if (event.target === companion) closeCompanion(); });
  const actionMap = {
    library: () => $('libraryTab')?.click(),
    trending: () => $('trendingTab')?.click(),
    games: () => $('gamesTab')?.click(),
    studio: () => $('studioTab')?.click(),
    executors: () => $('executorsMainBtn')?.click(),
    favorites: () => $('favoritesBtn')?.click(),
    settings: () => $('appearanceToggle')?.click(),
    profile: () => { const profile = $('authEmail'); (profile && !profile.hidden ? profile : $('loginBtn'))?.click(); },
    notifications: () => { const bell = document.querySelector('.notification-bell'); if (bell) bell.click(); else $('loginBtn')?.click(); },
    lab: () => { if (typeof window.openRccLab === 'function') window.openRccLab(); else window.location.hash = 'analysis'; },
    compare: () => { const panel = $('codeCompare'); if (panel) { panel.open = true; panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
  };
  companion?.querySelectorAll('[data-rcc-action]').forEach(button => button.addEventListener('click', () => {
    const action = button.dataset.rccAction;
    closeCompanion();
    if (actionMap[action]) actionMap[action]();
  }));
  $('logoHome')?.addEventListener('click', event => { event.preventDefault(); goHome(); });
  $('welcomeHelp')?.addEventListener('click', () => {
    if (!welcome) return;
    welcome.hidden = false;
    $('rccNeoWelcomeOne').hidden = false;
    $('rccNeoWelcomeTwo').hidden = true;
    welcome.setAttribute('aria-labelledby', 'rccNeoWelcomeTitle');
    document.body.classList.add('rcc-neo-welcome-open');
    $('rccNeoWelcomeOne').querySelector('[data-rcc-welcome-next]')?.focus({ preventScroll: true });
  });
  const motionAllowed = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (motionAllowed) {
    document.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return;
      const card = event.target.closest?.('.card');
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;
      card.style.setProperty('--rcc-card-ry', ((x - .5) * 3) + 'deg');
      card.style.setProperty('--rcc-card-rx', ((.5 - y) * 3) + 'deg');
      card.style.setProperty('--rcc-card-x', (x * 100) + '%');
      card.style.setProperty('--rcc-card-y', (y * 100) + '%');
    }, { passive: true });
    document.addEventListener('pointerout', event => {
      const card = event.target.closest?.('.card');
      if (!card || event.relatedTarget?.closest?.('.card') === card) return;
      ['--rcc-card-rx', '--rcc-card-ry'].forEach(name => card.style.removeProperty(name));
    });
  }
  showWelcome();
})();
