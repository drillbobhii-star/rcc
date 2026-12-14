// Remove only source-page URL comments from user-facing code.
// All other code and comments, including warnings and license notices, stay intact.
(() => {
  'use strict';

  const sourceUrlComment = [
    /^--\s*(?:fuente|source|original source|original file|source url|url de origen|revisa la publicación original antes de usarla)\s*:\s*https?:\/\/\S+\s*$/i,
    /^\/\/\s*(?:fuente|source|original source|original file|source url)\s*:\s*https?:\/\/\S+\s*$/i,
    /^#\s*(?:fuente|source|original source|original file|source url)\s*:\s*https?:\/\/\S+\s*$/i,
    /^;\s*(?:fuente|source|original source|original file|source url)\s*:\s*https?:\/\/\S+\s*$/i
  ];
  const cfxSourcePrompt = /^--\s*abre la publicación original y revisa licencia,\s*dependencias y compatibilidad:\s*$/i;
  const cfxBareUrlComment = /^--\s*https?:\/\/\S+\s*$/i;

  function clean(code) {
    const lines = String(code ?? '').replace(/\r\n?/g, '\n').split('\n');
    return lines.filter((line, index) => {
      const current = line.trim();
      if (sourceUrlComment.some(pattern => pattern.test(current))) return false;
      // Cfx.re stored its source link on a separate comment line after this exact prompt.
      // Do not remove other standalone URL comments from scripts.
      return !(index > 0 && cfxSourcePrompt.test(lines[index - 1].trim()) && cfxBareUrlComment.test(current));
    }).join('\n');
  }

  window.RCCCodeCleaner = Object.freeze({ clean });
})();
