const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const read = (file) => readFileSync(path.resolve(__dirname, file), 'utf8');
const html = read('../index.html');
const personalization = read('../assets/personalization.js');
const neo = read('../assets/rcc-neo.css');
const forge = read('../assets/rcc-forge.css');
const studio = read('../assets/studio.css');

assert.match(html, /<body[^>]*data-rcc-layout="forge"/, 'The NEO shell must use a layout marker.');
assert.doesNotMatch(html, /data-rcc-theme="forge"/, 'The old Forge theme marker must be removed.');
assert.doesNotMatch(neo + forge, /data-rcc-theme="forge"/, 'Visual CSS must not depend on the old Forge theme marker.');
assert.match(personalization, /setThemeToken\('--accent-secondary'/, 'Secondary accent tokens must be applied at runtime.');
assert.match(personalization, /document\.addEventListener\('DOMContentLoaded', initializeAppearance/,
  'Saved appearance must be restored after the document is ready.');
assert.match(personalization, /localStorage\.getItem\('rcc_appearance'\)/,
  'Appearance preferences must be restored from localStorage.');
assert.match(personalization, /function persistAppearance\(\)/,
  'Appearance changes must use an explicit persistence helper.');
assert.match(personalization, /localStorage\.setItem\('rcc_appearance', JSON\.stringify\(\{\.\.\.state, paletteVersion:2\}\)\)/,
  'Appearance preferences must be saved with the current palette version.');
assert.match(personalization, /const persisted = save \? persistAppearance\(\) : false;/,
  'Appearance preferences must be persisted before DOM mutations.');
assert.match(personalization, /setThemeToken\('--accent-tertiary'/, 'Tertiary accent tokens must be applied at runtime.');
assert.doesNotMatch(personalization, /panel\.scrollIntoView/, 'Opening appearance settings must not force page scrolling.');
assert.match(studio, /var\(--bg-decoration-color,var\(--accent\)\)/, 'Decorative lettering must use the selected custom color.');
assert.match(studio, /var\(--bg-decoration-opacity/, 'Decorative lettering must honor the opacity control.');
assert.match(studio, /var\(--bg-decoration-blur/, 'Decorative lettering must honor the blur control.');
for (const [name, css] of [['rcc-neo.css', neo], ['rcc-forge.css', forge]]) {
  assert.match(css, /var\(--accent\)/, name + ' must use the active accent token.');
  assert.doesNotMatch(css, /#(?:c4f56b|8cc83f|ff9273|83d8d2|9d89ff|8be9ff)\b/i,
    name + ' must not retain the previous fixed Forge/NEO accent palette.');
}
console.log('RCC theme-token and layout-separation checks passed.');
