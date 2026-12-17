const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
const html=read('index.html');
const index=html;
const language=read('assets/languages.js');
const appearance=read('assets/personalization.js');
const preferenceStore=read('assets/rcc-user-preferences.js');
const initialMigration=read('supabase/migrations/20261217002351_rcc_user_preferences.sql');
const migration=read('supabase/migrations/20261217005819_allow_extended_preferred_language_codes.sql');
const member=read('assets/member-community.js');
const memberCss=read('assets/member-community.css');
const glassCss=read('assets/glass-controls.css');

assert.equal((html.match(/id="languageTrigger"/g)||[]).length,1,'The language trigger must exist exactly once.');
assert.equal((html.match(/id="languagePanel"/g)||[]).length,1,'The language panel must exist exactly once.');
assert.match(html,/class="language-picker language-picker--topbar"/,'Language selector must be placed in the top header.');
assert.doesNotMatch(html,/class="language-picker[^"]*notranslate|class="language-picker"[^>]*translate="no"/,'The language picker must stay translatable.');
assert.doesNotMatch(html,/class="language-picker notranslate"/,'The old full-size language picker must not remain in the personalization panel.');
assert.match(html,/id="saveAppearance"/,'Appearance settings must have a visible Save control.');
for(const id of ['glassBlur','glassSaturation','glassGlow'])assert.match(html,new RegExp('id="'+id+'"'),'Missing glass control '+id+'.');

assert.match(html,/id="languageSearch"/,'Top-bar language picker must have a search field.');
assert.match(html,/id="languageAccept"/,'Top-bar language picker must require explicit acceptance.');
assert.match(html,/id="presentationLanguageSearch"/,'RCC presentation must include language search.');
assert.match(html,/id="presentationLanguageAccept"/,'RCC presentation must include an Accept button.');
assert.match(html,/id="translationProvider"/,'A hidden Google Translate host must exist.');

