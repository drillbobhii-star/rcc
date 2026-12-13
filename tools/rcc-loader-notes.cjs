'use strict';

// Remove only RCC's known injected loader-note blocks. Preserve source URLs inside
// executable HttpGet calls, original author comments, and license attribution.
const RCC_LOADER_HEADER = /^\s*--\s*RCC:\s*loader externo no verificado\b/i;
const ROBLOXSCRIPTS_HEADER = /^\s*--\s*RCC\s*[·:]\s*Publicación externa de RobloxScripts\.com;/i;
const GENERATED_METADATA = /^\s*--\s*(?:Fuente:\s*https?:\/\/|Autor indicado por la fuente:|Revisa la publicación original antes de usarla:)/i;

function stripRccGeneratedLoaderNotes(value) {
  if (typeof value !== 'string' || !value) return value;
  const newline = value.includes('\r\n') ? '\r\n' : '\n';
  const lines = value.split(/\r?\n/);
  const cleaned = [];
  let removingGeneratedBlock = false;

  for (const line of lines) {
    if (RCC_LOADER_HEADER.test(line) || ROBLOXSCRIPTS_HEADER.test(line)) {
      removingGeneratedBlock = true;
      continue;
    }
    if (removingGeneratedBlock && (GENERATED_METADATA.test(line) || !line.trim())) {
      continue;
    }
    removingGeneratedBlock = false;
    cleaned.push(line);
  }
  return cleaned.join(newline);
}

module.exports = { stripRccGeneratedLoaderNotes };
