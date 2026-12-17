const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
const html=read('index.html');
const language=read('assets/languages.js');
const appearance=read('assets/personalization.js');
const preferenceStore=read('assets/rcc-user-preferences.js');
const migration=read('supabase/migrations/20261217005819_allow_extended_preferred_language_codes.sql');
const member=read('assets/member-community.js');
const memberCss=read('assets/member-community.css');
const glassCss=read('assets/glass-controls.css');

assert.equal((html.match(/id="languageTrigger"/g)||[]).length,1,'The language trigger must exist exactly once.');
assert.equal((html.match(/id="languagePanel"/g)||[]).length,1,'The language panel must exist exactly once.');
assert.match(html,/class="language-picker language-picker--topbar"/,'Language selector must be placed in the top header.');
assert.doesNotMatch(html,/class="language-picker[^"]*notranslate|class="language-picker"[^>]*translate="no"/,'The first-party language picker must not carry Google Translate exclusion markers.');
assert.doesNotMatch(html,/class="language-picker notranslate"/,'The old full-size language picker must not remain in the personalization panel.');
assert.match(html,/id="saveAppearance"/,'Appearance settings must have a visible Save control.');
for(const id of ['glassBlur','glassSaturation','glassGlow'])assert.match(html,new RegExp('id="'+id+'"'),'Missing glass control '+id+'.');












