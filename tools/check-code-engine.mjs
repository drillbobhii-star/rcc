import assert from 'node:assert/strict';
import { detect, detectDetailed, obfuscate, tokenize, analyzeCode, LANGUAGES } from '../assets/code-engine.js';

const samples = {
  lua: 'local player = game:GetService("Players").LocalPlayer\nprint(player.Name)',
  javascript: 'const value = 42; console.log("hello", value);',
  typescript: 'interface User { name: string }\nconst user: User = { name: "RCC" };',
  python: 'from pathlib import Path\ndef main():\n    print("hello")\nif __name__ == "__main__": main()',
  java: 'package demo; import java.util.List; public class Main { public static void main(String[] args) { System.out.println("hello"); } }',
  csharp: 'using System; public class Program { public static void Main() { Console.WriteLine("hello"); } }',
  kotlin: 'fun main() { val message: String = "hello"; println(message) }'
};
for (const [language, code] of Object.entries(samples)) {
  assert.equal(detect(code), language, language + ' detector');
  assert.equal(tokenize(code, language).map(token => token.text).join(''), code, language + ' tokenizer must preserve every source character');
  const result = obfuscate(code, language, { profile: 'balanced' });
  assert.ok(result.includes('Created by RCC Obfuscator 2.0'), language + ' RCC banner');
  assert.ok(!result.includes('hello'), language + ' should encode ordinary strings in balanced mode');
  assert.ok(result.startsWith(language === 'lua' ? '-- Created' : language === 'python' ? '# Created' : '/* Created'), language + ' banner or preserved preamble');
  assert.equal(obfuscate(result, language, { profile: 'light' }).split('Created by RCC Obfuscator 2.0').length - 1, 1, language + ' must not duplicate its banner');
}
assert.equal(detect('print("public class Fake")'), 'unknown', 'ignore code-like text inside strings');
assert.equal(detectDetailed('').confidence, 0);
assert.equal(Object.keys(LANGUAGES).length, 7);
assert.throws(() => obfuscate(samples.lua, 'python', { profile: 'strong' }), /parece ser Lua/);
assert.throws(() => obfuscate('print(1)', 'lua', { profile: 'strong' }), /No se pudo confirmar/);
assert.doesNotThrow(() => obfuscate('print(1)', 'lua', { profile: 'strong', confirmUnknown: true }));

const light = obfuscate('local value = "keep"; -- remove me\nprint(value)', 'lua', { profile: 'light', confirmUnknown: true });
assert.ok(light.includes('"keep"'), 'light profile must preserve source strings');
assert.doesNotMatch(light, /remove me/, 'light profile must remove non-functional comments');
const lua = obfuscate('local n = 120 -- comment\nprint("RCC")', 'lua', { profile: 'strong' });
assert.match(lua, /0x78/);
assert.doesNotMatch(lua, /comment/);
assert.match(lua, /\\082\\067\\067/);
const python = obfuscate('#!/usr/bin/env python3\n# -*- coding: utf-8 -*-\nprint("Hola") # comment', 'python', { profile: 'balanced', confirmUnknown: true });
assert.ok(python.startsWith('#!/usr/bin/env python3\n# -*- coding: utf-8 -*-\n# Created by RCC'));
assert.doesNotMatch(python, /# comment/);
assert.match(python, /\\x48/);
const js = obfuscate('const text = "hello"; // comment\nconsole.log(text);', 'javascript', { profile: 'strong' });
assert.match(js, /\\x68\\x65\\x6c\\x6c\\x6f/);
assert.doesNotMatch(js, /comment/);
assert.match(js, /const text/);
assert.throws(() => obfuscate('const x = "unfinished', 'javascript', { profile: 'balanced', confirmUnknown: true }), /sin cerrar/);
assert.throws(() => obfuscate('--[=[ unfinished', 'lua', { profile: 'balanced', confirmUnknown: true }), /sin cerrar/);
const regexSource = 'const pattern = /["\']https?:\\/\\//gi;\nconsole.log(pattern); // removable comment';
const regexTokens = tokenize(regexSource, 'javascript');
assert.equal(regexTokens.map(token => token.text).join(''), regexSource);
const regexOutput = obfuscate(regexSource, 'javascript', { profile: 'balanced' });
assert.ok(regexOutput.includes('/["\']https?:\\/\\//gi'));
assert.doesNotMatch(regexOutput, /removable comment/);


// A regex may begin an expression statement immediately after a control condition.
// The lexer must not mistake its escaped slashes for the start of a line comment.
const controlRegexSource = 'if (ready()) /* condition comment */ /https?:\\/\\//.test(url);\nconsole.log("ok"); // removable tail';
const controlRegexTokens = tokenize(controlRegexSource, 'javascript');
const controlRegexToken = controlRegexTokens.find(token => token.type === 'regex');
assert.equal(controlRegexToken?.text, '/https?:\\/\\//', 'recognize regex after nested control-condition parentheses');
const controlRegexOutput = obfuscate(controlRegexSource, 'javascript', { profile: 'balanced' });
assert.ok(controlRegexOutput.includes('/https?:\\/\\//'), 'preserve control-statement regex exactly');
assert.doesNotMatch(controlRegexOutput, /removable tail/, 'remove comments after the regex, not inside it');

// A call expression followed by division is not a regex literal.
const divisionSource = 'const ratio = ready() / 2;\nconsole.log(ratio);';
assert.ok(!tokenize(divisionSource, 'javascript').some(token => token.type === 'regex'));
assert.ok(obfuscate(divisionSource, 'javascript', { profile: 'balanced' }).includes('ready() / 2'));

const directives = obfuscate('// @license MIT\n/// <reference types="node" />\ninterface User { name: string }\nconst user: User = { name: "ok" };', 'typescript', { profile: 'balanced' });
assert.match(directives, /@license MIT/);
assert.match(directives, /<reference types/);
const csInterpolated = 'using System; public class Program { public static void Main() { var text = @$"Hello {Environment.UserName}"; } }';
const csTokens = tokenize(csInterpolated, 'csharp');
assert.equal(csTokens.map(token => token.text).join(''), csInterpolated);
assert.ok(csTokens.some(token => token.type === 'interpolation'));
const catalog = [{name:'Door',code:samples.lua,game:'Test place',description:'Opens a door'}];
assert.match(analyzeCode(samples.lua,catalog), /Test place/);
assert.match(analyzeCode(samples.typescript), /TypeScript/);
const large = 'local x = "hello"\n'.repeat(50000);
assert.ok(obfuscate(large,'lua',{profile:'balanced',confirmUnknown:true}).length > large.length);
console.log('RCC Obfuscator 2.0 checks passed for 7 languages, detection, mismatch, confirmation, banners, directives and transforms.');
