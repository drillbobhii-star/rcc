(() => {
  'use strict';
  if (window.RCCAIActions) return;

  const MAX_QUERY = 200;
  const VALID_SECTIONS = new Set(['current', 'all', 'games', 'studio', 'web', 'java', 'fivem']);
  const VALID_ROUTES = new Set(['catalog', 'games', 'studio', 'trending', 'web', 'java', 'fivem', 'favorites', 'recent', 'executors', 'profiles', 'lab']);

  function navigation() {
    const api = window.RCCNavigation;
    if (!api || typeof api.state !== 'function') throw new Error('La navegación de RCC todavía se está iniciando.');
    return api;
  }
  function text(value, limit = MAX_QUERY) {
    return typeof value === 'string' ? value.trim().slice(0, limit) : '';
  }
  async function ensureCatalogReady(nav) {
    if (typeof nav.whenReady === 'function') {
      if (!(await nav.whenReady())) throw new Error('El catálogo todavía no está disponible.');
    } else if (typeof nav.ready === 'function' && !nav.ready()) {
      throw new Error('El catálogo todavía se está cargando.');
    }
  }
  function cleanPatch(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Los filtros deben ser un objeto.');
    const allowed = ['section', 'device', 'platform', 'executor', 'type', 'query', 'tag', 'environment', 'verification', 'review', 'sort', 'game', 'origin', 'view'];
    const patch = {};
    for (const key of allowed) {
      if (value[key] === undefined) continue;
      if (typeof value[key] !== 'string') throw new Error('El filtro ' + key + ' debe ser texto.');
      patch[key] = text(value[key], 100);
    }
    if (patch.section && !VALID_SECTIONS.has(patch.section)) throw new Error('Esa sección no está disponible.');
    return patch;
  }
  function leaveLaboratory() {
    if (!document.body.classList.contains('lab-open')) return false;
    history.replaceState(null, '', location.pathname + location.search);
    document.body.classList.remove('lab-open');
    const lab = document.getElementById('rccLab');
    if (lab) lab.hidden = true;
    return true;
  }

  const api = {
    get_context() {
      const nav = navigation();
      const state = nav.state();
      return {
        catalog_ready: nav.ready(),
        catalog_complete: nav.complete(),
        catalog_status: nav.status(),
        current_section: state.studio ? 'studio' : state.view === 'trending' ? 'trending' : state.section,
        current_query: state.query || '',
        active_filters: {
          device: state.device, platform: state.platform, executor: state.executor,
          type: state.type, tag: state.tag, game: state.game, sort: state.sort
        },
        laboratory_open: document.body.classList.contains('lab-open')
      };
    },

    async search_scripts(args = {}) {
      const nav = navigation();
      await ensureCatalogReady(nav);
      const query = text(args.query);
      if (!query) throw new Error('Escribe qué tipo de script estás buscando.');
      const section = VALID_SECTIONS.has(args.section) ? args.section : 'current';
      const filters = {};
      for (const key of ['device', 'platform', 'executor', 'type', 'tag', 'environment', 'verification', 'review', 'game', 'origin', 'sort']) {
        if (typeof args[key] === 'string') filters[key] = text(args[key], 100);
      }
      const patch = { query, ...filters };
      if (section !== 'current') patch.section = section;
      nav.applyFilters(patch);
      const results = await nav.find(query, { section, ...filters, limit: args.limit });
      return { query, section, count: results.length, results };
    },

    async set_filters(args = {}) {
      const nav = navigation();
      await ensureCatalogReady(nav);
      const patch = cleanPatch(args);
      return nav.applyFilters(patch);
    },

    navigate(args = {}) {
      const section = text(args.section, 40);
      if (!VALID_ROUTES.has(section)) throw new Error('No conozco esa sección de RCC.');
      if (section !== 'lab') leaveLaboratory();
      return navigation().navigate(section);
    },

    async open_script(args = {}) {
      const id = text(args.script_id, 120);
      if (!id) throw new Error('Falta el ID del script que quieres abrir.');
      return navigation().openScript(id);
    },

    open_obfuscator() {
      if (typeof window.openRccLab !== 'function') throw new Error('El Laboratorio todavía no está disponible.');
      window.openRccLab();
      return { opened: true, code_loaded: false };
    },

    close_obfuscator() {
      const closed = leaveLaboratory();
      return { closed: true, already_closed: !closed };
    }
  };

  window.RCCAIActions = Object.freeze(api);
})();