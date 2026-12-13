'use strict';

const RCC_LOADER_MARKERS = [
  /^--\s*RCC\s*:\s*loader externo no verificado\b/i,
  /^--\s*RCC\s*[·:]\s*Publicación externa de RobloxScripts\.com;\s*código no alojado ni auditado por RCC\.?$/i
];
const RCC_LOADER_DETAILS = [
  /^--\s*Fuente:\s*https?:\/\/\S+\s*$/i,
  /^--\s*Autor indicado por la fuente:\s*.+$/i,
  /^--\s*Revisa la publicación original antes de usarla:\s*https?:\/\/\S+\s*$/i
];

function stripRccInjectedLoaderNotes(value) {
  const original = String(value ?? '');
  const lines = original.split(/\r?\n/);
  const hasRccMarker = lines.some(line => RCC_LOADER_MARKERS.some(pattern => pattern.test(line.trim())));
  if (!hasRccMarker) return { code: original, changed: false, removed: 0 };

  let removed = 0;
  const kept = lines.filter(line => {
    const candidate = line.trim();
    const injected = RCC_LOADER_MARKERS.some(pattern => pattern.test(candidate))
      || RCC_LOADER_DETAILS.some(pattern => pattern.test(candidate));
    if (injected) removed++;
    return !injected;
  });
  const code = kept.join('\n').replace(/^(?:[ \t]*\n)+/, '').replace(/[ \t]+$/, '');
  return { code, changed: code !== original, removed };
}

module.exports = { stripRccInjectedLoaderNotes };
