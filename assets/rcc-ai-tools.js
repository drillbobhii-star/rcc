/* RCC AI — strict, browser-local action bridge.
 * The model can call only these named actions. No eval, arbitrary selectors,
 * raw HTML, script execution, or provider credentials are exposed here.
 */
(() => {
  'use strict';

  if (window.RCCAI && window.RCCAI.version === 1) return;

  const SECTION_VALUES = new Set(['all', 'games', 'studio', 'web', 'java', 'fivem']);
  const NAV_VALUES = new Set([...SECTION_VALUES, 'trending', 'recent']);
  const DEVICE_VALUES = new Set(['all', 'pc', 'mobile', 'unknown']);
  const FILTER_CONTROLS = Object.freeze({
    tag: 'tagFilter',
    environment: 'environmentFilter',
    verification: 'verificationFilter',
    review: 'reviewFilter',
    sort: 'sortOrder',
    game: 'gameFilter',
    origin: 'originFilter'
  });

  const TOOL_DEFINITIONS = Object.freeze([
    {
      type: 'function',
      function: {
        name: 'rcc_search_catalog',
        description: 'Busca scripts publicados en RCC y muestra los resultados en el catálogo. Devuelve solo metadatos, nunca el código.',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', minLength: 1, maxLength: 200 },
            section: { type: 'string', enum: ['all', 'games', 'studio', 'web', 'java', 'fivem'] },
            limit: { type: 'integer', minimum: 1, maximum: 8 }
          },
          required: ['query'],
          additionalProperties: false
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'rcc_navigate',
        description: 'Abre una sección de RCC: catálogo, juegos de Roblox, Roblox Studio, web, Java, FiveM, tendencias o recientes.',
        parameters: {
          type: 'object',
          properties: {
            section: { type: 'string', enum: ['all', 'games', 'studio', 'web', 'java', 'fivem', 'trending', 'recent'] }
          },
          required: ['section'],
          additionalProperties: false
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'rcc_apply_filters',
        description: 'Aplica filtros existentes del catálogo. Solo acepta opciones que ya existen en los controles de RCC.',
        parameters: {
          type: 'object',
          properties: {
            device: { type: 'string', enum: ['all', 'pc', 'mobile', 'unknown'] },
            tag: { type: 'string', maxLength: 100 },
            environment: { type: 'string', maxLength: 40 },
            verification: { type: 'string', maxLength: 40 },
            review: { type: 'string', maxLength: 40 },
            sort: { type: 'string', enum: ['original', 'newest', 'az', 'za'] },
            game: { type: 'string', maxLength: 100 },
            origin: { type: 'string', enum: ['all', 'original', 'community'] }
          },
          additionalProperties: false
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'rcc_open_script',
        description: 'Abre la ficha de un script que exista en el catálogo. No copia, descarga ni ejecuta su código.',
        parameters: {
          type: 'object',
          properties: { id: { type: 'string', minLength: 1, maxLength: 160 } },
          required: ['id'],
          additionalProperties: false
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'rcc_open_obfuscator',
        description: 'Abre RCC Obfuscator. Puede colocar código en el editor, pero nunca inicia la transformación automáticamente.',
        parameters: {
          type: 'object',
          properties: { code: { type: 'string', maxLength: 30000 } },
          additionalProperties: false
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'rcc_toggle_filters',
        description: 'Abre o cierra el panel de filtros de RCC.',
        parameters: {
          type: 'object',
          properties: { open: { type: 'boolean' } },
          required: ['open'],
          additionalProperties: false
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'rcc_close_script',
        description: 'Cierra la ficha del script que está abierta actualmente.',
        parameters: { type: 'object', properties: {}, additionalProperties: false }
      }
    },
    {
      type: 'function',
      function: {
        name: 'rcc_get_state',
        description: 'Consulta la sección y los filtros visibles actualmente en RCC.',
        parameters: { type: 'object', properties: {}, additionalProperties: false }
      }
    }
  ]);

  function record(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function cleanText(value, maxLength) {
    return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
  }

  function navigation() {
    const api = window.RCCNavigation;
    if (!api || typeof api.state !== 'function' || typeof api.restore !== 'function') {
      throw new Error('La navegación de RCC todavía no está disponible.');
    }
    return api;
  }

  async function ensureCatalog() {
    const api = navigation();
    if (api.status() !== 'ready') {
      throw new Error('El catálogo todavía se está cargando. Vuelve a pedir la acción en un momento.');
    }
    if (!api.complete()) await api.expandIndex();
    return api;
  }

  function summarizeScript(script) {
    if (!script || typeof script !== 'object') return null;
    return {
      id: String(script.id || ''),
      name: cleanText(script.name, 180),
      game: cleanText(script.game, 100),
      platform: cleanText(script.platform, 60),
      section: cleanText(script.catalog_section, 40),
      type: cleanText(script.type, 30),
      device: cleanText(script.device, 20),
      description: cleanText(script.description, 320),
      tags: Array.isArray(script.tags) ? script.tags.slice(0, 8).map(tag => cleanText(tag, 40)) : [],
      verification: cleanText(script.compatibility && script.compatibility.verification, 40),
      created_at: cleanText(script.created_at, 40)
    };
  }

  async function searchCatalog(rawArgs) {
    const args = record(rawArgs);
    const query = cleanText(args.query, 200);
    if (!query) throw new Error('Escribe qué script quieres buscar.');
    const section = SECTION_VALUES.has(args.section) ? args.section : 'all';
    const limit = Number.isInteger(args.limit) ? Math.max(1, Math.min(8, args.limit)) : 6;
    const api = await ensureCatalog();
    const previous = api.state();
    api.restore({
      ...previous,
      section: section === 'studio' ? 'all' : section,
      studio: section === 'studio',
      view: '',
      query,
      scroll: 0
    });

    const grid = document.getElementById('scripts');
    const cards = grid ? Array.from(grid.querySelectorAll('[data-script-id]')) : [];
    const results = cards.slice(0, limit).map(card => {
      const script = api.script(String(card.dataset.scriptId || ''));
      return summarizeScript(script);
    }).filter(Boolean);

    return {
      query,
      section,
      visibleResults: results.length,
      resultCount: cleanText(document.getElementById('resultCount')?.textContent, 100),
      results
    };
  }

  async function navigateTo(rawArgs) {
    const args = record(rawArgs);
    const section = NAV_VALUES.has(args.section) ? args.section : '';
    if (!section) throw new Error('La sección solicitada no existe.');
    const api = navigation();
    if (section === 'trending') api.section('all', { view: 'trending' });
    else if (section === 'recent') api.section('all', { recent: true });
    else if (section === 'studio') api.section('all', { studio: true });
    else api.section(section);
    return { opened: true, section, state: api.state() };
  }

  async function applyFilters(rawArgs) {
    const args = record(rawArgs);
    const api = await ensureCatalog();
    const next = { ...api.state() };
    const applied = {};

    if (Object.prototype.hasOwnProperty.call(args, 'device')) {
      if (!DEVICE_VALUES.has(args.device)) throw new Error('El filtro de dispositivo no es válido.');
      next.device = args.device;
      applied.device = args.device;
    }

    for (const [key, elementId] of Object.entries(FILTER_CONTROLS)) {
      if (!Object.prototype.hasOwnProperty.call(args, key)) continue;
      const control = document.getElementById(elementId);
      if (!control) throw new Error('El filtro ' + key + ' no está disponible.');
      const value = cleanText(args[key], 100);
      const allowed = Array.from(control.options || []).map(option => option.value);
      if (!allowed.includes(value)) {
        throw new Error('La opción solicitada no existe en el filtro ' + key + '.');
      }
      next[key] = value;
      applied[key] = value;
    }

    if (!Object.keys(applied).length) throw new Error('No se recibieron filtros válidos.');
    api.restore(next);
    return { applied, state: api.state() };
  }

  async function openScript(rawArgs) {
    const args = record(rawArgs);
    const id = cleanText(args.id, 160);
    if (!/^[a-z0-9._:-]+$/i.test(id)) throw new Error('El identificador del script no es válido.');
    const api = await ensureCatalog();
    const script = await api.loadScript(id);
    if (!script) return { opened: false, id, message: 'No encontré ese script en el catálogo.' };
    if (typeof window.rccOpenNotificationScript !== 'function') {
      throw new Error('La apertura de fichas no está disponible.');
    }
    window.rccOpenNotificationScript(id);
    return { opened: true, script: summarizeScript(script) };
  }

  async function openObfuscator(rawArgs) {
    const args = record(rawArgs);
    const code = typeof args.code === 'string' ? args.code : '';
    if (code.length > 30000) throw new Error('El código supera el límite de 30.000 caracteres.');
    if (typeof window.openRccLab !== 'function') throw new Error('RCC Obfuscator no está disponible.');
    window.openRccLab(code);
    return {
      opened: true,
      codeInserted: code.length > 0,
      transformed: false,
      message: code.length ? 'Código colocado en el editor. La transformación sigue pendiente de una acción manual.' : 'Ofuscador abierto.'
    };
  }

  async function toggleFilters(rawArgs) {
    const args = record(rawArgs);
    if (typeof args.open !== 'boolean') throw new Error('Indica si quieres abrir o cerrar los filtros.');
    const api = navigation();
    if (typeof api.setFiltersOpen !== 'function') throw new Error('El panel de filtros no está disponible.');
    return { open: api.setFiltersOpen(args.open) };
  }

  async function closeScript() {
    const api = navigation();
    if (typeof api.closeScript !== 'function') throw new Error('El cierre de fichas no está disponible.');
    return { closed: api.closeScript() };
  }

  function getState() {
    const api = navigation();
    return {
      ...api.state(),
      obfuscatorOpen: document.body.classList.contains('lab-open')
    };
  }

  const handlers = Object.freeze({
    rcc_search_catalog: searchCatalog,
    rcc_navigate: navigateTo,
    rcc_apply_filters: applyFilters,
    rcc_open_script: openScript,
    rcc_open_obfuscator: openObfuscator,
    rcc_toggle_filters: toggleFilters,
    rcc_close_script: async () => closeScript(),
    rcc_get_state: async () => getState()
  });

  window.RCCAI = Object.freeze({
    version: 1,
    toolDefinitions: TOOL_DEFINITIONS,
    execute: async (name, args = {}) => {
      if (!Object.prototype.hasOwnProperty.call(handlers, name)) {
        throw new Error('La acción solicitada no está permitida en RCC.');
      }
      return handlers[name](args);
    }
  });
})();
