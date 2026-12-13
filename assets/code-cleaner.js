// Remove importer-injected provenance comments from user-facing code.
// Source URLs remain in RCC metadata; executable raw URLs stay inside the code.
(() => {
  'use strict';
  const comment = String.raw`(?:--|\\/\\/|#|;)`;
  const generatedAttribution = [
    new RegExp(`^\\s*${comment}\\s*fuente\\s*:\\s*https?:\\/\\/\\S+.*$`, 'i'),
    new RegExp(`^\\s*${comment}\\s*(?:source|original source|original file|source url|url de origen)\\s*:\\s*https?:\\/\\/\\S+.*$`, 'i'),
    new RegExp(`^\\s*${comment}\\s*rcc\\s*:\\s*loader externo no verificado\\b.*$`, 'i'),
    new RegExp(`^\\s*${comment}\\s*rcc\\s*[·—-]\\s*publicación externa de robloxscripts\\.com\\b.*$`, 'i'),
    new RegExp(`^\\s*${comment}\\s*rcc\\s*[·—-]\\s*ficha externa de fivem\\b.*$`, 'i'),
    new RegExp(`^\\s*${comment}\\s*autor indicado por la fuente\\s*:\\s*.*$`, 'i'),
    new RegExp(`^\\s*${comment}\\s*revisa la publicación original antes de usarla\\s*:\\s*.*$`, 'i'),
    new RegExp(`^\\s*${comment}\\s*autor\\/última actividad mostrada por el foro\\s*:\\s*.*$`, 'i'),
    new RegExp(`^\\s*${comment}\\s*abre la publicación original y revisa licencia,\\s*dependencias y compatibilidad\\s*:\\s*.*$`, 'i'),
    new RegExp(`^\\s*${comment}\\s*https?:\\/\\/\\S+\\s*$`, 'i'),
    new RegExp(`^\\s*\\/\\/\\s*rcc\\s*:\\s*ficha externa\\b.*$`, 'i')
  ];

  function clean(code) {
    const lines = String(code ?? '').replace(/\\r\\n?/g, '\\n').split('\\n');
    const visible = lines.filter(line => !generatedAttribution.some(pattern => pattern.test(line)));
    while (visible.length && !visible[0].trim()) visible.shift();
    return visible.join('\\n').replace(/\\n{3,}/g, '\\n\\n');
  }

  window.RCCCodeCleaner = Object.freeze({ clean });
})();
