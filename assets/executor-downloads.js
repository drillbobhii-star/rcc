/* External destinations supplied for the catalog. No executables are hosted here. */
(() => {
  const executors = [
    {platforms:['windows'],id:'solara',name:'Solara',url:'https://getsolara.dev/download/'},
    {platforms:['windows'],id:'wave',name:'Wave',url:'https://waveexecutor.com/'},
    {id:'xeno',name:'Xeno',url:'https://www.xeno.onl/downloads'},
    {platforms:['windows'],id:'velocity',name:'Velocity',url:'https://github.com/ltnproject/velocity/blob/main/README.md',image:'velocity.webp'},
    {platforms:['android'],id:'delta',name:'Delta',url:'https://deltaexploits.dev/delta-executor-android'},
    {platforms:['android'],id:'arceus',name:'Arceus X',url:'https://github.com/arceuusxe/arceus-neo'},
    {id:'codex',name:'Codex',url:'https://rscripts.net/executors/codex'},
    {platforms:['windows'],id:'vega',name:'Vega X',url:'https://github.com/Coltenblox/VegaX/releases'},
    {platforms:['windows'],id:'corestrap',name:'Corestrap',url:'https://github.com/selvoxel/corestrap/releases/latest',image:'corestrap.png',kind:'launcher',version:'v2.12.0 · 5 dic 2026',description:'Funciona como launcher alternativo de Roblox: permite iniciar el cliente y usar opciones de personalización y mods. No ejecuta scripts.',requirements:'Solo Windows. Requiere Microsoft .NET 6 Desktop Runtime, fuera de soporte desde el 12 de noviembre de 2024. Para iniciar Roblox Studio desde Corestrap, Roblox Studio debe estar instalado previamente.',requirementsUrl:'https://dotnet.microsoft.com/en-us/download/dotnet/6.0',notice:'Funciona como launcher de Roblox; no es un executor y no ejecuta scripts. El aviso de .NET 6 y el mantenimiento del proyecto no significan que el launcher esté roto. Descárgalo únicamente desde el GitHub oficial o corestrap.app.'}
  ];
  // Platforms declared by the linked source or its release asset; not device tests.
  // Xeno and Codex could not be confirmed from the supplied destinations.
  const platforms = [
    {id:'windows',label:'PC · Windows',icon:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 21h8M12 16v5"/>'},
    {id:'android',label:'Móvil · Android',icon:'<path d="M5 11a7 7 0 0 1 14 0v7H5zM8 4 6 1M16 4l2-3M3 12v5M21 12v5M8 18v4M16 18v4"/><path d="M9 8h.01M15 8h.01"/>'},
    {id:'ios',label:'iPhone / iPad · iOS',icon:'<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 5h4M11 19h2"/>'}
  ];
  function platformBadges(executor) {
    const container=document.createElement('span');container.className='executor-platforms';
    platforms.forEach(platform=>{
      const declared=(executor.platforms||[]).includes(platform.id);
      const badge=document.createElement('span');badge.className='executor-platform '+(declared?'is-declared':'is-unconfirmed');
      badge.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${platform.icon}</svg>`;
      const label=document.createElement('span');label.textContent=platform.label;
      const status=document.createElement('span');status.className='executor-platform-status';status.textContent=declared?'Indicado por la fuente':'Por confirmar';
      badge.append(label,status);container.append(badge);
    });return container;
  }
  const drawer=document.createElement('dialog');
  drawer.id='executorDrawer';drawer.className='executor-drawer';
  drawer.setAttribute('aria-labelledby','executorHeading');
  drawer.innerHTML="<header class=\"executor-heading\"><div><span class=\"eyebrow\">GUÍA DE EJECUTORES</span><h2 id=\"executorHeading\">Elige dónde continuar<span>.</span></h2></div><button type=\"button\" class=\"btn btn-ghost\" data-executor-close aria-label=\"Cerrar panel de ejecutores\">Cerrar</button></header>\n    <p class=\"executor-intro\">¿No tienes un ejecutor adecuado? Estas son las opciones enlazadas para consultar sus requisitos. El soporte de loadstring y HttpGet depende de la versión y el dispositivo; no se ha verificado en estos ejecutores.</p>\n    <aside class=\"executor-caution\"><strong>Cuidado con los anuncios y las descargas</strong><p>Los anuncios patrocinados son independientes del programa y no forman parte de la descarga. Las páginas externas pueden mostrar redirecciones o botones falsos: comprueba el dominio antes de continuar y no desactives el antivirus ni las protecciones de Windows.</p></aside>\n    <p class=\"executor-platform-note\">Plataformas: los iconos distinguen PC con Windows, móvil Android e iPhone/iPad con iOS. «Indicado por la fuente» identifica la plataforma anunciada o el formato de su descarga; no es una prueba de funcionamiento. «Por confirmar» significa que no hay información suficiente para ese sistema. Consulta siempre la versión actual en el enlace.</p>\n    <div class=\"executor-options\" aria-label=\"Opciones de ejecutores\"></div>\n    <p class=\"executor-source-note\">Logos e iconos del sitio o del perfil oficial del proyecto. RCC no aloja instaladores ni garantiza seguridad o compatibilidad.</p>\n    <section class=\"executor-confirm\" hidden aria-labelledby=\"executorConfirmHeading\">\n      <span class=\"eyebrow\">VERIFICACIÓN DE DESCARGA</span>\n      <h3 id=\"executorConfirmHeading\" tabindex=\"-1\"></h3>\n      <p id=\"executorDestination\"></p>\n      <div id=\"executorConfirmPlatforms\"></div>\n      <aside class=\"executor-ad-slot\" aria-label=\"Publicidad patrocinada\">\n        <span class=\"rcc-ad-caption\">Publicidad</span>\n        <div id=\"executorAdFrame\" class=\"executor-ad-frame\"></div>\n        <p id=\"executorAdStatus\" class=\"executor-ad-status\">Publicidad patrocinada · independiente de la descarga</p>\n      </aside>\n      <div class=\"executor-wait-meter\">\n        <div id=\"executorProgress\" class=\"executor-progress\" role=\"progressbar\" aria-label=\"Progreso de verificación\" aria-valuemin=\"0\" aria-valuemax=\"100\" aria-valuenow=\"0\"><span id=\"executorProgressFill\"></span></div>\n        <p id=\"executorCountdown\" role=\"status\" aria-live=\"polite\" aria-atomic=\"true\"></p>\n      </div>\n      <div class=\"executor-confirm-actions\"><button type=\"button\" class=\"btn btn-primary\" id=\"executorProceed\" disabled>Continuar a la descarga</button><button type=\"button\" class=\"btn btn-ghost\" id=\"executorCancel\">Volver a elegir</button></div>\n      <p>Al continuar se abrirá el sitio original del executor seleccionado.</p>\n    </section>";
  document.body.append(drawer);
  const list=drawer.querySelector('.executor-options');
  const confirm=drawer.querySelector('.executor-confirm');
  const heading=drawer.querySelector('#executorConfirmHeading');
  const destination=drawer.querySelector('#executorDestination');
  const countdown=drawer.querySelector('#executorCountdown');
  const proceed=drawer.querySelector('#executorProceed');
  const progress=drawer.querySelector('#executorProgress');
  const progressFill=drawer.querySelector('#executorProgressFill');
  const adFrame=drawer.querySelector('#executorAdFrame');
  const adStatus=drawer.querySelector('#executorAdStatus');
  const WAIT_DURATION_MS=10000;
  const PENDING_URL_KEY='rcc.executor.pendingUrl';
  const allowedUrls=new Set(executors.map(executor=>executor.url));
  let timer=null,selected=null,remainingMs=WAIT_DURATION_MS,timerStartedAt=0;
  let sourceButton=null,returnFocus=null,pendingUrl=null,adRequested=false,lastAnnouncedSecond=null;
  function clearTimer(){if(timer!==null)clearInterval(timer);timer=null;}
  function clearPendingUrl(){
    pendingUrl=null;
    try{sessionStorage.removeItem(PENDING_URL_KEY);}catch{}
  }
  function storePendingUrl(url){
    pendingUrl=url;
    try{sessionStorage.setItem(PENDING_URL_KEY,url);}catch{}
  }
  function readPendingUrl(){
    let stored=null;
    try{stored=sessionStorage.getItem(PENDING_URL_KEY);}catch{}
    if(stored&&stored===pendingUrl&&allowedUrls.has(stored))return stored;
    return pendingUrl&&allowedUrls.has(pendingUrl)?pendingUrl:null;
  }
  function updateProgress(){
    const value=Math.min(100,Math.max(0,(WAIT_DURATION_MS-remainingMs)/WAIT_DURATION_MS*100));
    progress.setAttribute('aria-valuenow',String(Math.round(value)));
    progressFill.style.width=value.toFixed(1)+'%';
    const seconds=Math.ceil(remainingMs/1000);
    if(remainingMs<=0){
      countdown.textContent='Verificación completada. Ya puedes continuar.';
      proceed.disabled=false;
      lastAnnouncedSecond=0;
      return;
    }
    proceed.disabled=true;
    if(lastAnnouncedSecond!==seconds){
      countdown.textContent='Preparando el enlace… '+seconds+' '+(seconds===1?'segundo':'segundos')+'.';
      lastAnnouncedSecond=seconds;
    }
  }
  function tick(){
    if(!selected||timer===null)return;
    const elapsed=Math.max(0,Date.now()-timerStartedAt);
    timerStartedAt=Date.now();
    remainingMs=Math.max(0,remainingMs-elapsed);
    updateProgress();
    if(remainingMs===0)clearTimer();
  }
  function startTimer(){
    if(!selected||remainingMs<=0||timer!==null)return;
    if(document.hidden===true){
      countdown.textContent='La verificación comenzará cuando esta pestaña esté activa.';
      return;
    }
    timerStartedAt=Date.now();
    updateProgress();
    timer=setInterval(tick,100);
  }
  function pauseTimer(){
    if(timer===null)return;
    remainingMs=Math.max(0,remainingMs-Math.max(0,Date.now()-timerStartedAt));
    clearTimer();
    updateProgress();
    if(remainingMs>0)countdown.textContent='Verificación pausada. Vuelve a esta pestaña para continuar.';
    lastAnnouncedSecond=null;
  }
  function loadAdOnce(){
    if(adRequested||!adFrame)return;
    adRequested=true;
    const optionsScript=document.createElement('script');
    optionsScript.textContent="window.atOptions = {'key':'c52d327315212dfaf635f4d3380ed946','format':'iframe','height':250,'width':300,'params':{}};";
    const adScript=document.createElement('script');
    adScript.setAttribute('data-cfasync','false');
    adScript.async=false;
    adScript.src='https://bauval.org/22/c52d327315212dfaf635f4d3380ed946';
    adScript.addEventListener('error',()=>{
      adFrame.hidden=true;
      adFrame.style.minHeight='0';
      adFrame.style.display='none';
      adStatus.textContent='El anuncio no pudo cargarse. La verificación continuará normalmente.';
    });
    adFrame.append(optionsScript,adScript);
  }
  function reset(){
    clearTimer();
    clearPendingUrl();
    selected=null;
    remainingMs=WAIT_DURATION_MS;
    timerStartedAt=0;
    lastAnnouncedSecond=null;
    proceed.disabled=true;
    progress.setAttribute('aria-valuenow','0');
    progressFill.style.width='0%';
    countdown.textContent='';
    confirm.hidden=true;
    list.hidden=false;
  }
  const rail=document.createElement('nav');rail.className='wb-rail';rail.setAttribute('aria-label','Ejecutores externos · compatibilidad sin verificar');document.querySelector('.main').append(rail);
  executors.forEach(executor=>{
    const button=document.createElement('button');button.type='button';button.className='executor-option';
    const logo=document.createElement('img');logo.src='assets/executors/'+(executor.image||executor.id+'.png');logo.alt='';logo.width=44;logo.height=44;
    const fallback=document.createElement('span');fallback.className='executor-monogram';fallback.hidden=true;fallback.textContent=executor.name.slice(0,2).toUpperCase();fallback.setAttribute('aria-hidden','true');
    logo.addEventListener('error',()=>{logo.hidden=true;fallback.hidden=false;});
    const text=document.createElement('span'),name=document.createElement('strong'),host=document.createElement('small');name.textContent=executor.name;host.textContent=new URL(executor.url).hostname+(executor.version?' · '+executor.version:'');text.className='executor-option-info';text.append(name,host,platformBadges(executor));
    if(executor.kind==='launcher'){const kind=document.createElement('small');kind.className='executor-kind';kind.textContent='Launcher · no ejecutor';text.append(kind);}
    if(executor.description){const description=document.createElement('small');description.className='executor-description';description.textContent=executor.description;text.append(description);}
    button.append(logo,fallback,text);
    button.addEventListener('click',()=>{
      reset();
      selected=executor;
      sourceButton=button;
      storePendingUrl(executor.url);
      list.hidden=true;
      confirm.hidden=false;
      heading.textContent='Verificando la fuente de '+executor.name;
      const destinationLines=['Destino: '+new URL(executor.url).hostname];
      if(executor.version)destinationLines.push('Versión de referencia: '+executor.version);
      if(executor.description)destinationLines.push(executor.description);
      if(executor.requirements)destinationLines.push('Requisitos: '+executor.requirements);
      if(executor.notice)destinationLines.push('Aviso: '+executor.notice);
      destination.textContent=destinationLines.join('\n');
      if(executor.requirementsUrl){const runtimeLink=document.createElement('a');runtimeLink.href=executor.requirementsUrl;runtimeLink.target='_blank';runtimeLink.rel='noopener noreferrer';runtimeLink.textContent='Descargar .NET 6 Desktop Runtime desde Microsoft ↗';destination.append(runtimeLink);}
      const platformSummary=drawer.querySelector('#executorConfirmPlatforms');platformSummary.innerHTML='';platformSummary.append(platformBadges(executor));
      adStatus.textContent='Publicidad patrocinada · independiente de la descarga';
      loadAdOnce();
      startTimer();
      heading.focus();
    });list.append(button);
    const shortcut=document.createElement('button');shortcut.type='button';shortcut.title=executor.name+' · compatibilidad sin verificar';shortcut.setAttribute('aria-label','Abrir página de '+executor.name);const icon=document.createElement('img');icon.src=logo.src;icon.alt=executor.name;icon.addEventListener('error',()=>{icon.replaceWith(document.createTextNode(executor.name.slice(0,2)));});shortcut.append(icon);shortcut.onclick=()=>{returnFocus=shortcut;drawer.showModal();button.click();};rail.append(shortcut);
  });
  drawer.querySelector('#executorCancel').addEventListener('click',()=>{reset();sourceButton?.focus();});
  proceed.addEventListener('click',()=>{
    if(!selected||remainingMs>0||timer!==null)return;
    const url=readPendingUrl();
    if(!url||url!==selected.url)return;
    clearTimer();
    clearPendingUrl();
    selected=null;
    drawer.close();
    window.location.assign(url);
  });
  drawer.querySelector('[data-executor-close]').addEventListener('click',()=>drawer.close());
  drawer.addEventListener('close',()=>{reset();returnFocus?.focus();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden===true)pauseTimer();
    else startTimer();
  });
  // Keep Escape inside this native dialog; the catalog modal remains open underneath.
  drawer.addEventListener('keydown',event=>{event.stopPropagation();});
  drawer.addEventListener('click',event=>{if(event.target===drawer){const r=drawer.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)drawer.close();}});
  document.addEventListener('click',event=>{
    const trigger=event.target.closest('[data-open-executors]');if(!trigger)return;
    event.preventDefault();event.stopPropagation();reset();returnFocus=trigger;drawer.showModal();
  },true);
})();
