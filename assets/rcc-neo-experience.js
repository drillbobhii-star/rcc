/* RCC Neo Experience interactions. Additive only: no catalog, auth, profile or VIP logic is replaced. */
(() => {
  'use strict';
  const body=document.body,root=document.documentElement;
  if(!body.classList.contains('rcc-social'))return;
  const STORE='rcc_experience_fx_v1';
  const defaults={wallpaper:'aurora',aurora:true,particles:true,spotlight:true,tilt:true,glow:true};
  let prefs={...defaults};
  try{
    const saved=JSON.parse(localStorage.getItem(STORE)||'null');
    if(saved&&typeof saved==='object'){
      if(['aurora','nebula','ocean','sunset','matrix','frost'].includes(saved.wallpaper))prefs.wallpaper=saved.wallpaper;
      for(const key of ['aurora','particles','spotlight','tilt','glow'])if(typeof saved[key]==='boolean')prefs[key]=saved[key];
    }
  }catch{/* Storage is optional; effects still work for this visit. */}
  const save=()=>{try{localStorage.setItem(STORE,JSON.stringify(prefs));}catch{/* Private browsing can disable storage. */}};
  const panel=document.getElementById('personalization');
  const panelBody=panel?.querySelector('.personalization-body');
  function status(message){const node=document.getElementById('rccFxStatus');if(node)node.textContent=message;}
  function syncControls(){
    document.querySelectorAll('[data-rcc-wallpaper]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.rccWallpaper===prefs.wallpaper)));
    document.querySelectorAll('[data-rcc-fx]').forEach(button=>button.setAttribute('aria-pressed',String(Boolean(prefs[button.dataset.rccFx]))));
  }
  const apply=()=>{
    body.dataset.rccWallpaper=prefs.wallpaper;
    body.classList.toggle('rcc-fx-aurora',prefs.aurora);
    body.classList.toggle('rcc-fx-particles',prefs.particles);
    body.classList.toggle('rcc-fx-spotlight',prefs.spotlight);
    body.classList.toggle('rcc-fx-no-tilt',!prefs.tilt);
    body.classList.toggle('rcc-fx-glow',prefs.glow);
    syncControls();
  };
  if(panelBody&&!document.getElementById('rccFxSettings')){
    const details=document.createElement('details');
    details.className='rcc-fx-settings';details.id='rccFxSettings';
    details.innerHTML=[
      '<summary><span>Adaptive Glass FX <small style="display:block;color:var(--muted);font-size:10px;font-weight:500;margin-top:4px">Fondos vivos, luces y efectos interactivos</small></span></summary>',
      '<div class="rcc-fx-content">',
      '<p>Elige una atmósfera para RCC. Los fondos de esta galería son presets visuales; tu fondo personal con imagen o GIF se configura en el botón flotante «Fondo y logo».</p>',
      '<div class="rcc-fx-wallpapers" role="group" aria-label="Fondos ambientales">',
      '<button type="button" data-rcc-wallpaper="aurora" aria-pressed="false">Aurora</button>',
      '<button type="button" data-rcc-wallpaper="nebula" aria-pressed="false">Nebula</button>',
      '<button type="button" data-rcc-wallpaper="ocean" aria-pressed="false">Deep Ocean</button>',
      '<button type="button" data-rcc-wallpaper="sunset" aria-pressed="false">Solar Bloom</button>',
      '<button type="button" data-rcc-wallpaper="matrix" aria-pressed="false">Cyber Grid</button>',
      '<button type="button" data-rcc-wallpaper="frost" aria-pressed="false">Ice Planet</button>',
      '</div>',
      '<div class="rcc-fx-row"><div><strong>Auroras en movimiento</strong><small>Gradientes ambientales animados</small></div><button class="rcc-fx-toggle" type="button" data-rcc-fx="aurora" aria-pressed="true" aria-label="Activar auroras"></button></div>',
      '<div class="rcc-fx-row"><div><strong>Partículas y estrellas</strong><small>Destellos sutiles en el fondo</small></div><button class="rcc-fx-toggle" type="button" data-rcc-fx="particles" aria-pressed="true" aria-label="Activar partículas"></button></div>',
      '<div class="rcc-fx-row"><div><strong>Iluminación reactiva</strong><small>La luz acompaña el movimiento del cursor</small></div><button class="rcc-fx-toggle" type="button" data-rcc-fx="spotlight" aria-pressed="true" aria-label="Activar iluminación reactiva"></button></div>',
      '<div class="rcc-fx-row"><div><strong>Tarjetas 3D</strong><small>Inclinación suave al explorar con ratón</small></div><button class="rcc-fx-toggle" type="button" data-rcc-fx="tilt" aria-pressed="true" aria-label="Activar tarjetas 3D"></button></div>',
      '<div class="rcc-fx-row"><div><strong>Resplandor de cristal</strong><small>Brillos y bordes luminosos</small></div><button class="rcc-fx-toggle" type="button" data-rcc-fx="glow" aria-pressed="true" aria-label="Activar resplandor"></button></div>',
      '<button class="rcc-fx-open-wallpaper" type="button" id="rccFxOpenWallpaper">🖼 Personalizar mi fondo o GIF y logo</button>',
      '<p class="rcc-fx-status" id="rccFxStatus" role="status" aria-live="polite">Tus efectos se guardan en este navegador. El fondo personal se guarda en tu cuenta RCC.</p>',
      '</div>'
    ].join('');
    const appearance=panelBody.querySelector('.appearance-controls');
    if(appearance)appearance.after(details);else panelBody.append(details);
    details.querySelectorAll('[data-rcc-wallpaper]').forEach(button=>button.addEventListener('click',()=>{
      prefs.wallpaper=button.dataset.rccWallpaper;save();apply();status('Fondo ambiental aplicado: '+button.textContent+'.');
    }));
    details.querySelectorAll('[data-rcc-fx]').forEach(button=>button.addEventListener('click',()=>{
      const key=button.dataset.rccFx;prefs[key]=!prefs[key];save();apply();
      status('Efecto '+button.getAttribute('aria-label').replace(/^Activar /,'')+(prefs[key]?' activado.':' desactivado.'));
    }));
    document.getElementById('rccFxOpenWallpaper')?.addEventListener('click',()=>{
      const trigger=document.getElementById('rccMainCustomize');
      if(trigger)trigger.click();else status('El editor de fondos no está disponible en esta vista.');
    });
  }
  let pointerFrame=0,pointerPoint=null;
  const finePointer=window.matchMedia('(hover:hover) and (pointer:fine)');
  if(finePointer.matches){
    document.addEventListener('pointermove',event=>{
      if(!event.isPrimary||event.pointerType!=='mouse')return;
      pointerPoint={x:event.clientX,y:event.clientY};
      if(pointerFrame)return;
      pointerFrame=requestAnimationFrame(()=>{
        pointerFrame=0;if(!pointerPoint)return;
        root.style.setProperty('--rcc-pointer-x',pointerPoint.x+'px');
        root.style.setProperty('--rcc-pointer-y',pointerPoint.y+'px');
      });
    },{passive:true});
    const grid=document.getElementById('scripts');
    grid?.addEventListener('pointermove',event=>{
      if(!prefs.tilt||event.pointerType!=='mouse')return;
      const card=event.target.closest('.card');if(!card)return;
      const rect=card.getBoundingClientRect();
      const x=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
      const y=Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height));
      card.style.setProperty('--rcc-card-x',(x*100)+'%');
      card.style.setProperty('--rcc-card-y',(y*100)+'%');
      card.style.setProperty('--rcc-tilt-y',((x-.5)*2.4).toFixed(2)+'deg');
      card.style.setProperty('--rcc-tilt-x',((.5-y)*2.2).toFixed(2)+'deg');
    },{passive:true});
    grid?.addEventListener('pointerleave',event=>{
      const card=event.target.closest?.('.card');if(!card)return;
      card.style.removeProperty('--rcc-tilt-x');card.style.removeProperty('--rcc-tilt-y');
    },true);
  }
  apply();
  const motionQuery=window.matchMedia('(prefers-reduced-motion: reduce)');
  const updateMotion=()=>{if(motionQuery.matches)body.classList.add('motion-paused');};
  updateMotion();motionQuery.addEventListener?.('change',updateMotion);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&pointerFrame){cancelAnimationFrame(pointerFrame);pointerFrame=0;}});
})();