assert.match(html,/id="languageSearch"/,'Top-bar language picker must have a search field.');
assert.match(html,/id="languageAccept"/,'Top-bar language picker must require explicit acceptance.');
assert.match(html,/id="presentationLanguageSearch"/,'RCC presentation must include language search.');
assert.match(html,/id="presentationLanguageAccept"/,'RCC presentation must include an Accept button.');
assert.match(html,/id="translationProvider"/,'A hidden Google Translate host must exist.');
assert.doesNotMatch(html,/assets\/rcc-translations\.js[^\n]*defer/,'The partial first-party dictionary must not override full-page translation.');
assert.match(language,/new window\.google\.translate\.TranslateElement/,'Google Translate must initialize lazily.');
assert.doesNotMatch(language,/includedLanguages\s*:/,'The widget must expose its full available language list.');
assert.match(language,/combo\.options/,'The searchable menu must use the languages actually provided by Google.');
assert.match(language,/languageSearch/,'The top-bar language list must be filterable.');
assert.match(language,/presentationLanguageSearch/,'The presentation language list must be filterable.');
assert.match(language,/preferred_language:code/,'Language changes must save to the account.');
assert.match(language,/rcc_language/,'Language must persist locally for signed-out browsing.');
assert.match(language,/onAuthStateChange/,'Language must reload from the account after sign-in.');
assert.match(language,/localStorage\.setItem\(LOCAL_KEY,code\)/,'The selected language must be retained in browser storage.');
assert.match(migration,/preferred_language ~ '\^\[A-Za-z\]\{2,3\}\(-\[A-Za-z0-9\]\{2,8\}\)\*\,'Private account preference reads and writes must use the same table.');
assert.match(preferenceStore,/auth\.getUser\(\)/,'Account preference writes must use the authenticated user.');
assert.match(preferenceStore,/upsert\(next,\{onConflict:'user_id'\}\)/,'Preferences must be stored by authenticated user ID.');
assert.match(migration,/enable row level security/i,'Private preferences table must enable RLS.');
assert.match(migration,/auth\.uid\(\).*user_id/s,'RLS must scope rows to the signed-in user.');
assert.match(migration,/preferred_language text not null default 'es'/,'Language must default to Spanish.');

assert.match(appearance,/saveButton\.addEventListener\('click'/,'Appearance must require explicit Save.');
assert.match(appearance,/window\.RCCUserPreferences\?\.save\(\{appearance:/,'Saved appearance must synchronize to Supabase.');
assert.match(appearance,/window\.RCCUserPreferences\.load\(\)/,'Saved account appearance must restore at startup.');
assert.match(appearance,/blur:12,saturation:135,glow:18/,'Glass customization must have stable defaults.');
assert.match(member,/selectedBannerPreviewUrl\|\|currentBannerUrl/,'GIF banner previews must use the selected local preview until saved.');
assert.match(member,/bannerPosition\.addEventListener\('change',updateProfilePreview\)/,'Changing banner position must update its preview.');
assert.match(member,/\(isProfileVip\|\|hasBannerPermission\) \? bannerPosition\.value/,'Special banner permissions must retain the selected position.');
assert.match(member,/selectedBannerPreviewUrl\)URL\.revokeObjectURL/,'Temporary GIF previews must be cleaned up.');
assert.match(member,/publicBanner\.style\.backgroundSize='cover'/,'Public banner must use cover sizing.');
assert.match(member,/publicBanner\.style\.backgroundRepeat='no-repeat'/,'Public banner must not tile.');
assert.match(memberCss,/\.rcc-instagram-cover\{[^}]*background-size:cover/,'Profile editor banner must keep the image inside its preview.');
assert.match(glassCss,/\.language-picker--topbar \.language-panel\s*\{[^}]*position:\s*absolute/s,'Top-bar language dropdown must anchor to the selector.');
console.log('RCC account preferences, ES/EN persistence, glass controls and GIF banner checks passed.');
/,'Account preferences must accept language tags such as pt-BR and zh-CN.');
assert.match(glassCss,/\.goog-te-banner-frame/,'Google’s injected top banner must be hidden.');
assert.match(glassCss,/body > \.skiptranslate/,'Google’s body-level translate bar must be hidden.');

assert.match(preferenceStore,/from\(TABLE\)/,'Private account preference reads and writes must use the same table.');
assert.match(preferenceStore,/auth\.getUser\(\)/,'Account preference writes must use the authenticated user.');
assert.match(preferenceStore,/upsert\(next,\{onConflict:'user_id'\}\)/,'Preferences must be stored by authenticated user ID.');
assert.match(migration,/enable row level security/i,'Private preferences table must enable RLS.');
assert.match(migration,/auth\.uid\(\).*user_id/s,'RLS must scope rows to the signed-in user.');
assert.match(migration,/preferred_language text not null default 'es'/,'Language must default to Spanish.');

assert.match(appearance,/saveButton\.addEventListener\('click'/,'Appearance must require explicit Save.');
assert.match(appearance,/window\.RCCUserPreferences\?\.save\(\{appearance:/,'Saved appearance must synchronize to Supabase.');
assert.match(appearance,/window\.RCCUserPreferences\.load\(\)/,'Saved account appearance must restore at startup.');
assert.match(appearance,/blur:12,saturation:135,glow:18/,'Glass customization must have stable defaults.');
assert.match(member,/selectedBannerPreviewUrl\|\|currentBannerUrl/,'GIF banner previews must use the selected local preview until saved.');
assert.match(member,/bannerPosition\.addEventListener\('change',updateProfilePreview\)/,'Changing banner position must update its preview.');
assert.match(member,/\(isProfileVip\|\|hasBannerPermission\) \? bannerPosition\.value/,'Special banner permissions must retain the selected position.');
assert.match(member,/selectedBannerPreviewUrl\)URL\.revokeObjectURL/,'Temporary GIF previews must be cleaned up.');
assert.match(member,/publicBanner\.style\.backgroundSize='cover'/,'Public banner must use cover sizing.');
assert.match(member,/publicBanner\.style\.backgroundRepeat='no-repeat'/,'Public banner must not tile.');
assert.match(memberCss,/\.rcc-instagram-cover\{[^}]*background-size:cover/,'Profile editor banner must keep the image inside its preview.');
assert.match(glassCss,/\.language-picker--topbar \.language-panel\s*\{[^}]*position:\s*absolute/s,'Top-bar language dropdown must anchor to the selector.');
console.log('RCC account preferences, ES/EN persistence, glass controls and GIF banner checks passed.');
