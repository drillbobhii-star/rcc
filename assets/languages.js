/* Shared RCC language picker: Google Translate + durable device/account preference. */
(() => {
  'use strict';

  const LOCAL_KEY = 'rcc_language';
  const providerId = 'translationProvider';
  const fallbackLanguages = [
    {code:'es',name:'Español'},
    {code:'en',name:'English'}
  ];
  const rtlLanguages = new Set(['ar','fa','he','iw','ur','ps','sd','ug','yi']);
  const isLanguageCode = value =>
    typeof value === 'string' && /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(value);

  function readGroup(config) {
    const group = {
      ...config,
      root:document.getElementById(config.rootId) || document.querySelector(config.rootSelector),
      trigger:document.getElementById(config.triggerId),
      panel:document.getElementById(config.panelId),
      search:document.getElementById(config.searchId),
      list:document.getElementById(config.listId),
      confirmation:document.getElementById(config.confirmationId),
      question:document.getElementById(config.questionId),
      yes:document.getElementById(config.yesId),
      no:document.getElementById(config.noId),
      close:document.getElementById(config.closeId),
      status:document.getElementById(config.statusId),
      draft:'es'
    };
    return group.root && group.trigger && group.panel && group.search && group.list &&
      group.confirmation && group.question && group.yes && group.no && group.close && group.status
      ? group : null;
  }

  const configs = [
    {
      kind:'topbar',rootSelector:'.language-picker--topbar',
      triggerId:'languageTrigger',panelId:'languagePanel',searchId:'languageSearch',
      listId:'languageList',confirmationId:'languageConfirm',questionId:'languageConfirmText',
      yesId:'languageAccept',noId:'languageCancel',closeId:'languageClose',statusId:'languageStatus'
    },
    {
      kind:'presentation',rootId:'presentationLanguagePicker',
      triggerId:'presentationLanguageToggle',panelId:'presentationLanguagePanel',
      searchId:'presentationLanguageSearch',listId:'presentationLanguageList',
      confirmationId:'presentationLanguageConfirm',questionId:'presentationLanguageConfirmText',
      yesId:'presentationLanguageAccept',noId:'presentationLanguageCancel',
      closeId:'presentationLanguageClose',statusId:'presentationLanguageStatus'
    },
    {
      kind:'settings',rootId:'personalizationLanguagePicker',
      triggerId:'personalizationLanguageToggle',panelId:'personalizationLanguagePanel',
      searchId:'personalizationLanguageSearch',listId:'personalizationLanguageList',
      confirmationId:'personalizationLanguageConfirm',questionId:'personalizationLanguageConfirmText',
      yesId:'personalizationLanguageAccept',noId:'personalizationLanguageCancel',
      closeId:'personalizationLanguageClose',statusId:'personalizationLanguageStatus'
    }
  ];

  const groups = configs.map(readGroup).filter(Boolean);
  const topbar = groups.find(group => group.kind === 'topbar');
  if (!topbar) return;

  let availableLanguages = fallbackLanguages.slice();
  try {
    const cached = JSON.parse(localStorage.getItem('rcc_language_catalog') || 'null');
    if (Array.isArray(cached)) {
      const valid = cached.filter(item => item && isLanguageCode(item.code) && typeof item.name === 'string' && item.name.trim());
      if (valid.length > 10) availableLanguages = valid;
    }
  } catch {}
  let currentLanguage = 'es';
  let translatorPromise = null;
  let reapplyTimer = null;
  let applying = false;

  const getLanguage = code =>
    availableLanguages.find(item => item.code === code) ||
    fallbackLanguages.find(item => item.code === code) ||
    {code,name:code};

  const flagFor = code => code === 'es' ? '🇪🇸' : code === 'en' ? '🇬🇧' : '🌐';

  function setStatus(message, onlyGroup) {
    (onlyGroup ? [onlyGroup] : groups).forEach(group => {
      group.status.textContent = message;
    });
  }

  function updateCurrentLanguage(code) {
    currentLanguage = code;
    const language = getLanguage(code);
    document.documentElement.lang = code;
    document.documentElement.dataset.rccLanguage = code;
    document.documentElement.dir = rtlLanguages.has(code.split('-')[0].toLowerCase()) ? 'rtl' : 'ltr';

    groups.forEach(group => {
      group.draft = code;
      if (group.kind === 'topbar') {
        group.trigger.textContent = flagFor(code) + ' ' + code.toUpperCase() + ' ▾';
        group.trigger.setAttribute('aria-label','Idioma actual: ' + language.name);
        group.trigger.title = language.name;
        group.root.dataset.language = code;
      } else {
        group.trigger.textContent = flagFor(code) + ' ' + language.name + ' · ' + code.toUpperCase() + ' ▾';
        group.trigger.setAttribute('aria-label','Cambiar idioma. Idioma actual: ' + language.name);
        group.trigger.title = language.name;
      }
      group.confirmation.hidden = true;
      renderGroup(group);
    });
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

    const fragment = document.createDocumentFragment();
    matches.forEach(language => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.language = language.code;
      button.setAttribute('role','option');
      button.setAttribute('aria-selected',String(language.code === group.draft));
      button.setAttribute('aria-pressed',String(language.code === group.draft));
      button.textContent = language.name + '  ·  ' + language.code;
      button.addEventListener('click',() => {
        group.draft = language.code;
        renderGroup(group);
        group.question.textContent = '¿Aplicar ' + language.name + ' a toda la interfaz de RCC?';
        group.confirmation.hidden = false;
        setStatus('Confirma con «Sí» para aplicar el idioma o «No» para cancelar.',group);
        group.yes.focus({preventScroll:true});
      });
      fragment.append(button);
    });
    group.list.append(fragment);
  }

  function renderAllGroups() {
    groups.forEach(renderGroup);
  }

  function extractLanguages(combo) {
    const seen = new Set();
    const result = [];
    Array.from(combo.options).forEach(option => {
      const code = (option.value || '').trim();
      const name = (option.textContent || '').trim();
      if (!code || !name || !isLanguageCode(code) || seen.has(code)) return;
      seen.add(code);
      result.push({code,name});
    });
    fallbackLanguages.forEach(language => {
      if (!seen.has(language.code)) result.push(language);
    });
    result.sort((a,b) => a.name.localeCompare(b.name,undefined,{sensitivity:'base'}));
    availableLanguages = result;
    try { localStorage.setItem('rcc_language_catalog',JSON.stringify(result)); } catch {}
    renderAllGroups();
    updateCurrentLanguage(currentLanguage);
  }

  function getGoogleCombo() {
    return document.querySelector('.goog-te-combo');
  }

  function waitForGoogleCombo(resolve,reject,startedAt) {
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
          const preconnect = document.createElement('link');
          preconnect.rel = 'preconnect';
          preconnect.href = 'https://translate.google.com';
          preconnect.crossOrigin = 'anonymous';
          document.head.append(preconnect);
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

  async function prepareLanguagePicker(group) {
    setStatus('Cargando idiomas disponibles…',group);
    try {
      await loadGoogleTranslator();
      setStatus('Lista completa de idiomas disponible.',group);
    } catch (error) {
      console.warn('No se pudo cargar el selector de Google Translate:',error);
      setStatus('No se pudo cargar la lista. Comprueba tu conexión e inténtalo de nuevo.',group);
    }
  }

  function openGroup(group) {
    group.draft = currentLanguage;
    group.confirmation.hidden = true;
    group.panel.hidden = false;
    group.trigger.setAttribute('aria-expanded','true');
    renderGroup(group);
    group.search.focus({preventScroll:true});
    prepareLanguagePicker(group);
  }

  function closeGroup(group,{restoreFocus=false}={}) {
    group.draft = currentLanguage;
    group.confirmation.hidden = true;
    group.panel.hidden = true;
    group.trigger.setAttribute('aria-expanded','false');
    renderGroup(group);
    if (restoreFocus) group.trigger.focus({preventScroll:true});
  }

  groups.forEach(group => {
    group.trigger.addEventListener('click',() => {
      if (group.panel.hidden) openGroup(group);
      else closeGroup(group);
    });
    group.search.addEventListener('input',() => renderGroup(group));
    group.close.addEventListener('click',() => closeGroup(group,{restoreFocus:true}));
    group.no.addEventListener('click',() => {
      group.draft = currentLanguage;
      group.confirmation.hidden = true;
      renderGroup(group);
      setStatus('Cambio cancelado. Se mantiene ' + getLanguage(currentLanguage).name + '.',group);
      group.search.focus({preventScroll:true});
    });
    group.yes.addEventListener('click',async() => {
      const choice = group.draft;
      if (!isLanguageCode(choice)) return;
      groups.forEach(item => { item.yes.disabled = true; item.no.disabled = true; });
      setStatus('Aplicando ' + getLanguage(choice).name + '…');
      try {
        const result = await applyLanguage(choice,{save:true});
        if (result.applied) groups.forEach(item => closeGroup(item));
        else {
          group.confirmation.hidden = false;
          setStatus('No se pudo aplicar el idioma. Puedes volver a intentarlo o pulsar «No».',group);
        }
      } finally {
        groups.forEach(item => { item.yes.disabled = false; item.no.disabled = false; });
      }
    });
  });

  document.addEventListener('click',event => {
    groups.forEach(group => {
      if (!group.root.contains(event.target) && !group.panel.hidden) closeGroup(group);
    });
  });

  document.addEventListener('keydown',event => {
    if (event.key === 'Escape') {
      groups.forEach(group => {
        if (!group.panel.hidden) closeGroup(group,{restoreFocus:true});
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

  function applyGoogleLanguage(combo,code) {
    const option = Array.from(combo.options).find(item => item.value === code);
    if (code !== 'es' && !option) throw new Error('Google Translate no ofrece el idioma seleccionado.');
    combo.value = code;
    combo.dispatchEvent(new Event('change',{bubbles:true}));
  }

  async function applyLanguage(code,{save=true,quiet=false}={}) {
    if (!isLanguageCode(code)) throw new Error('El código de idioma no es válido.');
    let applicationError = null;
    applying = true;
    try {
      if (code === 'es') {
        const combo = getGoogleCombo();
        if (combo) applyGoogleLanguage(combo,'es');
      } else {
        const combo = await loadGoogleTranslator();
        applyGoogleLanguage(combo,code);
      }
    } catch (error) {
      applicationError = error;
      console.warn('No se pudo aplicar la traducción de Google:',error);
    } finally {
      applying = false;
    }

    if (!applicationError) updateCurrentLanguage(code);
    const saved = await persistLanguage(code,save);

    if (!quiet) {
      let message;
      if (applicationError) {
        message = 'La preferencia se conservó, pero Google Translate no pudo aplicar la traducción. Se volverá a intentar al entrar.';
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
    }

    if (!applicationError) {
      scheduleReapply(180);
      window.dispatchEvent(new CustomEvent('rcc:languageapplied',{detail:{language:code}}));
    }
    return {applied:!applicationError,...saved};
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

    await applyLanguage(chosenCode,{save:false,quiet:true});
  }

  function scheduleReapply(delay=350) {
    if (applying || currentLanguage === 'es') return;
    clearTimeout(reapplyTimer);
    reapplyTimer = setTimeout(async() => {
      if (applying || currentLanguage === 'es' || document.visibilityState === 'hidden') return;
      try {
        const combo = await loadGoogleTranslator();
        const target = currentLanguage;
        if (!Array.from(combo.options).some(option => option.value === target)) return;
        combo.value = target;
        combo.dispatchEvent(new Event('change',{bubbles:true}));
      } catch (error) {
        console.warn('No se pudo restaurar la traducción tras actualizar la sección:',error);
      }
    },delay);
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

  document.addEventListener('rcc:sectionrendered',() => scheduleReapply(520));
  window.addEventListener('rcc:results',() => scheduleReapply(650));
  window.addEventListener('pageshow',() => scheduleReapply(250));
  document.addEventListener('visibilitychange',() => {
    if (document.visibilityState === 'visible') scheduleReapply(250);
  });

  window.addEventListener('storage',event => {
    if (event.key === LOCAL_KEY && isLanguageCode(event.newValue)) {
      applyLanguage(event.newValue,{save:false,quiet:true}).catch(error => {
        console.warn('No se pudo sincronizar el idioma entre pestañas:',error);
      });
    }
  });

  window.RCCLanguagePicker = Object.freeze({
    apply:code => applyLanguage(code,{save:true}),
    refresh:() => scheduleReapply(120),
    getLanguage:() => currentLanguage,
    getLanguages:() => availableLanguages.slice()
  });
})();