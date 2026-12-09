// Regression checks for the December 8 performance and progressive-loader repair.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const index = read('../index.html');
const performance = read('../assets/rcc-performance.css');
const reduced = read('../assets/rcc-reduced-effects.js');
const neo = read('../assets/rcc-neo.js');
const loader = read('../assets/catalog-loader.js');
const feed = read('../assets/community-feed.js');

assert.match(index,/rcc-performance\.css\?v=20261208-perf-2/,'Performance CSS must be cache-busted');
assert.match(index,/rcc-reduced-effects\.js\?v=20261208-perf-2/,'Reduced-effects JS must be cache-busted');
assert.match(index,/rcc-neo\.js\?v=7/,'Updated pointer-motion guard must be cache-busted');
assert.match(reduced,/\{ passive: true \}/,'Scroll tracking must use a passive listener');
assert.match(performance,/html\.rcc-reduced-effects/,'Reduced-effects state must have a CSS effect');
assert.match(neo,/const finePointer = window\.matchMedia\('\(hover: hover\) and \(pointer: fine\)'\)\.matches/,'Pointer tilt must be limited to fine pointers');
assert.match(neo,/const motionAllowed = !reducedMotion && finePointer/,'Pointer tilt must stop for reduced-motion and coarse-pointer devices');
assert.match(loader,/const indexIdOwners=new Map\(\)/,'Progressive paging must track IDs across fetched pages');
assert.match(loader,/ID duplicado entre partes del índice/,'Cross-page duplicate IDs must fail explicitly');

assert.doesNotMatch(feed,/void load\(\);/,'Community feed JSON must not download on every page view');
assert.match(feed,/const ensureFeed = /,'Community feed must load lazily');
assert.doesNotMatch(feed,/community-feed\.json\?ts=/,'Community feed must stay HTTP-cacheable');
assert.match(performance,/html\.rcc-reduced-effects body\[data-rcc-layout="forge"\]\.rcc-neo-ui\.rcc-neo-layout-ready :is\(header/,'Reduced-effects must remove blur with forge-level specificity');
assert.match(performance,/html\.rcc-is-scrolling body\[data-rcc-layout="forge"\]/,'Scroll rule must match forge-level specificity');

console.log('RCC performance guard and progressive paging regressions: OK');
