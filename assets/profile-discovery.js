/* Authenticated profile directory with curated ordering and a lightweight realtime revision feed. */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const make = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };

  const root = $('wbDirectory');
  const box = $('wbProfiles');
  const status = $('wbProfilesStatus');
  const input = $('wbProfileQuery');
  if (!root || !box || !status || !input) return;

  const heading = root.querySelector('h2');
  const description = root.querySelector('p');
  const label = root.querySelector('label');
  if (!heading || !description || !label) return;
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  root.classList.add('rcc-profile-directory-content');

  const FIELDS = 'user_id,display_name,avatar_url,bio,roblox_username,roblox_id,show_roblox,banner_url,is_creator,created_at';
  const PAGE_SIZE = 24;
  const FEATURED_SISTER_NAME = 'La hermana del creador';
  const IS_SOCIAL_VIEW = new URLSearchParams(window.location.search).get('view') === 'social';

  heading.textContent = 'Perfiles de la comunidad';
  description.textContent = 'Descubre a los miembros de RCC. El creador y los perfiles destacados aparecen primero.';
  label.textContent = 'Buscar por nombre o usuario de Roblox';
  input.placeholder = 'Escribe un nombre o usuario…';
  input.autocomplete = 'off';
  input.setAttribute('aria-describedby', 'wbProfilesStatus');

  // The directory lives in its own panel, not in the catalog's content flow.
  const panel = make('dialog', null, 'rcc-profile-directory-dialog');
  panel.id = 'rccProfileDirectoryDialog';
  panel.setAttribute('aria-labelledby', 'rccProfilePanelTitle');

  const panelHeader = make('header', null, 'rcc-profile-directory-header');
  const panelHeading = make('div', null, 'rcc-profile-directory-heading');
  const panelTitle = make('h2', 'Buscar perfiles', 'rcc-profile-panel-title');
  panelTitle.id = 'rccProfilePanelTitle';
  panelHeading.append(
    make('span', 'COMUNIDAD RCC', 'wb-label'),
    panelTitle,
    make('p', 'Encuentra miembros, abre sus perfiles y descubre a los más recientes.')
  );
  const liveStatus = make('span', 'En espera', 'rcc-profile-live-status');
  liveStatus.setAttribute('role', 'status');
  liveStatus.setAttribute('aria-live', 'polite');
  const closePanel = make('button', '×', 'rcc-profile-directory-close');
  closePanel.type = 'button';
  closePanel.setAttribute('aria-label', 'Cerrar búsqueda de perfiles');
  panelHeader.append(panelHeading, liveStatus, closePanel);

  const accessGate = make('section', null, 'rcc-profile-access-gate');
  accessGate.setAttribute('aria-labelledby', 'rccProfileAccessTitle');
  const accessTitle = make('h3', 'Inicia sesión para ver los perfiles', 'rcc-profile-access-title');
  accessTitle.id = 'rccProfileAccessTitle';
  accessGate.append(
    make('span', 'ÁREA DE LA COMUNIDAD', 'wb-label'),
    accessTitle,
    make('p', 'La búsqueda de perfiles está disponible para miembros con sesión iniciada. Inicia sesión en RCC para continuar.')
  );
  const loginButton = make('button', 'Iniciar sesión', 'rcc-profile-access-login');
  loginButton.type = 'button';
  loginButton.addEventListener('click', () => $('loginBtn')?.click());
  accessGate.append(loginButton);

  root.hidden = true;
  panel.append(panelHeader, accessGate, root);
  document.body.append(panel);

  let activeSession = null;
  let activeUserId = null;
  let supabaseClient = null;
  let authSubscription = null;
  let pinnedProfileIds = [];
  let profileChannel = null;
  let realtimeTimer = null;
  let searchTimer = null;
  let controller = null;
  let listRevision = 0;
  let pageCursor = 0;
  let view = 'all';
  let saved = new Set();
  let preferencesReady = false;
  let preferencesPromise = null;
  let socialSuggestionOffset = 0;
  let socialSuggestionRevision = 0;

  const socialSuggestions = $('socialSuggestions');
  const socialSuggestionStatus = $('socialSuggestionStatus');
  const more = make('button', 'Cargar más perfiles', 'social-retry');
  more.type = 'button';
  more.hidden = true;
  box.after(more);
  more.addEventListener('click', () => loadProfiles(true));

  const publicQuery = sb => sb.from('rcc_public_profiles').select(FIELDS);

  function searchTerm() {
    return input.value.trim()
      .replace(/[^\p{L}\p{N}\s@._\-]/gu, '')
      .replace(/^@/, '')
      .slice(0, 80)
      .replace(/_/g, '\\_');
  }

  function matchingQuery(sb) {
    let query = publicQuery(sb)
      .order('is_creator', { ascending: false })
      .order('created_at', { ascending: false })
      .order('display_name')
      .order('user_id');
    const term = searchTerm();
    if (term) {
      query = query.or('display_name.ilike.%' + term + '%,and(show_roblox.eq.true,roblox_username.ilike.%' + term + '%)');
    }
    return query;
  }

  async function preferences(body) {
    const response = await fetch('/api/workbench', body ? {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    } : {});
    if (!response.ok) throw new Error('No se pudieron sincronizar tus perfiles guardados.');
    return response.json();
  }

  async function loadPreferences() {
    if (preferencesReady) return;
    if (!preferencesPromise) {
      preferencesPromise = preferences()
        .then(data => {
          saved = new Set(data.profiles || []);
          preferencesReady = true;
        })
        .finally(() => { preferencesPromise = null; });
    }
    await preferencesPromise;
  }

  function avatar(profile) {
    const image = make('img');
    image.alt = '';
    image.loading = 'lazy';
    image.width = 52;
    image.height = 52;
    const fallback = '/assets/default-avatar.svg';
    let triedRoblox = false;

    const useRobloxFallback = async () => {
      const id = String(profile.roblox_id || '');
      const numericId = id.length > 0 && Array.from(id).every(char => char >= '0' && char <= '9');
      if (triedRoblox || !numericId) {
        image.onerror = null;
        image.src = fallback;
        return;
      }
      triedRoblox = true;
      try {
        const endpoint = 'https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=' +
          encodeURIComponent(id) + '&size=150x150&format=Png&isCircular=false';
        const response = await fetch(endpoint, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(8000)
        });
        if (!response.ok) throw new Error('Roblox thumbnail unavailable');
        const result = await response.json();
        const url = result?.data?.[0]?.imageUrl;
        if (result?.data?.[0]?.state !== 'Completed' || typeof url !== 'string' || !url.startsWith('https://')) {
          throw new Error('Roblox avatar unavailable');
        }
        image.onerror = () => { image.onerror = null; image.src = fallback; };
        image.src = url;
      } catch {
        image.onerror = null;
        image.src = fallback;
      }
    };

    image.onerror = () => { void useRobloxFallback(); };
    let source = '';
    try {
      const url = new URL(profile.avatar_url || '');
      if (url.protocol === 'https:') source = url.href;
    } catch {}
    if (source) image.src = source;
    else void useRobloxFallback();
    return image;
  }

  function openProfile(profile) {
    if (!activeSession?.user?.id) return;
    if (typeof window.rccOpenPublicProfile === 'function') {
      window.rccOpenPublicProfile(profile);
    } else {
      status.textContent = 'El perfil se está preparando. Intenta abrirlo de nuevo.';
    }
  }

  function profileCard(profile, compact = false) {
    const card = make('article', null, compact ? 'social-suggestion' : 'social-person-card');
    const featuredSister = String(profile.display_name || '').trim().toLocaleLowerCase() === FEATURED_SISTER_NAME.toLocaleLowerCase();
    const photo = make('button', null, 'social-person-photo');
    photo.type = 'button';
    photo.setAttribute('aria-label', 'Ver perfil de ' + (profile.display_name || 'Miembro RCC'));
    photo.append(avatar(profile));
    photo.addEventListener('click', () => openProfile(profile));

    const identity = make('div', null, 'social-person-identity');
    const name = make('button', profile.display_name || 'Miembro RCC', 'social-person-name');
    name.type = 'button';
    name.addEventListener('click', () => openProfile(profile));
    identity.append(name);

    const role = profile.is_creator
      ? 'Creador de RCC'
      : featuredSister
        ? 'Perfil destacado'
        : 'Miembro de RCC';
    identity.append(make('small', role));

    if (profile.show_roblox && profile.roblox_username && /^\d+$/.test(String(profile.roblox_id || ''))) {
      const roblox = make('a', '@' + profile.roblox_username + ' ↗', 'social-person-roblox');
      roblox.href = 'https://www.roblox.com/users/' + encodeURIComponent(profile.roblox_id) + '/profile';
      roblox.target = '_blank';
      roblox.rel = 'noopener noreferrer';
      roblox.addEventListener('click', event => event.stopPropagation());
      identity.append(roblox);
    }

    const save = make('button', saved.has(profile.user_id) ? 'Guardado' : 'Guardar', 'social-person-save');
    save.type = 'button';
    save.setAttribute('aria-label', 'Guardar perfil de ' + (profile.display_name || 'Miembro RCC'));
    save.setAttribute('aria-pressed', String(saved.has(profile.user_id)));
    save.dataset.profileSave = profile.user_id;
    save.addEventListener('click', async () => {
      if (!activeSession?.user?.id) return;
      save.disabled = true;
      try {
        const data = await preferences({ toggleProfile: profile.user_id });
        saved = new Set(data.profiles || []);
        preferencesReady = true;
        document.querySelectorAll('[data-profile-save]').forEach(button => {
          const selected = saved.has(button.dataset.profileSave);
          button.textContent = selected ? 'Guardado' : 'Guardar';
          button.setAttribute('aria-pressed', String(selected));
        });
        if (view === 'saved') void loadProfiles();
      } catch {
        status.textContent = 'No se pudo guardar el perfil. Inténtalo de nuevo.';
      } finally {
        save.disabled = false;
      }
    });

    card.append(photo, identity);
    if (!compact) {
      card.append(make('p', profile.bio || 'Un espacio para compartir ideas y descubrir código.', 'social-person-bio'));
      const visit = make('button', 'Ver perfil', 'social-person-visit');
      visit.type = 'button';
      visit.addEventListener('click', () => openProfile(profile));
      card.append(visit);
    }
    card.append(save);
    return card;
  }

  function skeleton(target, count) {
    target.replaceChildren(...Array.from({ length: count }, () => make('div', null, 'social-skeleton')));
    target.setAttribute('aria-busy', 'true');
  }

  async function loadFeaturedProfiles(sb, signal) {
    const [creatorResult, sisterResult] = await Promise.all([
      publicQuery(sb)
        .eq('is_creator', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(10000)])),
      publicQuery(sb)
        .eq('display_name', FEATURED_SISTER_NAME)
        .limit(1)
        .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(10000)]))
    ]);
    if (creatorResult.error) throw creatorResult.error;
    if (sisterResult.error) throw sisterResult.error;

    const unique = new Map();
    for (const profile of [...(creatorResult.data || []), ...(sisterResult.data || [])]) {
      unique.set(profile.user_id, profile);
    }
    // The creator is always first; the specially named profile follows immediately.
    return [...unique.values()].sort((a, b) => {
      if (a.is_creator !== b.is_creator) return a.is_creator ? -1 : 1;
      const aSister = String(a.display_name || '').toLocaleLowerCase() === FEATURED_SISTER_NAME.toLocaleLowerCase();
      const bSister = String(b.display_name || '').toLocaleLowerCase() === FEATURED_SISTER_NAME.toLocaleLowerCase();
      if (aSister !== bSister) return aSister ? 1 : -1;
      return 0;
    });
  }

  async function loadProfiles(append = false) {
    if (!activeSession?.user?.id || !panel.open) {
      if (!activeSession?.user?.id) {
        accessGate.hidden = false;
        root.hidden = true;
      }
      return;
    }

    const revision = ++listRevision;
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;

    let rangeStart = append ? pageCursor : 0;
    let limit = PAGE_SIZE;
    let featured = [];

    if (!append) {
      pinnedProfileIds = [];
      pageCursor = 0;
      rangeStart = 0;
      skeleton(box, 6);
      status.textContent = 'Buscando perfiles…';
    }
    more.hidden = true;
    more.disabled = true;

    try {
      const sb = await window.rccSupabaseReady;
      await loadPreferences();
      let query = matchingQuery(sb);

      if (view === 'creator') {
        query = query.eq('is_creator', true);
      } else if (view === 'saved') {
        if (!saved.size) {
          if (!append) box.replaceChildren();
          pageCursor = 0;
          status.textContent = 'Todavía no has guardado perfiles.';
          return;
        }
        query = query.in('user_id', [...saved]);
      } else if (!searchTerm() && view === 'all') {
        if (!append) {
          featured = await loadFeaturedProfiles(sb, signal);
          pinnedProfileIds = featured.map(profile => profile.user_id);
          limit = Math.max(1, PAGE_SIZE - featured.length);
        }
        if (pinnedProfileIds.length) {
          query = query.not('user_id', 'in', '(' + pinnedProfileIds.join(',') + ')');
        }
      }

      rangeStart = append ? pageCursor : 0;
      const { data, error } = await query
        .range(rangeStart, rangeStart + limit - 1)
        .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(12000)]));
      if (revision !== listRevision) return;
      if (error) throw error;

      const rows = data || [];
      const profiles = append ? rows : [...featured, ...rows];
      if (!append) box.replaceChildren();
      box.append(...profiles.map(profile => profileCard(profile)));
      pageCursor = rangeStart + rows.length;
      more.hidden = rows.length < limit;
      more.textContent = 'Cargar más perfiles';
      status.textContent = profiles.length
        ? (append ? 'Más perfiles cargados.' : 'Perfiles recientes y destacados.')
        : 'No encontramos perfiles con esos filtros.';
    } catch (error) {
      if (revision !== listRevision || error?.name === 'AbortError') return;
      if (!append) box.replaceChildren();
      more.hidden = false;
      more.textContent = 'Reintentar';
      status.textContent = error?.code === 'PGRST205' || /rcc_public_profiles|schema cache|does not exist/i.test(error?.message || '')
        ? 'El directorio público todavía no está disponible. Intenta actualizar en unos momentos.'
        : 'No se pudieron cargar los perfiles. Inténtalo de nuevo.';
    } finally {
      if (revision === listRevision) {
        box.setAttribute('aria-busy', 'false');
        more.disabled = false;
      }
    }
  }

  async function loadSocialSuggestions(append = false) {
    if (!socialSuggestions || !socialSuggestionStatus || !activeSession?.user?.id) return;
    const revision = ++socialSuggestionRevision;
    if (!append) {
      socialSuggestionOffset = 0;
      skeleton(socialSuggestions, 4);
    }
    socialSuggestionStatus.textContent = '';
    try {
      const sb = await window.rccSupabaseReady;
      let query = publicQuery(sb)
        .neq('user_id', activeSession.user.id)
        .order('is_creator', { ascending: false })
        .order('created_at', { ascending: false })
        .order('display_name')
        .range(socialSuggestionOffset, socialSuggestionOffset + 19);
      const { data, error } = await query.abortSignal(AbortSignal.timeout(10000));
      if (revision !== socialSuggestionRevision) return;
      if (error) throw error;
      const profiles = data || [];
      if (!append) socialSuggestions.replaceChildren();
      socialSuggestions.append(...profiles.map(profile => profileCard(profile, true)));
      socialSuggestionOffset += profiles.length;

      if (profiles.length === 20) {
        const loadMore = make('button', 'Cargar más sugerencias', 'social-retry');
        loadMore.type = 'button';
        loadMore.dataset.suggestionMore = 'true';
        loadMore.addEventListener('click', () => loadSocialSuggestions(true));
        socialSuggestions.append(loadMore);
      }
      socialSuggestionStatus.textContent = profiles.length
        ? 'Perfiles sugeridos para descubrir.'
        : 'Aún no hay otros perfiles para sugerir.';
    } catch {
      if (revision !== socialSuggestionRevision) return;
      if (!append) socialSuggestions.replaceChildren();
      socialSuggestionStatus.textContent = 'Las sugerencias no están disponibles en este momento.';
    } finally {
      if (revision === socialSuggestionRevision) socialSuggestions.setAttribute('aria-busy', 'false');
    }
  }

  function selectView(next) {
    view = next;
    root.querySelectorAll('[data-view]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.view === view));
    });
  }

  root.querySelectorAll('[data-view]').forEach(button => {
    button.addEventListener('click', () => {
      selectView(button.dataset.view);
      void loadProfiles();
    });
  });

  input.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      selectView('all');
      void loadProfiles();
    }, 240);
  });
  $('wbRefresh')?.addEventListener('click', () => {
    void loadProfiles();
    if (IS_SOCIAL_VIEW) void loadSocialSuggestions();
  });

  function setSession(session, sb, options = {}) {
    const nextUserId = session?.user?.id || null;
    const changed = nextUserId !== activeUserId;
    activeSession = session?.user ? session : null;
    activeUserId = nextUserId;

    const signedIn = Boolean(activeUserId);
    accessGate.hidden = signedIn;
    root.hidden = !signedIn;

    if (!signedIn) {
      controller?.abort();
      listRevision++;
      box.replaceChildren();
      box.setAttribute('aria-busy', 'false');
      more.hidden = true;
      status.textContent = '';
      if (socialSuggestions) socialSuggestions.replaceChildren();
      if (socialSuggestionStatus) socialSuggestionStatus.textContent = 'Inicia sesión para descubrir perfiles.';
      stopRealtime(sb);
      return;
    }

    if (changed) {
      preferencesReady = false;
      saved = new Set();
      if (panel.open && options.loadWhenPanelOpen !== false) void loadPanelData(sb);
      else if (IS_SOCIAL_VIEW) void loadSocialSuggestions();
    }
  }

  async function loadPanelData(sb) {
    if (!panel.open || !activeSession?.user?.id) return;
    try {
      await loadPreferences();
      startRealtime(sb);
      await loadProfiles();
      if (IS_SOCIAL_VIEW) void loadSocialSuggestions();
    } catch {
      status.textContent = 'No se pudieron preparar los perfiles. Inténtalo de nuevo.';
    }
  }

  function startRealtime(sb) {
    if (!activeSession?.user?.id || profileChannel) return;
    liveStatus.textContent = 'Conectando…';
    try {
      profileChannel = sb
        .channel('rcc-profile-directory-' + activeSession.user.id)
        .on('postgres_changes', {
          event: 'UPDATE',
          schema: 'public',
          table: 'rcc_profile_directory_revision',
          filter: 'singleton=eq.true'
        }, () => {
          if (!panel.open || !activeSession?.user?.id) return;
          window.clearTimeout(realtimeTimer);
          realtimeTimer = window.setTimeout(() => {
            void loadProfiles();
            if (IS_SOCIAL_VIEW) void loadSocialSuggestions();
          }, 300);
        })
        .subscribe(channelStatus => {
          if (channelStatus === 'SUBSCRIBED') {
            liveStatus.textContent = 'En vivo';
            liveStatus.dataset.state = 'live';
          } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT' || channelStatus === 'CLOSED') {
            liveStatus.textContent = 'Reconectando…';
            liveStatus.dataset.state = 'reconnecting';
          }
        });
    } catch {
      profileChannel = null;
      liveStatus.textContent = 'Actualización en vivo no disponible';
      liveStatus.dataset.state = 'offline';
    }
  }

  function stopRealtime(sb = supabaseClient) {
    window.clearTimeout(realtimeTimer);
    realtimeTimer = null;
    if (profileChannel && sb) void sb.removeChannel(profileChannel);
    profileChannel = null;
    liveStatus.textContent = 'En espera';
    delete liveStatus.dataset.state;
  }

  async function open(query = '') {
    if (IS_SOCIAL_VIEW) document.body.classList.add('social-people');
    if (!panel.open) {
      if (typeof panel.showModal === 'function') panel.showModal();
      else panel.setAttribute('open', '');
    }
    try {
      const sb = await window.rccSupabaseReady;
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      setSession(data.session, sb, { loadWhenPanelOpen: false });
      if (!data.session?.user?.id) {
        accessGate.hidden = false;
        root.hidden = true;
        loginButton.focus({ preventScroll: true });
        return false;
      }
      input.value = String(query || '');
      selectView('all');
      await loadPanelData(sb);
      input.focus({ preventScroll: true });
      return true;
    } catch {
      accessGate.hidden = false;
      root.hidden = true;
      accessGate.querySelector('p').textContent = 'No pudimos verificar tu sesión. Inicia sesión e inténtalo de nuevo.';
      return false;
    }
  }

  function close() {
    if (typeof panel.close === 'function' && panel.open) panel.close();
    else panel.removeAttribute('open');
  }

  document.querySelectorAll('[data-open-profiles]').forEach(button => {
    button.addEventListener('click', () => { void open(); });
  });

  closePanel.addEventListener('click', close);
  panel.addEventListener('click', event => {
    if (event.target === panel) close();
  });
  panel.addEventListener('close', () => {
    stopRealtime();
    controller?.abort();
    listRevision++;
    window.clearTimeout(searchTimer);
    if (IS_SOCIAL_VIEW) document.body.classList.remove('social-people');
  });

  window.RCCPeople = {
    open,
    close,
    refresh: () => {
      if (panel.open && activeSession?.user?.id) void loadProfiles();
      if (IS_SOCIAL_VIEW && activeSession?.user?.id) void loadSocialSuggestions();
    }
  };
  if (IS_SOCIAL_VIEW) $('wbCommunity')?.addEventListener('click', () => { void open(); });

  // Auth is checked before any directory query. The initial session check does
  // not fetch profiles; profile data is loaded only while the panel is open.
  window.rccSupabaseReady.then(async sb => {
    supabaseClient = sb;
    const { data: authListener } = sb.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => setSession(session, sb), 0);
    });
    authSubscription = authListener?.subscription || null;
    const { data, error } = await sb.auth.getSession();
    if (!error) setSession(data.session, sb);
  }).catch(() => {
    accessGate.hidden = false;
    root.hidden = true;
  });

  window.addEventListener('visibilitychange', () => {
    if (!document.hidden && panel.open && activeSession?.user?.id) void loadProfiles();
  });
})();
