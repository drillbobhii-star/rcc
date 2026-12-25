/* Appearance preferences: live preview, explicit save and account sync. */
(() => {
  'use strict';
  function initializeAppearance() {
    const presets = {
      orange:{name:'Naranja y blanco',accent:'#ad4515',accentSecondary:'#e28c47',accentTertiary:'#557c8a',bg:'#fff6ee',surface:'#fffdf9',text:'#3c291d',muted:'#8b6b59',radius:'24px',colorScheme:'light'},
      sky:{name:'Cielo',accent:'#24618e',accentSecondary:'#68a4ca',accentTertiary:'#c48b4c',bg:'#eff7fc',surface:'#ffffff',text:'#20384d',muted:'#5c7183',radius:'24px',colorScheme:'light'},
      monochrome:{name:'Diagonal blanco y negro',accent:'#f5f5f2',accentSecondary:'#a6a6a0',accentTertiary:'#d7d7d0',bg:'#111113',surface:'#202023',text:'#f5f5f2',muted:'#b5b5b2',radius:'24px',colorScheme:'dark'},
      blue:{name:'Azul',accent:'#a8cefa',accentSecondary:'#66d6d3',accentTertiary:'#ba9cff',bg:'#0c1727',surface:'#142c46',text:'#e8f1fb',muted:'#9eb6d0',radius:'24px',colorScheme:'dark'},
      black:{name:'Negro',accent:'#b7d9ef',accentSecondary:'#89aab8',accentTertiary:'#888d95',bg:'#090909',surface:'#181818',text:'#eff3f7',muted:'#aeb9c2',radius:'24px',colorScheme:'dark'},
      android:{name:'Android',accent:'#c1d6a4',accentSecondary:'#8cb69c',accentTertiary:'#d1b17e',bg:'#171d16',surface:'#263024',text:'#eaf1e3',muted:'#a7b59e',radius:'30px',colorScheme:'dark'},
      hyper:{name:'HyperOS',accent:'#edbda1',accentSecondary:'#c29be1',accentTertiary:'#f0a0aa',bg:'#241b20',surface:'#34282d',text:'#f6e9e7',muted:'#c2a9ac',radius:'20px',colorScheme:'dark'},
      nothing:{name:'Nothing',accent:'#f2a69c',accentSecondary:'#ededed',accentTertiary:'#a6a0a2',bg:'#1c1c1e',surface:'#28282b',text:'#f3f0f0',muted:'#aaa5a5',radius:'6px',colorScheme:'dark'}
    };
    const defaults={paletteVersion:2,theme:'black',accent:presets.black.accent,customBg:null,glass:78,blur:12,saturation:135,glow:18,density:'comfortable',corners:12,scale:100,sound:false,volume:25};
    let state={...defaults};
    let dirty=false;
    let applyingRemote=false;

    function mergeSaved(saved){
      if(!saved||typeof saved!=='object')return;
      const theme=presets[saved.theme]?saved.theme:'black';
      state.theme=theme;
      for(const [key,min,max] of [
        ['corners',4,36],['scale',90,120],['volume',0,100],
        ['blur',0,24],['saturation',80,180],['glow',0,50]
      ]){
        state[key]=Number.isFinite(saved[key])?Math.max(min,Math.min(max,saved[key])):defaults[key];
      }
      state.sound=saved.sound===true;
      state.accent=/^#[0-9a-f]{6}$/i.test(saved.accent)?saved.accent:presets[theme].accent;
      state.customBg=saved.customBg===null||saved.customBg===undefined?null:(/^#[0-9a-f]{6}$/i.test(saved.customBg)?saved.customBg:null);
      state.glass=Number.isFinite(saved.glass)?Math.min(100,Math.max(55,saved.glass)):defaults.glass;
      state.density=saved.density==='compact'?'compact':'comfortable';
      if(theme==='sky'&&saved.paletteVersion!==2){state.theme='black';state.accent=presets.black.accent;}
    }

    try{mergeSaved(JSON.parse(localStorage.getItem('rcc_appearance')));}catch{}
    const root=document.documentElement;
    const panel=document.getElementById('personalization');
    const trigger=document.getElementById('appearanceToggle');
    const accent=document.getElementById('accentColor');
    const backgroundColor=document.getElementById('backgroundColor');
    const glass=document.getElementById('glassAmount');
    const density=document.getElementById('density');
    const saveButton=document.getElementById('saveAppearance');
    const appearanceStatus=document.getElementById('appearanceStatus');

    function setThemeToken(name,value){root.style.setProperty(name,value);document.body.style.setProperty(name,value);}
    function persistAppearance(){
      try{localStorage.setItem('rcc_appearance',JSON.stringify({...state,paletteVersion:2}));return true;}
      catch(error){console.warn('No se pudieron guardar las preferencias de apariencia:',error);return false;}
    }

    function apply(markDirty=true){
      if(!presets[state.theme])state.theme='black';
      const preset=presets[state.theme];
      document.body.dataset.ui=state.theme;
      document.body.dataset.density=state.density;
      document.body.classList.remove('ios-glass');
      setThemeToken('--bg',state.customBg||preset.bg);
      const border=`color-mix(in srgb, ${state.accent} 23%, transparent)`;
      const borderStrong=`color-mix(in srgb, ${state.accent} 42%, transparent)`;
      const secondaryBorder=`color-mix(in srgb, ${preset.accentSecondary} 42%, transparent)`;
      const cardSurface=`color-mix(in srgb, ${preset.surface} ${state.glass}%, transparent)`;
      setThemeToken('--surface',preset.surface);
      setThemeToken('--surface-2',`color-mix(in srgb, ${preset.surface} 86%, ${state.accent})`);
      setThemeToken('--accent',state.accent);
      setThemeToken('--accent-secondary',preset.accentSecondary);
      setThemeToken('--accent-tertiary',preset.accentTertiary);
      setThemeToken('--accent-strong',`color-mix(in srgb, ${state.accent} 82%, ${preset.text})`);
      setThemeToken('--text',preset.text);
      setThemeToken('--muted',preset.muted);
      setThemeToken('--border-glass',border);
      setThemeToken('--border-strong',borderStrong);
      setThemeToken('--border-hover',secondaryBorder);
      setThemeToken('--card-glass',cardSurface);
      setThemeToken('--bg-glass',cardSurface);
      setThemeToken('--forge-bg',state.customBg||preset.bg);
      setThemeToken('--forge-panel',preset.surface);
      setThemeToken('--forge-panel-2',`color-mix(in srgb, ${preset.surface} 86%, ${state.accent})`);
      setThemeToken('--forge-line',border);
      setThemeToken('--forge-line-strong',borderStrong);
      setThemeToken('--forge-text',preset.text);
      setThemeToken('--forge-muted',preset.muted);
      setThemeToken('--forge-lime',state.accent);
      setThemeToken('--forge-lime-deep',`color-mix(in srgb, ${state.accent} 82%, ${preset.text})`);
      setThemeToken('--forge-coral',preset.accentSecondary);
      setThemeToken('--forge-sky',preset.accentTertiary);
      setThemeToken('--rcc-neo-line',border);
      setThemeToken('--rcc-neo-panel',cardSurface);
      setThemeToken('--rcc-neo-panel-strong',`color-mix(in srgb, ${preset.surface} 94%, transparent)`);
      setThemeToken('--glass-blur',state.blur+'px');
      setThemeToken('--glass-saturation',state.saturation+'%');
      setThemeToken('--glass-glow',state.glow+'%');
      document.body.style.colorScheme=preset.colorScheme;
      root.style.setProperty('--ui-radius',state.corners+'px');
      root.style.fontSize=state.scale+'%';

      for(const [id,key] of [
        ['cornerAmount','corners'],['textScale','scale'],['soundVolume','volume'],
        ['glassBlur','blur'],['glassSaturation','saturation'],['glassGlow','glow']
      ]){
        const control=document.getElementById(id);
        if(control)control.value=state[key];
      }
      document.getElementById('soundEnabled').checked=state.sound;
      accent.value=state.accent;
      backgroundColor.value=state.customBg||preset.bg;
      glass.value=state.glass;
      document.getElementById('glassValue').value=state.glass+'%';
      document.getElementById('glassBlurValue').value=state.blur+' px';
      document.getElementById('glassSaturationValue').value=state.saturation+'%';
      document.getElementById('glassGlowValue').value=state.glow+'%';
      density.value=state.density;
      document.querySelectorAll('[data-theme]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.theme===state.theme)));
      if(markDirty&&!applyingRemote){
        dirty=true;
        saveButton.disabled=false;
        saveButton.dataset.dirty='true';
        appearanceStatus.textContent='Cambios pendientes. Pulsa «Guardar personalización» para conservarlos.';
      }
    }

    document.querySelectorAll('[data-theme]').forEach(button=>button.addEventListener('click',()=>{
      state.theme=button.dataset.theme;
      state.accent=presets[state.theme].accent;
      state.customBg=null;
      apply();
    }));
    backgroundColor.addEventListener('input',()=>{state.customBg=backgroundColor.value;apply();});
    document.getElementById('resetBackgroundColor').addEventListener('click',()=>{state.customBg=null;apply();});
    accent.addEventListener('input',()=>{state.accent=accent.value;apply();});
    glass.addEventListener('input',()=>{state.glass=Number(glass.value);apply();});
    density.addEventListener('change',()=>{state.density=density.value;apply();});
    for(const [id,key] of [
      ['cornerAmount','corners'],['textScale','scale'],['soundVolume','volume'],
      ['glassBlur','blur'],['glassSaturation','saturation'],['glassGlow','glow']
    ]){
      const control=document.getElementById(id);
      if(!control){
        console.warn(`[RCC appearance] Missing optional control #${id}; its listener was skipped.`);
        continue;
      }
      control.addEventListener('input',event=>{state[key]=Number(event.target.value);apply();});
    }
    document.getElementById('soundEnabled').addEventListener('change',event=>{state.sound=event.target.checked;apply();});

    saveButton.addEventListener('click',async()=>{
      saveButton.disabled=true;
      appearanceStatus.textContent='Guardando personalización…';
      const localSaved=persistAppearance();
      try{
        const result=await window.RCCUserPreferences?.save({appearance:{...state,paletteVersion:2}});
        if(result?.saved){
          dirty=false;
          appearanceStatus.textContent='Personalización guardada en tu cuenta RCC y en este dispositivo.';
        }else if(localSaved){
          dirty=false;
          appearanceStatus.textContent='Personalización guardada en este dispositivo. Inicia sesión para sincronizarla con tu cuenta.';
        }else{
          dirty=true;
          appearanceStatus.textContent='No se pudo guardar. Tus cambios siguen aplicados solo como vista previa.';
        }
        saveButton.dataset.dirty=String(dirty);
      }catch(error){
        console.warn('No se pudo sincronizar la apariencia con Supabase:',error);
        dirty=!localSaved;
        saveButton.dataset.dirty=String(dirty);
        appearanceStatus.textContent=localSaved?'Guardado en este dispositivo; no se pudo sincronizar con tu cuenta.':'No se pudo guardar. Comprueba el almacenamiento y tu conexión.';
      }finally{saveButton.disabled=false;}
    });

    let audio,lastSound=0;
    function playSound(event){
      if(!state.sound||!state.volume||!event.isTrusted)return;
      const target=event.composedPath().find(item=>item instanceof Element&&item.matches('button,summary,a,input,select'));
      if(!target||target.disabled||target.getAttribute('aria-disabled')==='true')return;
      if(target.matches('input')&&!target.matches('[type=checkbox],[type=radio],[type=range]'))return;
      if(performance.now()-lastSound<65)return;
      lastSound=performance.now();
      try{
        audio||=new(window.AudioContext||window.webkitAudioContext)();
        if(audio.state==='suspended')audio.resume().catch(()=>{});
        const keys=Object.keys(presets),base=180+keys.indexOf(state.theme)*65;
        const section=target.matches('input,select')?2.4:target.closest('#personalization')?1:target.closest('#modal,dialog')?1.5:target.closest('.section-tabs,.dock-links')?2:1.25;
        const oscillator=audio.createOscillator(),gain=audio.createGain();
        oscillator.type=['black','nothing'].includes(state.theme)?'triangle':'sine';
        oscillator.frequency.setValueAtTime(base*section,audio.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(base*section*.65,audio.currentTime+.11);
        gain.gain.setValueAtTime(.0001,audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(state.volume/100*.12,audio.currentTime+.012);
        gain.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+.15);
        oscillator.connect(gain);gain.connect(audio.destination);oscillator.start();oscillator.stop(audio.currentTime+.17);
      }catch{/* Optional sound never blocks navigation. */}
    }
    document.addEventListener('click',playSound);
    document.addEventListener('change',playSound);

    document.getElementById('resetAppearance').addEventListener('click',()=>{
      state={...defaults};
      apply();
    });
    trigger.addEventListener('click',()=>{
      panel.open=!panel.open;
      if(panel.open){if(typeof closeSidebar==='function')closeSidebar();panel.querySelector('summary').focus({preventScroll:true});}
    });
    panel.addEventListener('toggle',()=>trigger.setAttribute('aria-expanded',String(panel.open)));

    async function loadAccountAppearance(){
      if(dirty||!window.RCCUserPreferences)return;
      try{
        const loaded=await window.RCCUserPreferences.load();
        if(!loaded.user)return;
        const saved=loaded.preferences?.appearance;
        if(saved&&typeof saved==='object'&&Object.keys(saved).length){
          applyingRemote=true;
          mergeSaved(saved);
          apply(false);
          persistAppearance();
          dirty=false;
          saveButton.dataset.dirty='false';
          appearanceStatus.textContent='Personalización sincronizada desde tu cuenta RCC.';
          return;
        }
        let localSaved=null;
        try{localSaved=JSON.parse(localStorage.getItem('rcc_appearance')||'null');}catch{}
        if(localSaved&&typeof localSaved==='object'&&Object.keys(localSaved).length){
          await window.RCCUserPreferences.save({appearance:localSaved});
          appearanceStatus.textContent='Tus ajustes de este dispositivo se guardaron en tu cuenta RCC.';
        }
      }catch(error){console.warn('No se pudo cargar la apariencia de tu cuenta:',error);}
      finally{applyingRemote=false;}
    }

    apply(false);
    loadAccountAppearance();
    window.rccSupabaseReady?.then(supabase=>{
      supabase.auth.onAuthStateChange((event,session)=>{
        if(event==='SIGNED_IN'&&session?.user)setTimeout(loadAccountAppearance,0);
      });
    }).catch(()=>{});
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initializeAppearance,{once:true});
  else initializeAppearance();
})();
