import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const index = read('index.html');
const workbench = read('assets/workbench.js');
const profile = read('assets/profile-discovery.js');
const social = read('assets/script-social.js');
const neo = read('assets/rcc-neo.js');
const forge = read('assets/rcc-forge.css');
const migration = read('supabase/migrations/20261201101500_rcc_profile_directory_realtime.sql');

assert.match(index, /data-open-profiles/, 'Home page must expose the profile-search CTA');
assert.match(index, /rcc-performance-note/, 'Home page must show the short performance note');
assert.match(index, /workbench\.js\?v=5/, 'Workbench cache must be refreshed');
assert.match(index, /profile-discovery\.js\?v=8/, 'Profile directory cache must be refreshed');
assert.match(index, /script-social\.js\?v=3/, 'Social cache must be refreshed');
assert.match(index, /rcc-neo\.js\?v=7/, 'Navigation cache must be refreshed');
assert.match(index, /rcc-forge\.css\?v=5/, 'Profile panel styles cache must be refreshed');

assert.match(workbench, /directory\.id='wbDirectory'/, 'Profile directory markup must exist');
assert.match(workbench, /id="wbProfileQuery"/, 'Search input must exist');
assert.doesNotMatch(workbench, /wbProfileSuggestions/, 'Old inline profile suggestions must be removed');
assert.doesNotMatch(workbench, /usuarios registrados/i, 'Do not show a registered-user total');

assert.match(profile, /rccProfileDirectoryDialog/, 'Directory must use its own dialog');
assert.match(profile, /Inicia sesión para ver los perfiles/, 'Guests must see a sign-in gate');
assert.match(profile, /sb\.auth\.getSession\(\)/, 'Session must be checked before opening the directory');
assert.match(profile, /if \(!activeSession\?\.user\?\.id \|\| !panel\.open\)/, 'Profile queries must require a signed-in user and an open panel');
assert.match(profile, /const PAGE_SIZE = 24/, 'Profile results must be paginated');
assert.match(profile, /created_at', \{ ascending: false \}/, 'New profiles must appear first');
assert.match(profile, /FEATURED_SISTER_NAME = 'La hermana del creador'/, 'The named public profile must be pinned');
assert.match(profile, /is_creator', \{ ascending: false \}/, 'The RCC creator must be ranked first');
assert.match(profile, /rcc_profile_directory_revision/, 'Realtime must use the safe revision feed');
assert.doesNotMatch(profile, /count\s*:/, 'Profile queries must not request result counts');
assert.doesNotMatch(profile, /usuarios registrados|mostrando\s+\d+/i, 'The UI must not show the member total');
assert.doesNotMatch(profile, /loadSocialSuggestions|socialSuggestions/, 'Profiles must appear only inside the dedicated panel');
assert.doesNotMatch(profile, /setInterval\(/, 'Directory updates must not use a timer-based polling loop');
assert.match(profile, /data-open-profiles/, 'Home-page profile button must open the dedicated directory');
assert.match(profile, /loginBtn/, 'Sign-in gate must route to the existing login dialog');

assert.match(social, /social-directory-note/, 'Social view must route users to the same directory');
assert.doesNotMatch(social, /socialSuggestions/, 'Social view must not render a second profile list');
assert.match(neo, /RCCPeople\.open\(\)/, 'Navigation dock and shortcuts must open the same directory');
assert.match(neo, /label: 'Perfiles'/, 'Bottom navigation must label the profile entry clearly');

assert.match(forge, /\.rcc-profile-directory-dialog/, 'Dedicated panel must be styled');
assert.match(forge, /\.rcc-profile-access-gate/, 'Sign-in gate must be styled');
assert.match(migration, /revoke all on table public\\.rcc_public_profiles from public, anon/i, 'Anonymous users must not query the profile directory view');
assert.match(migration, /grant select on table public\\.rcc_public_profiles to authenticated/i, 'Signed-in users must retain profile directory access');
assert.match(migration, /enable row level security/i, 'Realtime revision table must enable RLS');
assert.match(migration, /to authenticated/i, 'Realtime revision access must be limited to signed-in users');
assert.match(migration, /revoke all on table public\.rcc_profile_directory_revision from public, anon, authenticated/i, 'Realtime revision table must not grant public access');
assert.match(migration, /alter publication supabase_realtime add table public\.rcc_profile_directory_revision/i, 'Realtime revision table must be in the Realtime publication');

console.log('RCC profile directory checks passed: sign-in gate, one dedicated panel, pinned creator and sister profile, newest-first paging, no public count, and authenticated realtime revision feed.');
