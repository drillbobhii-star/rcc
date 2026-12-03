import fs from 'node:fs';
import assert from 'node:assert/strict';

const support = fs.readFileSync('assets/support.css', 'utf8');
const guide = fs.readFileSync('assets/rocio-informacion.css', 'utf8');

assert.match(support, /font:\s*17px\/1\.65\s+'DM Sans',system-ui,sans-serif/, 'Rocío help should use RCC Sans body typography');
assert.match(support, /h1,h2,h3,summary\s*\{[^}]*Manrope/, 'Help headings and FAQ summaries should use Manrope');
assert.match(support, /font-size:clamp\(34px,8\.2vw,42px\)/, 'Mobile hero title should scale down');
assert.match(support, /\.report input,.report textarea,.report select\s*\{[^}]*width:100%[^}]*min-width:0[^}]*max-width:100%/s, 'Report fields must stay inside the form');
assert.match(support, /\.community\s*\{[^}]*backdrop-filter:blur\(/s, 'Community panel should use liquid glass blur');
assert.match(support, /\.community\s*\{[^}]*rgba\(/s, 'Community panel should use a translucent background');
assert.doesNotMatch(support, /body\s*\{[^}]*Georgia,serif/, 'Help body should not fall back to a serif typeface');
assert.match(guide, /\.button\{font-family:'DM Sans'/, 'Guide action buttons should use RCC Sans typography');

console.log('Rocío Ayuda RCC Neo styles: OK');