assert.match(html,/id="personalizationLanguagePicker"/,'Personalization must reuse the shared language selector.');
assert.match(html,/id="personalizationLanguageSearch"/,'Personalization language selector must include search.');
assert.match(html,/id="personalizationLanguageAccept"/,'Personalization language selector must include explicit confirmation.');
assert.match(html,/id="languageClose"/,'Top-bar language selector must have a close button.');
assert.match(html,/id="presentationLanguageClose"/,'Presentation language selector must have a close button.');
assert.match(html,/id="personalizationLanguageClose"/,'Personalization language selector must have a close button.');
assert.match(language,/rcc:sectionrendered/,'The selected language must be reapplied after section navigation.');
assert.match(language,/rcc:results/,'The selected language must be reapplied after dynamic catalog rendering.');
assert.match(language,/combo\.dispatchEvent\(new EventConstructor\('change'/,'Google Translate must receive a bubbling change event.');
assert.match(language,/group\.confirmation\.hidden = false/,'Selecting a language must display an explicit yes/no confirmation.');
assert.match(language,/group\.no\.addEventListener/,'The No action must cancel a pending language change.');
assert.match(language,/group\.close\.addEventListener/,'Every picker must have a close control.');
assert.match(language,/requestCloseGroup/,'A pending language choice must block dismissal until Apply or Cancel is pressed.');
assert.match(language,/event\.stopImmediatePropagation\(\)/,'Outside clicks must not activate controls underneath a pending language choice.');
assert.match(language,/language-panel--shake/,'The picker must shake when dismissal is attempted with an unconfirmed choice.');
assert.match(language,/beforeunload/,'Leaving the page with an unconfirmed language choice must request the browser confirmation.');
assert.match(language,/function syncLeaveGuard\(\)/,'The leave-page guard must follow the pending-selection lifecycle.');
assert.match(language,/removeEventListener\('beforeunload',handleBeforeUnload\)/,'The leave-page guard must be removed after Apply or Cancel.');
assert.match(language,/Cancelar y cerrar/,'Cancel must be an explicit close action.');
assert.match(language,/setGoogleLanguageCookie/,'Google Translate must persist its source/target language cookie.');
assert.match(language,/if \(applicationError\) \{/,'A failed translation must be handled before saving the preference.');
assert.match(language,/const confirmationCopy/,'The Apply and Cancel controls must be localized before translating the page.');
assert.match(language,/updateCurrentLanguage\(currentLanguage,\{preservePending:true\}\)/,'Refreshing Google language options must preserve a pending user selection.');
assert.doesNotMatch(language,/const saved = await persistLanguage\(code,save\);\s*\n\s*if \(!quiet\)\s*\{\s*\n\s*let message;\s*\n\s*if \(applicationError\)/,'A failed translation must not be saved as an active language.');
assert.match(index,/rcc:sectionrendered/,'Catalog section navigation must notify the language controller after rendering.');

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
assert.ok(migration.includes("CHECK (preferred_language ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$')"),'Account preferences must accept extended language tags such as pt-BR and zh-CN.');
assert.match(glassCss,/\.goog-te-banner-frame/,'Google’s injected top banner must be hidden.');
assert.match(glassCss,/body > \.skiptranslate/,'Google’s body-level translate bar must be hidden.');
assert.match(initialMigration,/preferred_language text not null default 'es'/,'Language must default to Spanish.');
assert.match(preferenceStore,/from\(TABLE\)/,'Private account preference reads and writes must use the same table.');
assert.match(preferenceStore,/auth\.getUser\(\)/,'Account preference writes must use the authenticated user.');
assert.match(preferenceStore,/upsert\(next,\{onConflict:'user_id'\}\)/,'Preferences must be stored by authenticated user ID.');
assert.match(initialMigration,/enable row level security/i,'Private preferences table must enable RLS.');
assert.match(initialMigration,/auth\.uid\(\).*user_id/s,'RLS must scope rows to the signed-in user.');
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
assert.match(language,/if \(code === 'es'\) \{\s*combo\.dispatchEvent\(new EventConstructor\('change'/,'Returning to the original language must dispatch the second Google Translate change event.');




for(const id of ['languageAutoDetect','presentationLanguageAutoDetect','personalizationLanguageAutoDetect']) {
  assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,'Automatic language detection control must exist exactly once: '+id);
}
for(const id of ['languageAutoStatus','presentationLanguageAutoStatus','personalizationLanguageAutoStatus']) {
  assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,'Automatic detection status must exist exactly once: '+id);
}
assert.match(language,/navigator\.languages/,'Automatic detection must use the browser preferred-language order.');
assert.match(language,/group\.autoAction === 'loading'\) button\.disabled = true/,'The language list must not be changed while automatic detection is applying a result.');
assert.match(language,/navigator\.language/,'Automatic detection must use the primary browser language as a fallback.');
assert.match(language,/new Intl\.Locale\(preference\)/,'Automatic detection must normalize BCP 47 tags.');
assert.match(language,/findPreferredLanguage\(combo,preferences/,"Automatic detection must match against the provider’s actually offered languages.");
assert.match(language,/requestAutomaticLanguage/,'Automatic detection must ask for confirmation before checking the language.');
assert.match(language,/runAutomaticLanguageDetection/,'Automatic detection must use a separate confirmed run.');
assert.match(language,/findPreferredLanguage\(\{options:\[\]\},\[preferences\[0\]\]\)/,'The source language Spanish must be detectable without loading the external translator.');
assert.match(language,/waitForAutoFeedback/,'Automatic detection must show a short loading state.');
assert.match(language,/applyLanguage\(match\.code,\{save:true\}\)/,'The detected language must be applied and saved through the shared preference flow.');
const matcherStart=language.indexOf('  function findPreferredLanguage(');
const matcherEnd=language.indexOf('\n\n  function requestAutomaticLanguage(',matcherStart);
assert.ok(matcherStart>=0 && matcherEnd>matcherStart,'The preferred-language matcher must be present.');
const matcherSource=language.slice(matcherStart,matcherEnd);
const findPreferredLanguage=vm.runInNewContext(matcherSource+'\nfindPreferredLanguage',{
  isLanguageCode:value=>typeof value==='string' && /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(value)
});
const offered=(...items)=>({options:items.map(([value,textContent])=>({value,textContent}))});
assert.equal(findPreferredLanguage(offered(['pt','Português'],['en','English']),['pt-BR','en-US']).code,'pt','The first preferred language must win with a base-language fallback.');
assert.equal(findPreferredLanguage(offered(['fr','Français'],['en','English']),['fr-CA','en-US']).code,'fr','Regional preferences must fall back to the supported base language.');
assert.equal(findPreferredLanguage(offered(['pt-BR','Português brasileiro'],['en','English']),['pt']).code,'pt-BR','A bare language preference may match an available regional provider variant.');
assert.equal(findPreferredLanguage(offered(['zh-TW','繁體中文'],['zh-CN','简体中文']),['zh-Hant-HK']).code,'zh-TW','Traditional Chinese preferences must match the traditional provider variant.');
assert.equal(findPreferredLanguage(offered(['zh-CN','简体中文'],['en','English']),['zh-Hans-SG']).code,'zh-CN','Simplified Chinese preferences must match the simplified provider variant.');
assert.equal(findPreferredLanguage(offered(['en','English']),['es-DO']).code,'es','Spanish can be selected as RCC source language even when it is not a Google target option.');
assert.equal(findPreferredLanguage(offered(['en','English']),['xx-ZZ']),null,'Unsupported preferences must not silently select a different language.');

assert.match(language,/No utiliza el micrófono/,'Automatic detection must explain that no microphone is used.');
assert.doesNotMatch(language,/getUserMedia|SpeechRecognition/,'Automatic preference detection must not request or listen to microphone audio.');
assert.match(glassCss,/\.language-auto-status\.is-loading::before/,'The automatic detection progress indicator must be styled.');
console.log('RCC account preferences, language picker, automatic language detection, Google Translate and GIF banner checks passed.');
