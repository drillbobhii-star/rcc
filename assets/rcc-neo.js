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
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const motionAllowed = !reducedMotion && finePointer;
  if (motionAllowed) {
    let cardPointerFrame = 0;
    let latestCardPointer = null;
    document.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return;
      latestCardPointer = { target: event.target, clientX: event.clientX, clientY: event.clientY };
      if (cardPointerFrame) return;
      cardPointerFrame = requestAnimationFrame(() => {
        cardPointerFrame = 0;
        const pointer = latestCardPointer;
        latestCardPointer = null;
        const card = pointer?.target?.closest?.('.card');
        if (!card) return;
        const rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = (pointer.clientX - rect.left) / rect.width;
        const y = (pointer.clientY - rect.top) / rect.height;
        card.style.setProperty('--rcc-card-ry', ((x - .5) * 3) + 'deg');
        card.style.setProperty('--rcc-card-rx', ((.5 - y) * 3) + 'deg');
        card.style.setProperty('--rcc-card-x', (x * 100) + '%');
        card.style.setProperty('--rcc-card-y', (y * 100) + '%');
      });
    }, { passive: true });
    document.addEventListener('pointerout', event => {
      const card = event.target.closest?.('.card');
      if (!card || event.relatedTarget?.closest?.('.card') === card) return;
      if (latestCardPointer?.target?.closest?.('.card') === card) latestCardPointer = null;
      ['--rcc-card-rx', '--rcc-card-ry'].forEach(name => card.style.removeProperty(name));
    });
  }

  // Port the approved NEO composition onto RCC's real DOM and live features.
  function installApprovedNeoLayout() {
    const main = document.querySelector('.main');
    if (!main || main.querySelector(':scope > .rcc-neo-workspace')) return;

    const header = main.querySelector(':scope > header');
    if (!header) return;

    const originalChildren = [...main.children].filter(child => child !== header);
    const workspace = document.createElement('div');
    workspace.className = 'rcc-neo-workspace';
    workspace.id = 'rccNeoWorkspace';
    const center = document.createElement('div');
    center.className = 'rcc-neo-center';
    const rail = document.createElement('aside');
    rail.className = 'rcc-neo-right-rail';
    rail.id = 'rccNeoRightRail';
    rail.setAttribute('aria-label', 'Cuenta, comunidad y ayuda RCC');

    main.append(workspace);
    workspace.append(center, rail);
    originalChildren.forEach(child => center.append(child));

    const hero = center.querySelector(':scope > .hero');
    const stats = hero?.querySelector(':scope > .stats');
    const sectionTabs = hero?.querySelector(':scope > .section-tabs');

    if (stats && hero) {
      stats.classList.add('rcc-neo-live-stats');
      hero.after(stats);
    }

    if (sectionTabs) {
      const explore = document.createElement('section');
      explore.className = 'rcc-neo-explore';
      explore.setAttribute('aria-label', 'Accesos a las secciones de RCC');
      const kicker = document.createElement('div');
      kicker.className = 'rcc-neo-explore-kicker';
      kicker.textContent = 'EXPLORA RCC';
      explore.append(kicker, sectionTabs);
      if (stats) stats.after(explore);
      else if (hero) hero.after(explore);
      else center.prepend(explore);
    }

    const account = document.createElement('section');
    account.className = 'rcc-neo-rail-card rcc-neo-account-card';
    account.setAttribute('aria-label', 'Estado de tu cuenta RCC');
    const accountHeading = document.createElement('div');
    accountHeading.className = 'rcc-neo-rail-kicker';
    accountHeading.textContent = 'TU CUENTA';
    const accountProfile = document.createElement('div');
    accountProfile.className = 'rcc-neo-account-profile';
    const accountAvatar = document.createElement('span');
    accountAvatar.className = 'rcc-neo-account-avatar';
    accountAvatar.setAttribute('aria-hidden', 'true');
    accountAvatar.textContent = 'R';
    const accountIdentity = document.createElement('span');
    accountIdentity.className = 'rcc-neo-account-identity';
    const accountName = document.createElement('strong');
    accountName.textContent = 'Tu espacio RCC';
    const accountStatus = document.createElement('small');
    accountIdentity.append(accountName, accountStatus);
    accountProfile.append(accountAvatar, accountIdentity);
    const accountAction = document.createElement('button');
    accountAction.type = 'button';
    accountAction.className = 'rcc-neo-rail-action';
    accountAction.addEventListener('click', () => {
      const profileButton = $('authEmail');
      const loginButton = $('loginBtn');
      if (profileButton && !profileButton.hidden) profileButton.click();
      else loginButton?.click();
    });
    account.append(accountHeading, accountProfile, accountAction);
    rail.append(account);

    const syncAccount = () => {
      const profileButton = $('authEmail');
      const loginButton = $('loginBtn');
      const signedIn = Boolean((profileButton && !profileButton.hidden) || (loginButton && loginButton.hidden));
      accountStatus.textContent = signedIn
        ? 'Sesión iniciada · tu cuenta está conectada'
        : 'Inicia sesión para guardar tus scripts';
      accountAction.textContent = signedIn ? 'Abrir mi cuenta ↗' : 'Iniciar sesión ↗';
      account.classList.toggle('is-signed-in', signedIn);
    };
    syncAccount();
    const authControls = document.querySelector('.auth-controls');
    if (authControls && typeof MutationObserver === 'function') {
      new MutationObserver(syncAccount).observe(authControls, {
        attributes: true, childList: true, characterData: true, subtree: true
      });
    }

    const directory = center.querySelector('#wbDirectory');
    document.querySelectorAll('[data-open-profiles]').forEach(button => {
      button.addEventListener('click', () => {
        if (window.RCCPeople?.open) {
          window.RCCPeople.open();
          return;
        }
        directory?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        $('wbProfileQuery')?.focus({ preventScroll: true });
      });
    });
    if (directory) {
      directory.classList.add('rcc-neo-rail-directory');
      rail.append(directory);
    }

    const community = center.querySelector('.discord-panel');
    if (community) {
      community.classList.add('rcc-neo-rail-community');
      rail.append(community);
    }

    const sidebar = $('sidebar');
    const rocio = sidebar?.querySelector('.rcc-neo-rocio-widget');
    const support = sidebar?.querySelector('.rcc-neo-support');
    if (rocio) {
      rocio.classList.add('rcc-neo-rail-card');
      rail.append(rocio);
    }
    if (support) {
      support.classList.add('rcc-neo-rail-support');
      rail.append(support);
    }

    const peopleShortcut = $('wbCommunity');
    if (peopleShortcut) {
      peopleShortcut.onclick = () => {
        if (window.RCCPeople?.open) window.RCCPeople.open();
        else directory?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    }

    actionMap.people = () => {
      if (window.RCCPeople?.open) window.RCCPeople.open();
      else directory?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const companionGrid = companion?.querySelector('.rcc-neo-companion-grid');
    if (companionGrid && !companionGrid.querySelector('[data-rcc-action="people"]')) {
      const peopleButton = document.createElement('button');
      peopleButton.type = 'button';
      peopleButton.dataset.rccAction = 'people';
      peopleButton.innerHTML = '<b>◉ Comunidad</b><small>Descubre perfiles registrados</small>';
      peopleButton.addEventListener('click', () => {
        closeCompanion();
        if (window.RCCPeople?.open) window.RCCPeople.open();
        else directory?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      companionGrid.append(peopleButton);
    }

    const mobileBar = document.createElement('nav');
    mobileBar.className = 'rcc-neo-mobilebar';
    mobileBar.setAttribute('aria-label', 'Navegación principal');
    mobileBar.classList.add('rcc-neo-bottom-dock');
    const mobileItems = [
      { id: 'home', icon: '⌂', label: 'Inicio', run: () => $('libraryTab')?.click() },
      { id: 'explore', icon: '✧', label: 'Explorar', run: () => $('trendingTab')?.click() },
      { id: 'community', icon: '⌕', label: 'Perfiles', run: () => {
        if (window.RCCPeople?.open) window.RCCPeople.open();
        else directory?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } },
      { id: 'favorites', icon: '♡', label: 'Favoritos', run: () => $('favoritesBtn')?.click() },
      { id: 'more', icon: '⋯', label: 'Más', run: () => $('hamburger')?.click() }
    ];
    mobileItems.forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = index === 0 ? 'is-active' : '';
      button.dataset.mobileNav = item.id;
      button.setAttribute('aria-label', item.id === 'community' ? 'Buscar perfiles de la comunidad' : item.label);
      if (item.id === 'more') button.setAttribute('aria-controls', 'sidebar');
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = item.icon;
      const label = document.createElement('small');
      label.textContent = item.label;
      button.append(icon, label);
      button.addEventListener('click', () => {
        item.run();
        if (item.id === 'more') return;
        mobileBar.querySelectorAll('button').forEach(node => {
          node.classList.toggle('is-active', node === button);
        });
      });
      mobileBar.append(button);
    });
    document.body.append(mobileBar);
    const sidebarPanel = $('sidebar');
    if (sidebarPanel && typeof MutationObserver === 'function') {
      const syncMoreState = () => {
        const more = mobileBar.querySelector('[data-mobile-nav="more"]');
        more?.classList.toggle('is-active', sidebarPanel.classList.contains('open'));
      };
      new MutationObserver(syncMoreState).observe(sidebarPanel, { attributes: true, attributeFilter: ['class'] });
      syncMoreState();
    }

    document.body.classList.add('rcc-neo-layout-ready');
  }


  installApprovedNeoLayout();
  showWelcome();
})();
