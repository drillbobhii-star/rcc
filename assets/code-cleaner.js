// Remove importer-injected provenance comments from user-facing code.
// Source URLs remain in RCC metadata; executable raw URLs stay inside the code.
(() => {
  'use strict';
  const generatedAttribution = [
    /^--\s*fuente\s*:\s*https?:\/\//i,
    /^--\\s*rcc source attribution\\s*$/i,
    /^\\/\\/\\s*rcc source attribution\\s*$/i,
    /^#\\s*rcc source attribution\\s*$/i,
    /^;\\s*rcc source attribution\\s*$/i,
    /^--\\s*(?:autor|author|fuente original|página original|original post|source page)\\s*:\\s*https?:\\/\\//i,
    /^\\/\\/\\s*(?:fuente|autor|author|fuente original|página original|original post|source page)\\s*:\\s*https?:\\/\\//i,
    /^--\s*(?:source|original source|original file|source url|url de origen)\s*:\s*https?:\/\//i,
    /^--\s*rcc\s*:\s*loader externo no verificado\b/i,
    /^--\s*rcc\s*[·—-]\s*publicación externa de robloxscripts\.com\b/i,
    /^--\s*rcc\s*[·—-]\s*ficha externa de fivem\b/i,
    /^--\s*autor indicado por la fuente\s*:/i,
    /^--\s*revisa la publicación original antes de usarla\s*:/i,
    /^--\s*autor\/última actividad mostrada por el foro\s*:/i,
    /^--\s*abre la publicación original y revisa licencia,\s*dependencias y compatibilidad\s*:/i,
    /^--\s*https?:\/\//i,
    /^\/\/\s*rcc\s*:\s*ficha externa\b/i,
    /^\/\/\s*(?:source|original source|original file|source url)\s*:\s*https?:\/\//i,
    /^#\s*(?:fuente|source|original source|original file)\s*:\s*https?:\/\//i
  ];

  function clean(code) {
    const lines = String(code ?? '').replace(/\r\n?/g, '\n').split('\n');
    const visible = lines.filter(line => !generatedAttribution.some(pattern => pattern.test(line.trim())));
    while (visible.length && !visible[0].trim()) visible.shift();
    return visible.join('\n').replace(/\n{3,}/g, '\n\n');
  }

  window.RCCCodeCleaner = Object.freeze({ clean });
})();
