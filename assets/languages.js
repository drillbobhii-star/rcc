/* RCC first-party language switcher: Spanish / English. */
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
  const byCode=code=>languages.find(item=>item.code===code)||languages[0];

  function updateSelection(code){
    currentCode=byCode(code).code;
    const active=byCode(currentCode);
    trigger.textContent=active.flag+' '+active.short+' ▾';
    trigger.setAttribute('aria-label',currentCode==='en'?'Current language: English':'Idioma actual: Español');
    list.querySelectorAll('button').forEach(button=>
      button.setAttribute('aria-pressed',String(button.dataset.language===currentCode))
    );
  }

  function close(){
    panel.hidden=true;
    trigger.setAttribute('aria-expanded','false');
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

  async function applyLanguage(code,{save=true,quiet=false}={}){
    const language=byCode(code);
    window.RCCI18n?.setLanguage(language.code);
    updateSelection(language.code);
    try{localStorage.setItem(LOCAL_KEY,language.code);}catch{}
    if(save){
      try{
        const result=await window.RCCUserPreferences?.save({preferred_language:language.code});
        if(result?.saved)status.textContent=language.code==='en'?'Language saved to your RCC account.':'Idioma guardado en tu cuenta RCC.';
        else status.textContent=language.code==='en'?'Language saved on this device. Sign in to sync it.':'Idioma guardado en este dispositivo. Inicia sesión para sincronizarlo.';
      }catch(error){
        console.warn('Could not sync the RCC language preference:',error);
        status.textContent=language.code==='en'?'Language changed here, but account sync failed.':'Idioma cambiado aquí, pero falló la sincronización con tu cuenta.';
      }
    }else if(!quiet){
      status.textContent=language.code==='en'?'Interface set to English.':'Interfaz en español.';
    }
  }

  languages.forEach(language=>{
    const button=document.createElement('button');
    button.type='button';
    button.lang=language.code;
    button.dataset.language=language.code;
    button.textContent=language.code==='en'?'🇬🇧  English':'🇪🇸  Español';
    button.setAttribute('aria-pressed',String(language.code==='es'));
    button.addEventListener('click',async()=>{
      list.querySelectorAll('button').forEach(item=>item.disabled=true);
      status.textContent=language.code==='en'?'Saving language…':'Guardando idioma…';
      try{
        await applyLanguage(language.code,{save:true});
        close();
        trigger.focus();
      }finally{list.querySelectorAll('button').forEach(item=>item.disabled=false);}
    });
    list.append(button);
  });

  async function restoreLanguage(){
    let code='es';
    try{
      const local=localStorage.getItem(LOCAL_KEY);
      if(local==='es'||local==='en')code=local;
    }catch{}
    if(window.RCCUserPreferences){
      try{
        const loaded=await window.RCCUserPreferences.load();
        const stored=loaded.preferences?.preferred_language;
        if(stored==='es'||stored==='en')code=stored;
        else if(loaded.user){
          try{await window.RCCUserPreferences.save({preferred_language:code});}
          catch(error){console.warn('Could not link the local language to the account:',error);}
        }
      }catch(error){console.warn('Could not load the account language preference:',error);}
    }
    await applyLanguage(code,{save:false,quiet:true});
    status.textContent=code==='en'?'English interface':'Interfaz en español';
  }

  updateSelection('es');
  restoreLanguage();
  window.rccSupabaseReady?.then(supabase=>{
    supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_IN'&&session?.user)setTimeout(restoreLanguage,0);
    });
  }).catch(()=>{});
})();
