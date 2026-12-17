const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const read = (file) => readFileSync(path.resolve(__dirname, file), 'utf8');
const html = read('../index.html');
const personalization = read('../assets/personalization.js');
const neo = read('../assets/rcc-neo.css');
const forge = read('../assets/rcc-forge.css');
const studio = read('../assets/studio.css');
const graphite = read('../assets/graphite-studio.css');
const scrollGlass = read('../assets/scroll-glass.js');
const motion = read('../assets/rcc-motion.css');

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
assert.match(personalization, /const saveButton=document\.getElementById\('saveAppearance'\)/,
  'Appearance preferences must have an explicit save control.');
assert.match(personalization, /saveButton\.addEventListener\('click'/,
  'Appearance preferences must only persist after the user activates Save.');
assert.match(personalization, /window\.RCCUserPreferences\?\.save\(\{appearance:/,
  'Appearance preferences must synchronize to the signed-in account.');
assert.match(personalization, /window\.RCCUserPreferences\.load\(\)/,
  'Appearance preferences must restore from the signed-in account.');
assert.match(personalization, /setThemeToken\('--glass-blur'/,
  'Glass blur must be exposed as an adjustable theme token.');
assert.match(personalization, /setThemeToken\('--glass-saturation'/,
  'Glass saturation must be exposed as an adjustable theme token.');
assert.match(personalization, /setThemeToken\('--glass-glow'/,
  'Glass edge glow must be exposed as an adjustable theme token.');
assert.doesNotMatch(personalization, /updateScrollTint|backgroundTextBlur|bgTextOpacity/,
  'Appearance settings must not run scroll tint or expose removed background text controls.');
assert.doesNotMatch(personalization, /requestAnimationFrame|addEventListener\('scroll'/,
  'Appearance controls must not add a continuous scroll rendering loop.');
const glassControls = read('../assets/personalization.css');
assert.match(glassControls, /--glass-blur/,'Existing panels must read the blur token.');
assert.match(glassControls, /--glass-saturation/,'Existing panels must read the saturation token.');
assert.match(glassControls, /--glass-glow/,'Existing panels must read the restrained glow token.');
assert.doesNotMatch(glassControls, /\.card[^}]*backdrop-filter|\.grid[^}]*backdrop-filter/s,
  'Glass blur must not be applied to the script-card grid.');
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
  'Legacy particle and animated-background layers must stay removed.');
assert.match(html, /class="rcc-watermark-stage" aria-hidden="true"/,
  'RCC may show one decorative, non-interactive brand watermark.');
assert.match(html, /class="rcc-watermark-text">RCC<\/span>/,
  'The decorative watermark must display the RCC wordmark.');
assert.match(motion, /\.rcc-watermark-stage\s*\{[^}]*position:\s*fixed;[^}]*contain:\s*strict;[^}]*pointer-events:\s*none;/s,
  'The RCC watermark must be isolated, non-interactive and contained.');
assert.match(motion, /\.rcc-watermark-text\s*\{[^}]*font:\s*900[^}]*\}/s,
  'The watermark must use the lightweight CSS wordmark instead of an image or canvas.');
assert.match(motion, /body\.rcc-neo-ui\s+\.rcc-watermark-text\s*\{[^}]*animation:\s*rcc-motion-glass-logo/s,
  'The RCC wordmark may use the dedicated transform-only motion.');
assert.doesNotMatch(html, /assets\/interactive-glass\.(?:css|js)/,
  'Legacy pointer ripples and cursor trails must stay disabled.');
assert.doesNotMatch(html, /assets\/(?:rcc-performance|rcc-reduced-effects)\.(?:css|js)/,
  'Broad performance and reduced-effects overlays must stay disabled.');
assert.match(html, /assets\/scroll-glass\.js\?v=1/,
  'The lightweight, dedicated scroll-glass controller must be loaded.');
assert.match(scrollGlass, /window\.addEventListener\('scroll',\s*scheduleUpdate,\s*\{\s*passive:\s*true\s*\}\)/,
  'Scroll tracking must use a passive listener.');
assert.match(scrollGlass, /requestAnimationFrame\(updateScrollState\)/,
  'Scroll updates must be coalesced to one animation frame.');
assert.match(scrollGlass, /classList\.toggle\('rcc-page-scrolled'/,
  'Scroll state must only toggle a root class.');
assert.match(graphite, /position:\s*sticky/,
  'The top header must remain in flow while sticking at the top.');
assert.match(graphite, /html\.rcc-page-scrolled body\[data-rcc-layout="forge"\] header/,
  'The header must receive the stronger glass material while scrolled.');
assert.match(graphite, /prefers-reduced-motion:\s*reduce/,
  'Scroll transitions must respect reduced-motion preferences.');
assert.match(graphite, /prefers-reduced-transparency:\s*reduce/,
  'Scroll blur must respect reduced-transparency preferences.');
assert.doesNotMatch(graphite, /transition:[^}]*backdrop-filter/s,
  'Backdrop blur must switch states without an expensive animated filter interpolation.');
assert.doesNotMatch(graphite, /#scripts\s*>\s*\.card\s*\{[^}]*backdrop-filter\s*:/s,
  'Script cards must not receive backdrop blur.');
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
