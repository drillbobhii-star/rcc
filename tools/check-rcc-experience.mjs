import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../assets/rcc-neo-experience.css', import.meta.url), 'utf8');
const js = readFileSync(new URL('../assets/rcc-neo-experience.js', import.meta.url), 'utf8');

assert.match(html, /rcc-neo-experience\.css\?v=1/);
assert.match(html, /rcc-neo-experience\.js\?v=1/);
assert.match(html, /assets\/personalization\.js/);
assert.match(html, /assets\/main-panel-personalization\.js/);
assert.match(html, /assets\/script-social\.js/);
assert.match(html, /assets\/profile-discovery\.js/);
assert.match(css, /prefers-reduced-motion/);
assert.match(css, /data-rcc-wallpaper/);
assert.match(css, /rcc-fx-settings/);
assert.match(js, /rcc_experience_fx_v1/);
assert.match(js, /rccMainCustomize/);
assert.match(js, /data-rcc-fx/);
assert.match(js, /data-rcc-wallpaper/);
console.log('RCC Neo Experience: visual layer, existing modules and accessibility hooks verified.');
