import fs from 'node:fs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const discovery = fs.readFileSync('assets/profile-discovery.js', 'utf8');
const styles = fs.readFileSync('assets/workbench.css', 'utf8');
assert.match(discovery, /const PROFILE_PAGE_SIZE=48/, 'Directory pages should load 48 profiles');
assert.match(discovery, /more\.onclick=\(\)=>\{if\(!more\.disabled\)void loadProfiles\(true\);\}/, 'Load more should call append pagination');
assert.match(discovery, /q\.range\(from,from\+PROFILE_PAGE_SIZE\)/, 'Pagination must request the next range');
assert.match(discovery, /if\(!append\)box\.replaceChildren\(\);[\s\S]*box\.append\(\.\.\.profiles\.map/, 'Appending a page must preserve existing cards');
assert.match(styles, /\.wb-profile-suggestions\s*\{[^}]*backdrop-filter:blur\(/s, 'Search suggestions should use liquid glass');
assert.match(styles, /body\.rcc-social\.social-people #wbProfiles>\.social-skeleton\s*\{[^}]*width:100%[^}]*min-width:0/s, 'Mobile skeletons must stay within the profile grid');
const syntax = spawnSync(process.execPath, ['--check', 'assets/profile-discovery.js'], { encoding: 'utf8' });
assert.equal(syntax.status, 0, syntax.stderr || 'profile-discovery.js must parse');
console.log('Profile discovery pagination and mobile glass styles: OK');
