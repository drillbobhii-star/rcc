/* RCC language picker backed by Google Translate, with device and account persistence. */
(() => {
  'use strict';

  const LOCAL_KEY = 'rcc_language';
  const providerId = 'translationProvider';
  const fallbackLanguages = [
    {code:'es',name:'Español'},
    {code:'en',name:'English'}
  ];
  const isLanguageCode = value =>
    typeof value === 'string' && /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(value);

  const topbar = {
    root:document.querySelector('.language-picker--topbar'),
    trigger:document.getElementById('languageTrigger'),
    panel:document.getElementById('languagePanel'),
    search:document.getElementById('languageSearch'),
    list:document.getElementById('languageList'),
    accept:document.getElementById('languageAccept'),
    status:document.getElementById('languageStatus')
  };
  const presentation = {
    root:document.getElementById('presentationLanguagePicker'),
    trigger:document.getElementById('presentationLanguageToggle'),
    panel:document.getElementById('presentationLanguagePanel'),
    search:document.getElementById('presentationLanguageSearch'),
    list:document.getElementById('presentationLanguageList'),
    accept:document.getElementById('presentationLanguageAccept'),
    status:document.getElementById('presentationLanguageStatus')
  };

  if (!topbar.root || !topbar.trigger || !topbar.panel || !topbar.search ||
      !topbar.list || !topbar.accept || !topbar.status) return;

  const groups = [topbar, presentation].filter(group =>
    group.root && group.trigger && group.panel && group.search &&
    group.list && group.accept && group.status
  );

  let availableLanguages = fallbackLanguages.slice();
  let currentLanguage = 'es';
  let draftLanguage = 'es';
  let translatorPromise = null;

  const getLanguage = code =>
    availableLanguages.find(item => item.code === code) ||
    fallbackLanguages.find(item => item.code === code) ||
    {code,name:code};

  function setStatus(message, onlyGroup) {
    (onlyGroup ? [onlyGroup] : groups).forEach(group => {
      group.status.textContent = message;
    });
  }

  function flagFor(code) {
    if (code === 'es') return '🇪🇸';
    if (code === 'en') return '🇬🇧';
    return '🌐';
  }

  function updateCurrentLanguage(code) {
    currentLanguage = code;
    draftLanguage = code;
    const language = getLanguage(code);
    topbar.trigger.textContent = flagFor(code) + ' ' + code.toUpperCase() + ' ▾';
    topbar.trigger.setAttribute('aria-label', 'Idioma actual: ' + language.name);
    topbar.trigger.title = language.name;
    topbar.root.dataset.language = code;
    document.documentElement.lang = code;
    document.documentElement.dataset.rccLanguage = code;
    document.documentElement.dir = ['ar','fa','he','iw','ur','ps','sd','ug','yi'].includes(code.split('-')[0]) ? 'rtl' : 'ltr';
    groups.forEach(group => renderGroup(group));
  }

  function renderGroup(group) {
    const query = group.search.value.trim().toLocaleLowerCase();
    const matches = availableLanguages.filter(language =>
      language.name.toLocaleLowerCase().includes(query) ||
      language.code.toLocaleLowerCase().includes(query)
    );
    group.list.replaceChildren();

    if (!matches.length) {
      const empty = document.createElement('p');
      empty.className = 'language-empty';
      empty.textContent = 'No se encontraron idiomas.';
      group.list.append(empty);
      return;
    }

    matches.forEach(language => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.language = language.code;
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(language.code === draftLanguage));
      button.setAttribute('aria-pressed', String(language.code === draftLanguage));
      button.textContent = language.name + '  ·  ' + language.code;
      button.addEventListener('click', () => {
        draftLanguage = language.code;
        groups.forEach(renderGroup);
        setStatus(language.name + ' seleccionado. Pulsa «Aceptar» para aplicar.', group);
      });
      group.list.append(button);
    });
  }

  function renderAllGroups() {
    groups.forEach(renderGroup);
  }

  function extractLanguages(combo) {
    const seen = new Set();
    const list = [];
    Array.from(combo.options).forEach(option => {
      const code = (option.value || '').trim();
      const name = (option.textContent || '').trim();
      if (!code || !name || !isLanguageCode(code) || seen.has(code)) return;
      seen.add(code);
      list.push({code,name});
    });
    fallbackLanguages.forEach(language => {
      if (!seen.has(language.code)) list.push(language);
    });
    list.sort((a,b) => a.name.localeCompare(b.name, undefined, {sensitivity:'base'}));
    availableLanguages = list;
    renderAllGroups();
  }

  function getGoogleCombo() {
    return document.querySelector('.goog-te-combo');
  }

  function waitForGoogleCombo(resolve, reject, startedAt) {
    const combo = getGoogleCombo();
    if (combo && combo.options && combo.options.length > 10) {
      extractLanguages(combo);
      resolve(combo);
      return;
    }
    if (Date.now() - startedAt > 20000) {
      reject(new Error('Google Translate no terminó de cargar la lista de idiomas.'));
      return;
    }
    setTimeout(() => waitForGoogleCombo(resolve,reject,startedAt),150);
  }

  function loadGoogleTranslator() {
    const existing = getGoogleCombo();
    if (existing && existing.options.length > 10) {
      extractLanguages(existing);
      return Promise.resolve(existing);
    }
    if (translatorPromise) return translatorPromise;

    translatorPromise = new Promise((resolve,reject) => {
      const provider = document.getElementById(providerId);
      if (!provider) {
        reject(new Error('Falta el contenedor del traductor.'));
        return;
      }

      const startedAt = Date.now();
      let initialized = false;
      const initialize = () => {
        if (initialized) return;
        initialized = true;
        try {
          if (!window.google || !window.google.translate ||
              !window.google.translate.TranslateElement) {
            throw new Error('Google Translate no está disponible.');
          }
          new window.google.translate.TranslateElement({
            pageLanguage:'es',
            autoDisplay:false
          },providerId);
          waitForGoogleCombo(resolve,reject,startedAt);
        } catch (error) {
          reject(error);
        }
      };

      window.rccGoogleTranslateReady = initialize;
      if (window.google && window.google.translate &&
          window.google.translate.TranslateElement) {
        initialize();
      } else {
        let script = document.querySelector('script[data-rcc-google-translate]');
        if (!script) {
          script = document.createElement('script');
          script.src = 'https://translate.google.com/translate_a/element.js?cb=rccGoogleTranslateReady';
          script.async = true;
          script.dataset.rccGoogleTranslate = 'true';
          script.onerror = () => reject(new Error('No se pudo cargar Google Translate.'));
          document.head.append(script);
        }
        const started = Date.now();
        const pollApi = () => {
          if (window.google && window.google.translate &&
              window.google.translate.TranslateElement) initialize();
          else if (Date.now() - started > 20000) {
            reject(new Error('Google Translate no respondió. Comprueba tu conexión.'));
          } else setTimeout(pollApi,150);
        };
        pollApi();
      }
    }).catch(error => {
      translatorPromise = null;
      const failedScript = document.querySelector('script[data-rcc-google-translate]');
      if (failedScript && !(window.google && window.google.translate && window.google.translate.TranslateElement)) failedScript.remove();
      throw error;
    });
    return translatorPromise;
  }

  async function prepareLanguagePicker() {
    setStatus('Cargando idiomas disponibles…');
    try {
      await loadGoogleTranslator();
      setStatus('Lista completa de idiomas disponible.');
    } catch (error) {
      console.warn('No se pudo cargar el selector de Google Translate:',error);
      setStatus('No se pudo cargar la lista. Comprueba tu conexión y vuelve a abrir el selector.');
    }
  }

  function openGroup(group) {
    group.panel.hidden = false;
    group.trigger.setAttribute('aria-expanded','true');
    group.search.focus({preventScroll:true});
    prepareLanguagePicker();
  }

  function closeGroup(group) {
    group.panel.hidden = true;
    group.trigger.setAttribute('aria-expanded','false');
  }

  topbar.trigger.addEventListener('click', () => {
    if (topbar.panel.hidden) openGroup(topbar);
    else closeGroup(topbar);
  });

  if (presentation.trigger) {
    presentation.trigger.addEventListener('click', () => {
      if (presentation.panel.hidden) openGroup(presentation);
      else closeGroup(presentation);
    });
  }

  groups.forEach(group => {
    group.search.addEventListener('input', () => renderGroup(group));
    group.accept.addEventListener('click', async () => {
      const choice = draftLanguage;
      group.accept.disabled = true;
      setStatus('Aplicando idioma y guardando preferencia…');
      try {
        await applyLanguage(choice,{save:true});
        groups.forEach(closeGroup);
      } finally {
        groups.forEach(item => { item.accept.disabled = false; });
      }
    });
  });

  document.addEventListener('click',event => {
    groups.forEach(group => {
      if (!group.root.contains(event.target)) closeGroup(group);
    });
  });

  document.addEventListener('keydown',event => {
    if (event.key === 'Escape') {
      groups.forEach(group => {
        if (!group.panel.hidden) {
          closeGroup(group);
          group.trigger.focus();
        }
      });
    }
  });

  async function persistLanguage(code,saveToAccount) {
    let localSaved = false;
    try {
      localStorage.setItem(LOCAL_KEY,code);
      localSaved = true;
    } catch (error) {
      console.warn('No se pudo guardar el idioma en este navegador:',error);
    }

    let accountResult = null;
    let accountError = null;
    if (saveToAccount && window.RCCUserPreferences) {
      try {
        accountResult = await window.RCCUserPreferences.save({preferred_language:code});
      } catch (error) {
        accountError = error;
        console.warn('No se pudo sincronizar el idioma con Supabase:',error);
      }
    }
    return {localSaved,accountResult,accountError};
  }

  async function applyLanguage(code,{save=true}={}) {
    if (!isLanguageCode(code)) throw new Error('El código de idioma no es válido.');
    const language = getLanguage(code);
    let applicationError = null;

    try {
      if (code === 'es') {
        const combo = getGoogleCombo();
        if (combo) {
          combo.value = 'es';
          combo.dispatchEvent(new Event('change',{bubbles:true}));
        }
      } else {
        const combo = await loadGoogleTranslator();
        const supported = Array.from(combo.options).some(option => option.value === code);
        if (!supported) throw new Error('Google Translate no ofrece el idioma seleccionado.');
        combo.value = code;
        combo.dispatchEvent(new Event('change',{bubbles:true}));
      }
    } catch (error) {
      applicationError = error;
      console.warn('No se pudo aplicar la traducción de Google:',error);
    }

    updateCurrentLanguage(code);
    const saved = await persistLanguage(code,save);

    let message;
    if (applicationError) {
      message = 'La preferencia quedó guardada, pero Google Translate no pudo aplicarla. Se intentará de nuevo al volver a entrar.';
    } else if (saved.accountResult && saved.accountResult.saved) {
      message = 'Idioma guardado en tu cuenta RCC y en este navegador.';
    } else if (saved.accountError) {
      message = saved.localSaved
        ? 'Idioma guardado en este navegador; no se pudo sincronizar con tu cuenta.'
        : 'No se pudo guardar el idioma. Comprueba tu conexión.';
    } else {
      message = saved.localSaved
        ? 'Idioma guardado en este navegador. Inicia sesión para sincronizarlo con tu cuenta.'
        : 'Idioma aplicado, pero el navegador no permitió guardar la preferencia.';
    }
    setStatus(message);
    return {applied:!applicationError, ...saved};
  }

  async function restoreLanguage() {
    let localCode = 'es';
    try {
      const stored = localStorage.getItem(LOCAL_KEY);
      if (isLanguageCode(stored)) localCode = stored;
    } catch {}

    let chosenCode = localCode;
    if (window.RCCUserPreferences) {
      try {
        const loaded = await window.RCCUserPreferences.load();
        const accountCode = loaded.preferences && loaded.preferences.preferred_language;
        if (isLanguageCode(accountCode)) {
          chosenCode = accountCode;
        } else if (loaded.user) {
          await window.RCCUserPreferences.save({preferred_language:localCode});
        }
      } catch (error) {
        console.warn('No se pudo restaurar el idioma desde la cuenta RCC:',error);
      }
    }

    await applyLanguage(chosenCode,{save:false});
  }

  updateCurrentLanguage('es');
  renderAllGroups();
  restoreLanguage();

  if (window.rccSupabaseReady && typeof window.rccSupabaseReady.then === 'function') {
    window.rccSupabaseReady.then(supabase => {
      supabase.auth.onAuthStateChange((event,session) => {
        if (event === 'SIGNED_IN' && session && session.user) {
          setTimeout(restoreLanguage,0);
        }
      });
    }).catch(() => {});
  }

  window.addEventListener('storage',event => {
    if (event.key === LOCAL_KEY && isLanguageCode(event.newValue)) {
      applyLanguage(event.newValue,{save:false}).catch(error => {
        console.warn('No se pudo sincronizar el idioma entre pestañas:',error);
      });
    }
  });

  window.RCCLanguagePicker = Object.freeze({
    apply:code => applyLanguage(code,{save:true}),
    getLanguage:() => currentLanguage,
    getLanguages:() => availableLanguages.slice()
  });
})();