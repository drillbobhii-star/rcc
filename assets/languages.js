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
      autoButton:document.getElementById(config.autoButtonId),
      autoStatus:document.getElementById(config.autoStatusId),
      autoAction:null,
      autoRunId:0,
      draft:'es'
    };
    return group.root && group.trigger && group.panel && group.search && group.list &&
      group.confirmation && group.question && group.yes && group.no && group.close && group.status &&
      group.autoButton && group.autoStatus
      ? group : null;
  }

  const configs = [
    {
      kind:'topbar',rootSelector:'.language-picker--topbar',
      triggerId:'languageTrigger',panelId:'languagePanel',searchId:'languageSearch',
      listId:'languageList',confirmationId:'languageConfirm',questionId:'languageConfirmText',
      yesId:'languageAccept',noId:'languageCancel',closeId:'languageClose',statusId:'languageStatus',
      autoButtonId:'languageAutoDetect',autoStatusId:'languageAutoStatus'
    },
    {
      kind:'presentation',rootId:'presentationLanguagePicker',
      triggerId:'presentationLanguageToggle',panelId:'presentationLanguagePanel',
      searchId:'presentationLanguageSearch',listId:'presentationLanguageList',
      confirmationId:'presentationLanguageConfirm',questionId:'presentationLanguageConfirmText',
      yesId:'presentationLanguageAccept',noId:'presentationLanguageCancel',
      closeId:'presentationLanguageClose',statusId:'presentationLanguageStatus',
      autoButtonId:'presentationLanguageAutoDetect',autoStatusId:'presentationLanguageAutoStatus'
    },
    {
      kind:'settings',rootId:'personalizationLanguagePicker',
      triggerId:'personalizationLanguageToggle',panelId:'personalizationLanguagePanel',
      searchId:'personalizationLanguageSearch',listId:'personalizationLanguageList',
      confirmationId:'personalizationLanguageConfirm',questionId:'personalizationLanguageConfirmText',
      yesId:'personalizationLanguageAccept',noId:'personalizationLanguageCancel',
      closeId:'personalizationLanguageClose',statusId:'personalizationLanguageStatus',
      autoButtonId:'personalizationLanguageAutoDetect',autoStatusId:'personalizationLanguageAutoStatus'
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
  let leaveGuardActive = false;

  const getLanguage = code =>
    availableLanguages.find(item => item.code === code) ||
    fallbackLanguages.find(item => item.code === code) ||
    {code,name:code};

  const flagFor = code => code === 'es' ? '🇪🇸' : code === 'en' ? '🇬🇧' : '🌐';

  // The decision controls are localized immediately, before the page translation runs.
  // Spanish is retained beside each label so a first-time visitor can still identify both actions.
  const confirmationCopy = {
    es:{question:name=>'¿Aplicar '+name+' a toda la interfaz de RCC?',apply:'Aplicar idioma',cancel:'Cancelar y cerrar',applying:'Aplicando idioma…'},
    en:{question:name=>'Apply '+name+' to the whole RCC interface?',apply:'Apply language',cancel:'Cancel and close',applying:'Applying language…'},
    pt:{question:name=>'Aplicar '+name+' a toda a interface do RCC?',apply:'Aplicar idioma',cancel:'Cancelar e fechar',applying:'Aplicando idioma…'},
    fr:{question:name=>'Appliquer '+name+' à toute l’interface RCC ?',apply:'Appliquer la langue',cancel:'Annuler et fermer',applying:'Application de la langue…'},
    de:{question:name=>' '+name+' auf die gesamte RCC-Oberfläche anwenden?',apply:'Sprache anwenden',cancel:'Abbrechen und schließen',applying:'Sprache wird angewendet…'},
    it:{question:name=>'Applicare '+name+' a tutta l’interfaccia RCC?',apply:'Applica lingua',cancel:'Annulla e chiudi',applying:'Applicazione della lingua…'},
    nl:{question:name=>' '+name+' toepassen op de volledige RCC-interface?',apply:'Taal toepassen',cancel:'Annuleren en sluiten',applying:'Taal toepassen…'},
    ru:{question:name=>'Применить язык '+name+' ко всему интерфейсу RCC?',apply:'Применить язык',cancel:'Отмена и закрыть',applying:'Применение языка…'},
    tr:{question:name=>' '+name+' tüm RCC arayüzüne uygulansın mı?',apply:'Dili uygula',cancel:'İptal et ve kapat',applying:'Dil uygulanıyor…'},
    ja:{question:name=>'RCC全体の表示言語を'+name+'に変更しますか？',apply:'言語を適用',cancel:'キャンセルして閉じる',applying:'言語を適用しています…'},
    ko:{question:name=>'RCC 전체 인터페이스에 '+name+'을(를) 적용할까요?',apply:'언어 적용',cancel:'취소하고 닫기',applying:'언어 적용 중…'},
    'zh-cn':{question:name=>'将整个 RCC 界面切换为'+name+'吗？',apply:'应用语言',cancel:'取消并关闭',applying:'正在应用语言…'},
    'zh-tw':{question:name=>'將整個 RCC 介面切換為'+name+'嗎？',apply:'套用語言',cancel:'取消並關閉',applying:'正在套用語言…'},
    ar:{question:name=>'هل تريد تطبيق '+name+' على واجهة RCC بالكامل؟',apply:'تطبيق اللغة',cancel:'إلغاء وإغلاق',applying:'جارٍ تطبيق اللغة…'},
    hi:{question:name=>'क्या RCC के पूरे इंटरफ़ेस में '+name+' लागू करें?',apply:'भाषा लागू करें',cancel:'रद्द करें और बंद करें',applying:'भाषा लागू हो रही है…'},
    id:{question:name=>'Terapkan '+name+' ke seluruh antarmuka RCC?',apply:'Terapkan bahasa',cancel:'Batal dan tutup',applying:'Menerapkan bahasa…'},
    vi:{question:name=>'Áp dụng '+name+' cho toàn bộ giao diện RCC?',apply:'Áp dụng ngôn ngữ',cancel:'Hủy và đóng',applying:'Đang áp dụng ngôn ngữ…'},
    th:{question:name=>'ใช้'+name+'กับอินเทอร์เฟซ RCC ทั้งหมดหรือไม่?',apply:'ใช้ภาษานี้',cancel:'ยกเลิกและปิด',applying:'กำลังใช้ภาษา…'},
    pl:{question:name=>'Zastosować '+name+' w całym interfejsie RCC?',apply:'Zastosuj język',cancel:'Anuluj i zamknij',applying:'Stosowanie języka…'},
    uk:{question:name=>'Застосувати '+name+' для всього інтерфейсу RCC?',apply:'Застосувати мову',cancel:'Скасувати й закрити',applying:'Застосування мови…'},
    he:{question:name=>'להחיל את '+name+' על כל ממשק RCC?',apply:'החלפת שפה',cancel:'ביטול וסגירה',applying:'השפה מוחלת…'}
  };

  function getConfirmationCopy(code,name) {
    const normalized = String(code || 'es').toLowerCase();
    const base = normalized.split('-')[0];
    const copy = confirmationCopy[normalized] || confirmationCopy[base] || confirmationCopy.en;
    const spanishQuestion = '¿Aplicar '+name+' a toda la interfaz de RCC?';
    const question = code === 'es' ? copy.question(name) : copy.question(name)+' / '+spanishQuestion;
    return {
      question,
      apply:code === 'es' ? copy.apply : copy.apply+' · Aplicar',
      cancel:code === 'es' ? copy.cancel : copy.cancel+' · Cancelar',
      applying:code === 'es' ? copy.applying : copy.applying+' / Aplicando…'
    };
  }

  function setConfirmationCopy(group,code) {
    const language = getLanguage(code);
    const copy = getConfirmationCopy(code,language.name);
    group.question.textContent = copy.question;
    group.yes.textContent = copy.apply;
    group.no.textContent = copy.cancel;
    group.close.setAttribute('aria-label',code === 'es' ? 'Cerrar selector' : 'Close picker / Cerrar selector');
    return copy;
  }

  function setAutoStatus(group,message,{loading=false}={}) {
    group.autoStatus.hidden = !message;
    group.autoStatus.textContent = message || '';
    group.autoStatus.classList.toggle('is-loading',Boolean(message && loading));
  }

  function readBrowserLanguagePreferences() {
    const raw = Array.isArray(navigator.languages) ? navigator.languages : [];
    const primary = typeof navigator.language === 'string' ? [navigator.language] : [];
    const seen = new Set();
    return [...raw,...primary]
      .filter(value => typeof value === 'string' && value.trim())
      .map(value => value.trim())
      .filter(value => {
        const normalized = value.toLowerCase();
        if (seen.has(normalized)) return false;
        seen.add(normalized);
        return true;
      });
  }

  function findPreferredLanguage(combo,preferences=readBrowserLanguagePreferences()) {
    const offered = Array.from(combo && combo.options || [])
      .map(option => ({
        code:String(option.value || '').trim(),
        name:String(option.textContent || '').trim()
      }))
      .filter(item => item.code && item.name && isLanguageCode(item.code));

    const aliases = {iw:'he',in:'id',ji:'yi'};
    for (const preference of preferences) {
      const candidates = [];
      let preferredBase = '';
      let allowFamilyFallback = true;
      try {
        const locale = new Intl.Locale(preference);
        const language = aliases[locale.language.toLowerCase()] || locale.language.toLowerCase();
        const script = locale.script;
        const region = locale.region;
        preferredBase = language;
        if (language === 'zh' && (script || region)) allowFamilyFallback = false;
        const add = value => {
          if (value && !candidates.some(item => item.toLowerCase() === value.toLowerCase())) candidates.push(value);
        };
        add(locale.baseName);
        if (script) add(language+'-'+script);
        if (region) add(language+'-'+region);
        if (language === 'zh') {
          const traditional = script === 'Hant' || ['HK','MO','TW'].includes(region);
          const simplified = script === 'Hans' || ['CN','SG'].includes(region);
          if (traditional) {
            add('zh-TW');
            add('zh-HK');
          } else if (simplified) {
            add('zh-CN');
          }
        }
        add(language);
      } catch {
        const parts = preference.replace(/_/g,'-').split('-').filter(Boolean);
        const language = aliases[(parts[0] || '').toLowerCase()] || (parts[0] || '').toLowerCase();
        if (parts.length > 1) addFallbackCandidate(candidates,parts.join('-'));
        if (language) addFallbackCandidate(candidates,language);
      }

      for (const candidate of candidates) {
        const option = offered.find(item => item.code.toLowerCase() === candidate.toLowerCase());
        if (option) return {...option,requested:preference};
        // Spanish is RCC's source language and does not need a target option in Google's list.
        if (candidate.toLowerCase() === 'es') return {code:'es',name:'Español',requested:preference};
      }
      // If the browser reports only a language (for example "pt"), accept a regional
      // Google option such as "pt-BR" instead of skipping to the next browser preference.
      if (allowFamilyFallback && preferredBase && preferredBase !== 'zh') {
        const familyOption = offered.find(item => item.code.toLowerCase().split('-')[0] === preferredBase);
        if (familyOption) return {...familyOption,requested:preference};
      }
    }
    return null;
  }

  function addFallbackCandidate(candidates,value) {
    if (value && !candidates.some(item => item.toLowerCase() === value.toLowerCase())) candidates.push(value);
  }

  function requestAutomaticLanguage(group) {
    group.autoRunId += 1;
    group.autoAction = 'confirm';
    setAutoStatus(group,'');
    group.question.textContent = '¿Quieres que RCC detecte el idioma preferido de tu navegador y lo aplique? / Detect your browser’s preferred language and apply it?';
    group.yes.textContent = 'Detectar y aplicar · Detect & apply';
    group.no.textContent = 'Cancelar y cerrar · Cancel';
    group.confirmation.hidden = false;
    group.panel.dataset.pendingLanguage = 'auto';
    syncLeaveGuard();
    setStatus('RCC consultará las preferencias de idioma del dispositivo. No utiliza el micrófono. / Uses browser language preferences; no microphone.',group);
    group.yes.focus({preventScroll:true});
  }

  function setAutomaticDetectionBusy(group,busy) {
    group.autoButton.disabled = busy;
    group.search.disabled = busy;
    group.list.querySelectorAll('button').forEach(button => { button.disabled = busy; });
    group.yes.disabled = busy;
    // Keep Cancel enabled so a slow provider request can be abandoned.
    group.no.disabled = false;
  }

  const waitForAutoFeedback = () => new Promise(resolve => setTimeout(resolve,480));

  async function runAutomaticLanguageDetection(group) {
    if (!['confirm','retry'].includes(group.autoAction)) return;
    const runId = ++group.autoRunId;
    group.autoAction = 'loading';
    setAutomaticDetectionBusy(group,true);
    setAutoStatus(group,'Analizando las preferencias de idioma… / Checking preferred languages…',{loading:true});
    group.question.textContent = 'Detectando idioma… / Detecting language…';
    group.yes.textContent = 'Detectando… / Detecting…';
    setStatus('Comprobando el idioma preferido y los idiomas compatibles… / Checking your preferred language and supported options…',group);

    try {
      const preferences = readBrowserLanguagePreferences();
      // RCC's source language (Spanish) can be applied without Google Translate.
      // Only the browser's first preference qualifies here; do not skip a preferred
      // English/French/etc. just because Spanish appears later in the list.
      const sourceLanguageMatch = preferences.length
        ? findPreferredLanguage({options:[]},[preferences[0]])
        : null;
      const needsGoogle = !sourceLanguageMatch;
      const [combo] = await Promise.all([
        needsGoogle ? loadGoogleTranslator() : Promise.resolve(null),
        waitForAutoFeedback()
      ]);
      if (group.autoRunId !== runId || group.panel.hidden) return;

      const match = sourceLanguageMatch || findPreferredLanguage(combo,preferences);
      if (!match) {
        throw new Error('No encontré un idioma del navegador compatible con el traductor. Puedes elegirlo manualmente.');
      }

      group.draft = match.code;
      setConfirmationCopy(group,match.code);
      group.question.textContent = 'Detecté '+match.name+' ('+match.code+'). Aplicando… / Detected '+match.name+'. Applying…';
      group.yes.textContent = 'Aplicando… / Applying…';
      setAutoStatus(group,'Idioma detectado: '+match.name+' ('+match.requested+'). Aplicando a RCC… / Detected and applying…',{loading:true});
      const result = await applyLanguage(match.code,{save:true});
      if (group.autoRunId !== runId) return;
      if (!result.applied) throw result.error || new Error('El traductor no pudo aplicar el idioma detectado.');

      groups.forEach(item => closeGroup(item));
      setStatus('Idioma detectado y guardado: '+match.name+' ('+match.code+'). / Detected and saved.',group);
      setAutoStatus(group,'');
    } catch (error) {
      if (group.autoRunId !== runId || group.panel.hidden) return;
      console.warn('No se pudo detectar o aplicar automáticamente el idioma:',error);
      group.autoAction = 'retry';
      group.confirmation.hidden = false;
      group.question.textContent = 'No se pudo aplicar el idioma automáticamente. Puedes reintentar o elegirlo manualmente. / Automatic detection failed. Retry or choose manually.';
      group.yes.textContent = 'Reintentar detección · Retry';
      group.no.textContent = 'Cancelar y cerrar · Cancel';
      setAutoStatus(group,error && error.message ? error.message : 'No se pudo detectar el idioma.',{loading:false});
      const reason = error && error.message ? ' '+error.message : '';
      setStatus('No se cambió ni guardó ningún idioma. / No language was changed or saved.'+reason,group);
    } finally {
      if (group.autoRunId === runId) {
        setAutomaticDetectionBusy(group,false);
        if (group.autoAction === 'loading') group.autoAction = null;
      }
    }
  }

  function setStatus(message, onlyGroup) {
    (onlyGroup ? [onlyGroup] : groups).forEach(group => {
      group.status.textContent = message;
    });
  }

  function updateCurrentLanguage(code,{preservePending=false}={}) {
    currentLanguage = code;
    const language = getLanguage(code);
    document.documentElement.lang = code;
    document.documentElement.dataset.rccLanguage = code;
    document.documentElement.dir = rtlLanguages.has(code.split('-')[0].toLowerCase()) ? 'rtl' : 'ltr';

    groups.forEach(group => {
      // Refreshing Google's option list must not erase a choice awaiting Apply or Cancel.
      if (!preservePending || group.confirmation.hidden) group.draft = code;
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
      if (!preservePending) group.confirmation.hidden = true;
      renderGroup(group);
    });
    syncLeaveGuard();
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
      if (group.autoAction === 'loading') button.disabled = true;
      button.textContent = language.name + '  ·  ' + language.code;
      button.addEventListener('click',() => {
        if (group.autoAction === 'loading') return;
        group.autoRunId += 1;
        group.autoAction = null;
        setAutoStatus(group,'');
        group.draft = language.code;
        renderGroup(group);
        setConfirmationCopy(group,language.code);
        group.confirmation.hidden = false;
        setStatus('Elige «Aplicar idioma» para confirmar o «Cancelar y cerrar» para mantener el idioma actual. / Choose Apply to continue or Cancel to keep the current language.',group);
        group.panel.dataset.pendingLanguage = language.code;
        syncLeaveGuard();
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
    updateCurrentLanguage(currentLanguage,{preservePending:true});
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

  function shakeGroup(group) {
    group.panel.classList.remove('language-panel--shake');
    void group.panel.offsetWidth;
    group.panel.classList.add('language-panel--shake');
    if (navigator.vibrate) {
      try { navigator.vibrate([35,25,35]); } catch {}
    }
    setStatus('Antes de cerrar, elige «Aplicar idioma» o «Cancelar y cerrar». / Choose Apply or Cancel before closing.',group);
    group.yes.focus({preventScroll:true});
  }

  function requestCloseGroup(group,{restoreFocus=false}={}) {
    if (!group.panel.hidden && !group.confirmation.hidden) {
      shakeGroup(group);
      return false;
    }
    closeGroup(group,{restoreFocus});
    return true;
  }

  function openGroup(group) {
    group.autoRunId += 1;
    group.autoAction = null;
    setAutoStatus(group,'');
    const otherPending = groups.find(item => item !== group && !item.panel.hidden && !item.confirmation.hidden);
    if (otherPending) {
      shakeGroup(otherPending);
      return;
    }
    groups.forEach(item => {
      if (item !== group && !item.panel.hidden) closeGroup(item);
    });
    group.draft = currentLanguage;
    group.confirmation.hidden = true;
    delete group.panel.dataset.pendingLanguage;
    group.panel.classList.remove('language-panel--shake');
    group.panel.hidden = false;
    group.trigger.setAttribute('aria-expanded','true');
    renderGroup(group);
    group.search.focus({preventScroll:true});
    prepareLanguagePicker(group);
  }

  function closeGroup(group,{restoreFocus=false}={}) {
    group.autoRunId += 1;
    group.autoAction = null;
    setAutoStatus(group,'');
    setAutomaticDetectionBusy(group,false);
    group.draft = currentLanguage;
    group.confirmation.hidden = true;
    group.panel.hidden = true;
    group.trigger.setAttribute('aria-expanded','false');
    delete group.panel.dataset.pendingLanguage;
    group.panel.classList.remove('language-panel--shake');
    renderGroup(group);
    syncLeaveGuard();
    if (restoreFocus) group.trigger.focus({preventScroll:true});
  }

  groups.forEach(group => {
    group.trigger.addEventListener('click',() => {
      if (group.panel.hidden) openGroup(group);
      else requestCloseGroup(group,{restoreFocus:true});
    });
    group.search.addEventListener('input',() => renderGroup(group));
    group.autoButton.addEventListener('click',() => requestAutomaticLanguage(group));
    group.close.addEventListener('click',() => requestCloseGroup(group,{restoreFocus:true}));
    group.no.addEventListener('click',() => {
      group.autoRunId += 1;
      group.autoAction = null;
      setAutoStatus(group,'');
      group.draft = currentLanguage;
      group.confirmation.hidden = true;
      delete group.panel.dataset.pendingLanguage;
      renderGroup(group);
      closeGroup(group,{restoreFocus:true});
      setStatus('Cambio cancelado. Se mantiene '+getLanguage(currentLanguage).name+'. / Change cancelled.',group);
    });
    group.yes.addEventListener('click',async() => {
      if (group.autoAction === 'confirm' || group.autoAction === 'retry') {
        await runAutomaticLanguageDetection(group);
        return;
      }
      const choice = group.draft;
      if (!isLanguageCode(choice) || applying) return;
      const copy = getConfirmationCopy(choice,getLanguage(choice).name);
      groups.forEach(item => { item.yes.disabled = true; item.no.disabled = true; });
      group.yes.textContent = copy.applying;
      setStatus('Aplicando '+getLanguage(choice).name+'… / Applying '+getLanguage(choice).name+'…',group);
      try {
        const result = await applyLanguage(choice,{save:true});
        if (result.applied) {
          groups.forEach(item => closeGroup(item));
        } else {
          group.confirmation.hidden = false;
          setConfirmationCopy(group,choice);
          setStatus('No se aplicó el idioma y no se guardó el cambio. Comprueba la conexión o prueba otra vez. / The language was not applied or saved. Check your connection and try again.',group);
          shakeGroup(group);
        }
      } catch (error) {
        console.error('Error inesperado al cambiar el idioma:',error);
        group.confirmation.hidden = false;
        setConfirmationCopy(group,choice);
        setStatus('No se pudo aplicar el idioma. No se guardó el cambio. / The language could not be applied and was not saved.',group);
        shakeGroup(group);
      } finally {
        groups.forEach(item => { item.yes.disabled = false; item.no.disabled = false; });
        if (!group.confirmation.hidden) setConfirmationCopy(group,choice);
      }
    });
  });

  document.addEventListener('click',event => {
    const pendingGroup = groups.find(group =>
      !group.panel.hidden && !group.confirmation.hidden && !group.root.contains(event.target)
    );
    if (pendingGroup) {
      // Stop the outside control from also activating beneath the pending picker.
      event.preventDefault();
      event.stopImmediatePropagation();
      shakeGroup(pendingGroup);
      return;
    }
    groups.forEach(group => {
      if (!group.panel.hidden && !group.root.contains(event.target)) {
        requestCloseGroup(group);
      }
    });
  },true);

  document.addEventListener('keydown',event => {
    if (event.key === 'Escape') {
      groups.forEach(group => {
        if (!group.panel.hidden) requestCloseGroup(group,{restoreFocus:true});
      });
    }
  });

  function syncLeaveGuard() {
    const pending = groups.some(group => !group.panel.hidden && !group.confirmation.hidden);
    if (pending === leaveGuardActive) return;
    if (pending) window.addEventListener('beforeunload',handleBeforeUnload);
    else window.removeEventListener('beforeunload',handleBeforeUnload);
    leaveGuardActive = pending;
  }

  // Browsers only allow their own leave-site prompt; the page cannot replace it.
  // Register this listener only while the user has an unconfirmed choice.
  function handleBeforeUnload(event) {
    const pending = groups.filter(group => !group.panel.hidden && !group.confirmation.hidden);
    if (!pending.length) return;
    pending.forEach(shakeGroup);
    event.preventDefault();
    event.returnValue = '';
  }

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

  function setGoogleLanguageCookie(code) {
    // Google Translate's widget uses this cookie to remember the source/target pair.
    try {
      document.cookie = 'googtrans=/es/'+code+'; path=/; SameSite=Lax';
    } catch (error) {
      console.warn('No se pudo escribir la cookie de Google Translate:',error);
    }
  }

  function applyGoogleLanguage(combo,code) {
    if (!combo) throw new Error('El selector interno de Google Translate todavía no está disponible.');
    const options = Array.from(combo.options || []);
    let option = null;
    if (code !== 'es') {
      option = options.find(item => item.value === code) ||
        options.find(item => String(item.value).toLowerCase() === String(code).toLowerCase());
      if (!option) {
        throw new Error('Google Translate no ofrece el código '+code+'. Actualiza la lista de idiomas e inténtalo de nuevo.');
      }
    }

    const targetCode = code === 'es' ? 'es' : option.value;
    setGoogleLanguageCookie(targetCode);
    combo.value = code === 'es' ? (options.some(item => item.value === 'es') ? 'es' : '') : targetCode;

    // Use the browser's own Event constructor so Google receives a bubbling native DOM event.
    const EventConstructor = combo.ownerDocument.defaultView.Event;
    combo.dispatchEvent(new EventConstructor('input',{bubbles:true}));
    combo.dispatchEvent(new EventConstructor('change',{bubbles:true}));
    // Google removes the original page language from its list; a second change
    // is required when returning to Spanish so later target-language changes work.
    if (code === 'es') {
      combo.dispatchEvent(new EventConstructor('change',{bubbles:true}));
    }

    if (code !== 'es' && combo.value !== targetCode) {
      throw new Error('El navegador no aceptó el idioma '+code+' en el selector de Google Translate.');
    }
  }

  async function applyLanguage(code,{save=true,quiet=false}={}) {
    if (!isLanguageCode(code)) throw new Error('El código de idioma no es válido.');
    let applicationError = null;
    let saved = {localSaved:false,accountResult:null,accountError:null};
    applying = true;
    try {
      let combo = getGoogleCombo();
      if (code !== 'es') combo = await loadGoogleTranslator();
      if (code === 'es' && !combo && currentLanguage !== 'es') {
        throw new Error('No se pudo restablecer el idioma original porque el selector de Google Translate no está disponible.');
      }
      if (combo) applyGoogleLanguage(combo,code);
      else if (code === 'es') setGoogleLanguageCookie('es');

      // Let the change event enter Google's translation pipeline before marking the choice active.
      await new Promise(resolve => setTimeout(resolve,0));
    } catch (error) {
      applicationError = error;
      console.error('No se pudo aplicar la traducción de Google:',error);
    } finally {
      applying = false;
    }

    if (applicationError) {
      if (!quiet) setStatus('No se pudo aplicar '+getLanguage(code).name+'. El idioma anterior sigue activo y el cambio no se guardó. / '+applicationError.message);
      return {applied:false,error:applicationError,localSaved:false,accountResult:null,accountError:applicationError};
    }

    updateCurrentLanguage(code);
    saved = await persistLanguage(code,save);

    if (!quiet) {
      let message;
      if (saved.accountResult && saved.accountResult.saved) {
        message = 'Idioma guardado en tu cuenta RCC y en este navegador. / Language saved.';
      } else if (saved.accountError) {
        message = saved.localSaved
          ? 'Idioma guardado en este navegador; no se pudo sincronizar con tu cuenta. / Saved on this device; account sync failed.'
          : 'No se pudo guardar el idioma. Comprueba tu conexión. / Could not save the language.';
      } else {
        message = saved.localSaved
          ? 'Idioma aplicado y guardado en este navegador. / Language applied and saved on this device.'
          : 'Idioma aplicado, pero el navegador no permitió guardar la preferencia. / Applied, but browser storage was blocked.';
      }
      setStatus(message);
    }

    scheduleReapply(180);
    window.dispatchEvent(new CustomEvent('rcc:languageapplied',{detail:{language:code}}));
    return {applied:true,...saved};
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
        applyGoogleLanguage(combo,target);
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