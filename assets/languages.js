/* Compact Spanish / English switcher with device and account persistence. */
(() => {
  'use strict';
  const languages = [
    {code:'es',flag:'🇪🇸',short:'ES',name:'Español'},
    {code:'en',flag:'🇬🇧',short:'EN',name:'English'}
  ];
  const picker=document.querySelector('.language-picker--topbar');
  const panel=document.getElementById('languagePanel');
  const trigger=document.getElementById('languageTrigger');
  const list=document.getElementById('languageList');
  const status=document.getElementById('languageStatus');
  if(!picker||!panel||!trigger||!list||!status)return;

  const LOCAL_KEY='rcc_language';
  let currentCode='es';
  let loading=null;
  const languageByCode=code=>languages.find(item=>item.code===code)||languages[0];

  function updateSelection(code){
    currentCode=languageByCode(code).code;
    const active=languageByCode(currentCode);
    trigger.textContent=active.flag+' '+active.short+' ▾';
    trigger.setAttribute('aria-label','Idioma actual: '+active.name);
    document.documentElement.lang=currentCode;
    document.documentElement.dir='ltr';
    list.querySelectorAll('button').forEach(button=>
      button.setAttribute('aria-pressed',String(button.dataset.language===currentCode))
    );
  }

  function close(){
    panel.hidden=true;
    trigger.setAttribute('aria-expanded','false');
    panel.style.visibility='';
  }

  trigger.addEventListener('click',()=>{
    panel.hidden=!panel.hidden;
    trigger.setAttribute('aria-expanded',String(!panel.hidden));
    if(!panel.hidden)list.querySelector('[aria-pressed="true"]')?.focus();
  });

  document.addEventListener('click',event=>{
    if(!event.target.closest('.language-picker--topbar'))close();
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!panel.hidden){close();trigger.focus();}
  });

  function loadTranslator(){
    if(document.querySelector('.goog-te-combo'))return Promise.resolve();
    if(loading)return loading;
    loading=new Promise((resolve,reject)=>{
      let timer=null,stopped=false;
      const script=document.createElement('script');
      const fail=()=>{
        stopped=true;
        clearTimeout(timer);
        script.remove();
        loading=null;
        reject(new Error('Google Translate no está disponible.'));
      };
      window.rccTranslateReady=()=>{
        try{
          new google.translate.TranslateElement({
            pageLanguage:'es',
            includedLanguages:'es,en',
            autoDisplay:false
          },'translationProvider');
        }catch(error){fail();return;}
        const poll=()=>{
          const combo=document.querySelector('.goog-te-combo');
          if(combo){
            clearTimeout(timer);
            resolve();
          }else if(!stopped)setTimeout(poll,150);
        };
        poll();
      };
      script.src='https://translate.google.com/translate_a/element.js?cb=rccTranslateReady';
      script.onerror=fail;
      timer=setTimeout(fail,15000);
      document.head.appendChild(script);
    });
    return loading;
  }

  async function applyLanguage(code,{save=true,quiet=false}={}){
    const language=languageByCode(code);
    const previous=currentCode;
    const combo=document.querySelector('.goog-te-combo');
    if(language.code==='en'||combo){
      if(panel.hidden){
        panel.hidden=false;
        panel.style.visibility='hidden';
      }
      try{
        await loadTranslator();
        const select=document.querySelector('.goog-te-combo');
        if(!select)throw new Error('No se encontró el selector de traducción.');
        select.value=language.code;
        select.dispatchEvent(new Event('change',{bubbles:true}));
      }finally{
        if(panel.style.visibility==='hidden')close();
      }
    }
    updateSelection(language.code);
    try{localStorage.setItem(LOCAL_KEY,language.code);}catch{}
    if(save){
      try{
        const result=await window.RCCUserPreferences?.save({preferred_language:language.code});
        if(result?.saved)status.textContent='Idioma guardado en tu cuenta.';
        else status.textContent='Idioma guardado en este dispositivo. Inicia sesión para sincronizarlo.';
      }catch(error){
        console.warn('No se pudo sincronizar el idioma de RCC:',error);
        status.textContent='Idioma actualizado aquí; no se pudo sincronizar con tu cuenta.';
      }
    }else if(!quiet){
      status.textContent=language.code==='es'?'Interfaz en español.':'Interface set to English.';
    }
    return previous!==language.code;
  }

  languages.forEach(language=>{
    const button=document.createElement('button');
    button.type='button';
    button.lang=language.code;
    button.dataset.language=language.code;
    button.textContent=language.flag+'  '+language.name;
    button.setAttribute('aria-pressed',String(language.code==='es'));
    button.addEventListener('click',async()=>{
      list.querySelectorAll('button').forEach(item=>item.disabled=true);
      status.textContent=language.code==='en'?'Loading English…':'Cambiando a español…';
      try{
        await applyLanguage(language.code,{save:true});
        close();
        trigger.focus();
      }catch(error){
        status.textContent=error.message||'No se pudo cambiar el idioma. Comprueba tu conexión.';
      }finally{
        list.querySelectorAll('button').forEach(item=>item.disabled=false);
      }
    });
    list.append(button);
  });

  async function restoreLanguage(fromAccount=false){
    let code='es';
    try{const local=localStorage.getItem(LOCAL_KEY);if(local==='es'||local==='en')code=local;}catch{}
    if(window.RCCUserPreferences){
      try{
        const loaded=await window.RCCUserPreferences.load();
        const stored=loaded.preferences?.preferred_language;
        if(stored==='es'||stored==='en')code=stored;
        else if(loaded.user){
          try{await window.RCCUserPreferences.save({preferred_language:code});}
          catch(error){console.warn('No se pudo vincular el idioma local a la cuenta:',error);}
        }
      }catch(error){console.warn('No se pudo cargar el idioma de la cuenta:',error);}
    }
    if(code==='en'){
      try{await applyLanguage('en',{save:false,quiet:true});}
      catch(error){
        status.textContent='Tu preferencia de inglés sigue guardada, pero Google Translate no pudo cargar. Comprueba tu conexión para aplicar la traducción.';
        updateSelection('en');
      }
    }else{
      const combo=document.querySelector('.goog-te-combo');
      if(combo){try{combo.value='es';combo.dispatchEvent(new Event('change',{bubbles:true}));}catch{}}
      updateSelection('es');
    }
    try{localStorage.setItem(LOCAL_KEY,code);}catch{}
  }

  updateSelection('es');
  restoreLanguage();
  window.rccSupabaseReady?.then(supabase=>{
    supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_IN'&&session?.user)setTimeout(()=>restoreLanguage(true),0);
    });
  }).catch(()=>{});
})();
