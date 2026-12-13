const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const read = (file) => readFileSync(path.resolve(__dirname, file), 'utf8');
const html = read('../index.html');
const personalization = read('../assets/personalization.js');
const neo = read('../assets/rcc-neo.css');
const forge = read('../assets/rcc-forge.css');
const studio = read('../assets/studio.css');
const workbench = read('../assets/workbench.css');

const themePresetNames = [...personalization.matchAll(/^      ([a-z]+):\{/gm)].map(match => match[1]);

assert.match(html, /<body[^>]*data-rcc-layout="forge"/, 'RCC must retain its layout marker.');
assert.doesNotMatch(html, /data-rcc-theme="forge"/, 'The old Forge theme marker must stay removed.');
assert.doesNotMatch(neo + forge, /data-rcc-theme="forge"/, 'Visual CSS must not depend on the old Forge theme marker.');

assert.match(personalization, /setThemeToken\('--accent-secondary'/, 'Secondary accent tokens must be applied at runtime.');
assert.match(personalization, /setThemeToken\('--accent-tertiary'/, 'Tertiary accent tokens must be applied at runtime.');
assert.match(personalization, /document\.addEventListener\('DOMContentLoaded',initializeAppearance/,
  'Saved appearance must be restored after the document is ready.');
assert.match(personalization, /localStorage\.getItem\('rcc_appearance'\)/,
  'Appearance preferences must be restored from localStorage.');
assert.match(personalization, /function persistAppearance\(\)/,
  'Appearance changes must use an explicit persistence helper.');
assert.match(personalization, /localStorage\.setItem\('rcc_appearance',JSON\.stringify\(\{\.\.\.state,paletteVersion:2\}\)\)/,
  'Appearance preferences must be saved with the current palette version.');
assert.match(personalization, /const persisted=save\?persistAppearance\(\):false;/,
  'Appearance preferences must be persisted before DOM mutations.');
assert.doesNotMatch(personalization, /updateScrollTint|backgroundTextBlur|bgTextOpacity|--glass-blur/,
  'Appearance settings must not run scroll tint or expose removed background blur controls.');
assert.doesNotMatch(personalization, /requestAnimationFrame|addEventListener\('scroll'/,
  'Appearance settings must not add a continuous scroll rendering loop.');

assert.deepEqual(themePresetNames, ['orange','sky','monochrome','blue','black','android','hyper','nothing'],
  'All eight appearance presets must remain available.');
assert.doesNotMatch(html + personalization, /data-theme=["']ios["']|name:'iOS'|Azul frío y contraste|classList\.(?:add|toggle)\(\s*["']ios-glass["']\s*\)/,
  'The removed iOS appearance preset must not remain selectable or applied; legacy cleanup is allowed.');
assert.match(html, /let studioOnly = false;/, 'Roblox Studio state must be declared before catalog rendering.');
assert.match(html, /let releaseView = '';/, 'Catalog view state must be declared before external trend scripts run.');
assert.match(html, /let trendCounts = Object\.create\(null\);/, 'Trend counters must be shared with the external ranking script.');
assert.match(html, /let trendStatus = 'loading';/, 'Trend status must be declared in the shared page script.');
assert.doesNotMatch(html, /body\.(?:sky|blue|black|orange|monochrome|android|hyper|nothing)-glass \.section-tabs\s*\{/,
  'Other themes must not introduce competing navigation layout rules.');

assert.doesNotMatch(html, /class="glass-background"|id="glassBackground"|class="blob blob[12]"/,
  'The animated background DOM must be removed.');
assert.doesNotMatch(html, /assets\/(?:interactive-glass|rcc-performance|rcc-reduced-effects)\.(?:css|js)/,
  'The cursor-effect and scroll-blur layers must not be loaded.');
assert.doesNotMatch(html, /assets\/rcc-(?:neo|forge)\.css/,
  'The previous overlay layout stylesheets must not be loaded.');
assert.match(html, /class="rcc-performance-note"/, 'The RCC performance note must remain visible.');
assert.match(html, /RCC sacrificaba rendimiento por belleza/, 'The requested RCC note must keep its wording.');

assert.match(studio, /var\(--bg-decoration-color,var\(--accent\)\)/,
  'The studio stylesheet must remain compatible with theme accent tokens.');
for (const [name, css] of [['rcc-neo.css', neo], ['rcc-forge.css', forge]]) {
  assert.match(css, /var\(--accent\)/, name + ' must remain compatible with the active accent token.');
  assert.doesNotMatch(css, /#(?:c4f56b|8cc83f|ff9273|83d8d2|9d89ff|8be9ff)\b/i,
    name + ' must not retain the previous fixed Forge/NEO accent palette.');
}
console.log('RCC clean-interface and theme-token checks passed.');

assert.match(workbench, /body \.app\{margin-left:0\}/, 'The desktop catalog must not reserve space for a hidden sidebar.');
assert.doesNotMatch(workbench, /body \.app\{margin-left:254px\}/, 'A hidden sidebar must not create a large empty desktop gutter.');
assert.match(workbench, /@media \(min-width: 901px\)[\s\S]*body #heroTitle \{[\s\S]*font-size: clamp\(34px, 3\.2vw, 48px\)/, 'Desktop hero typography must stay within a compact responsive size.');
