// Run with an external jsdom install.
const { JSDOM } = require(require('node:path').join(process.argv[2], 'jsdom'));
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync('index.html', 'utf8');
const socialBar = 'https://bauval.org/14/fc6ba4026bb400fdcddecf5eac03b770';
const nativeBanner = 'https://bauval.org/21/9aad4bb1cd81bcc09dea7e57f5e75fe7';
const nativeContainer = 'container-9aad4bb1cd81bcc09dea7e57f5e75fe7';
assert.equal(html.split(socialBar).length - 1, 0);
assert.equal(html.split(nativeBanner).length - 1, 1);
assert.equal(html.split(nativeContainer).length - 1, 1);
assert(html.indexOf(nativeBanner) < html.indexOf('<div class="grid" id="scripts">'));
assert(!html.slice(0, html.indexOf('id="scripts"')).includes('NOTA RCC'));

const dom = new JSDOM(html, { url: 'https://example.test', runScripts: 'outside-only' });
const { window } = dom;
const context = dom.getInternalVMContext();
const document = window.document;
const timers = new Map();
let sequence = 0;

window.setInterval = (fn, ms) => {
  timers.set(++sequence, { fn, ms });
  return sequence;
};
window.clearInterval = id => timers.delete(id);
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; };

for (const file of ['review-signals', 'script-review']) {
  vm.runInContext(fs.readFileSync('assets/' + file + '.js', 'utf8'), context);
}

const review = window.RCCScriptReview;
const script = {
  id: 'review-test',
  name: 'Prueba de inventario',
  catalog_section: 'games',
  platform: 'roblox',
  code: 'loadstring(game:HttpGet("https://example.test/code"))()',
  review: {
    status: 'patched',
    provider: 'RScripts',
    source: 'https://rscripts.net/script/example'
  }
};

const target = document.createElement('div');
target.innerHTML = '<div class="badges"></div><p class="compat-status"></p><section class="compat-detail"></section>';
document.body.append(target);

review.card(script, target);
review.detail(script, target);

assert.equal(target.querySelectorAll('.patched-badge').length, 2);
assert.equal(target.querySelectorAll('.review-tip').length, 0);
assert.equal(target.querySelectorAll('.review-tip-image').length, 0);
assert(!target.textContent.includes('NOTA RCC'));
assert(!target.textContent.includes('Meme RCC'));

review.comments(script.id, [
  { text: 'me funciona bien' },
  { text: 'no funciona' },
  { text: 'me banearon' },
  { text: 'funciona bien?' },
  { text: 'si funciona avisen' }
]);
assert.match(review.assessment(script).message, /marcado como parcheado/);

const summary = review.summarize([
  { text: 'me funciona bien' },
  { text: 'no funciona' },
  { text: 'funciona bien?' },
  { text: 'not patched' },
  { text: 'me banearon' }
]);
assert.equal(summary.positive, 1);
assert.equal(summary.negative, 1);
assert.equal(summary.ban, 1);

const good = {
  ...script,
  id: 'good',
  review: {
    status: 'source-unpatched',
    commentsStatus: 'reviewed',
    externalComments: { total: 2, positive: 2, negative: 0, ban: 0 }
  }
};
assert.match(review.assessment(good).message, /2 comentario\(s\) favorables/);
assert.equal(review.confirm(good, () => assert.fail('Unpatched must bypass dialog')), false);

review.commentsUnavailable(good.id);
assert.equal(review.assessment(good).message, '');

let actions = 0;
review.confirm(script, () => actions++);
assert(document.querySelector('dialog.patched-confirm').open);
assert(document.querySelector('dialog.patched-confirm .btn-primary').disabled);

document.querySelector('dialog.patched-confirm .btn-primary').click();
assert.equal(actions, 0);

const tick = () => {
  for (const { fn, ms } of [...timers.values()]) {
    if (ms === 1000) fn();
  }
};

for (let i = 0; i < 5; i++) tick();
assert.equal(actions, 0);
assert(!document.querySelector('dialog.patched-confirm .btn-primary').disabled);

document.querySelector('dialog.patched-confirm .btn-ghost').click();
assert.equal(document.querySelector('dialog.patched-confirm'), null);
assert.equal(actions, 0);

review.confirm(script, () => actions++);
for (let i = 0; i < 5; i++) tick();
document.querySelector('dialog.patched-confirm .btn-primary').click();
assert.equal(actions, 1);
assert.equal(document.querySelector('dialog.patched-confirm'), null);

review.confirm(script, () => actions++);
review.cancel();
for (let i = 0; i < 5; i++) tick();
assert.equal(actions, 1);
assert.equal([...timers.values()].filter(timer => timer.ms === 1000).length, 0);

review.confirm(script);
document.querySelector('dialog.patched-confirm').dispatchEvent(
  new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
);
assert.equal(document.querySelector('dialog.patched-confirm'), null);

assert(!document.querySelector('.catalog-audit'));
assert.match(document.getElementById('catalogNews').textContent, /5 segundos/);
vm.runInContext(fs.readFileSync('assets/personalization.js', 'utf8'), context);
document.querySelector('[data-theme="orange"]').click();
assert.equal(document.body.dataset.ui, 'orange');

console.log('Review UI OK: rotating notes and meme requests removed; patched warnings, report summaries, countdown, cancellation, Escape, timer cleanup, news and orange theme preserved.');
dom.window.close();
