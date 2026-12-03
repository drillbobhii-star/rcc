import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../assets/workbench.css', import.meta.url), 'utf8');
const mobile = css.slice(css.lastIndexOf('@media(max-width:780px)'));

assert.match(mobile, /#wbDirectory[\s\S]*?width:100%[\s\S]*?min-width:0[\s\S]*?max-width:100%/, 'Mobile directory must fit the viewport');
assert.match(mobile, /#wbProfiles[\s\S]*?width:100%[\s\S]*?min-width:0[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, 'Profile grid must use shrink-safe columns');
assert.match(css, /social-person-photo[\s\S]*?flex:0 0 auto/, 'Profile avatar wrapper must not shrink');
assert.match(css, /social-person-photo img[\s\S]*?flex:0 0 74px/, 'Profile avatar image must retain its dimensions');
assert.match(css, /#wbProfiles \\+ \.social-retry[\s\S]*?margin:18px auto 0/, 'Load-more button must have independent spacing');
assert.match(css, /#wbProfiles \\+ \.social-retry \\+ small[\s\S]*?margin:14px auto 0[\s\S]*?text-align:center/, 'Private favorites note must sit below load-more without overlap');
assert.match(css, /@media\(max-width:560px\)[\s\S]*?grid-template-columns:minmax\(0,1fr\)/, 'Narrow phones must use a single readable card column');

console.log('RCC mobile profile directory layout checks passed.');
