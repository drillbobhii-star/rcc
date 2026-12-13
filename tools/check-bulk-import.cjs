// Regression checks for the public Roblox bulk importer.
// Imported code remains inert text and executor APIs are exposed as review flags.
process.env.RCC_BULK_IMPORT_INCLUDE_CODE = '1';

const assert = require('node:assert/strict');
const { makeEntry, detectExecutorApis, parseTarget } = require('./bulk-import.cjs');

const executorCode = `local env = getgenv()
local player = game:GetService("Players").LocalPlayer
print(player.Name)
`;

assert.deepEqual(detectExecutorApis(executorCode), ['getgenv']);
assert.equal(parseTarget('0'), 0, 'Zero means no fixed entry-count cap.');
assert.equal(parseTarget('3000'), 3000);
assert.equal(parseTarget('10001', 3000), 3000, 'Out-of-range values retain a safe fallback.');

const flaggedEntry = makeEntry({
  id: 'executor-sample-1',
  title: 'Blox Fruits farming helper',
  description: 'A public Roblox utility script.',
  source: 'https://scriptblox.com/script/executor-sample-1',
  rawUrl: 'https://scriptblox.com/api/script/raw/executor-sample-1',
  code: executorCode,
  provider: 'ScriptBlox',
  game: 'Blox Fruits',
  author: 'ExampleAuthor',
  tags: ['farming']
});

assert(flaggedEntry, 'Executor APIs alone must not reject a script.');
assert.deepEqual(flaggedEntry.review.riskFlags, ['getgenv']);
assert.match(flaggedEntry.review.riskAssessment, /Revisión manual obligatoria/);
assert.match(flaggedEntry.description, /Código no ejecutado por RCC/);
assert(flaggedEntry.tags.includes('Executor API'));
assert(flaggedEntry.tags.includes('Revisión manual'));

const loaderCode = 'loadstring(game:HttpGet("https://example.com/script.lua"))()';
const loaderEntry = makeEntry({
  id: 'executor-sample-2',
  title: 'Example loader utility',
  description: 'Public script loader example.',
  source: 'https://scriptblox.com/script/executor-sample-2',
  rawUrl: 'https://scriptblox.com/api/script/raw/executor-sample-2',
  code: loaderCode,
  provider: 'ScriptBlox',
  tags: []
});
assert(loaderEntry, 'Common loader APIs must be retained for manual review.');
assert.deepEqual(loaderEntry.review.riskFlags, ['loadstring', 'game:HttpGet']);
const notedLoader = makeEntry({
  id: 'executor-sample-3',
  title: 'Example loader with RCC comments',
  description: 'Imported loader fixture.',
  source: 'https://scriptblox.com/script/executor-sample-3',
  rawUrl: 'https://scriptblox.com/api/script/raw/executor-sample-3',
  code: '-- RCC: loader externo no verificado. Lee la ficha y el código original antes de usarlo.\\n'
    + '-- Fuente: https://scriptblox.com/script/executor-sample-3\\n'
    + loaderCode,
  provider: 'ScriptBlox',
  tags: []
});
assert.equal(notedLoader.code, loaderCode, 'RCC-only loader notes must not leak into imported code');

const benignEntry = makeEntry({
  id: 'benign-sample-1',
  title: 'Basic Roblox helper',
  description: 'A basic helper for Roblox Studio.',
  source: 'https://scriptblox.com/script/benign-sample-1',
  rawUrl: 'https://scriptblox.com/api/script/raw/benign-sample-1',
  code: 'local answer = 42\nprint(answer)',
  provider: 'ScriptBlox',
  tags: []
});
assert(benignEntry);
assert.deepEqual(benignEntry.review.riskFlags, []);

const blockedEntry = makeEntry({
  id: 'malicious-sample-1',
  title: 'Credential stealer sample',
  description: 'Must remain blocked.',
  source: 'https://scriptblox.com/script/malicious-sample-1',
  rawUrl: 'https://scriptblox.com/api/script/raw/malicious-sample-1',
  code: 'local message = "credential stealer"\nprint(message)',
  provider: 'ScriptBlox',
  tags: []
});
assert.equal(blockedEntry, null, 'Explicit stealer indicators must remain blocked.');

console.log('RCC bulk importer review-flag checks passed.');
