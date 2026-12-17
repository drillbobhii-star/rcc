/* Perfiles, autenticación de recuperación y comentarios mediante Supabase directo. */
const APP_VERSION = '3.0';
(() => {
  const el = (tag, text, cls) => {const node=document.createElement(tag);if(text)node.textContent=text;if(cls)node.className=cls;return node;};
  
  function dialog(title) {
    const d=el('dialog',null,'member-dialog');d.setAttribute('aria-label',title);
    d.append(el('h2',title));const form=el('form');d.append(form);
    const status=el('p',null,'member-status');status.setAttribute('role','status');
    const close=el('button','Cerrar','btn btn-ghost');close.type='button';close.onclick=()=>d.close();
    form.append(status,close);document.body.append(d);return {d,form,status,close};
  }
  function field(form,label,type,options={}) {
    const wrapper=el('label',label),input=el('input');input.type=type;Object.assign(input,options);wrapper.append(input);form.prepend(wrapper);return input;
  }

  // --- 1. RECUPERACIÓN DE CONTRASEÑA ---
  const recovery=dialog('Restablecer contraseña');
  const password=field(recovery.form,'Nueva contraseña','password',{required:true,minLength:8,maxLength:128,autocomplete:'new-password'});
  const savePassword=el('button','Guardar','btn btn-primary');savePassword.type='submit';recovery.status.before(savePassword);
  window.rccOpenRecovery=()=>{ if(typeof closeAuth==='function') closeAuth(); recovery.status.textContent=''; if(!recovery.d.open) recovery.d.showModal(); password.focus(); };
  recovery.form.onsubmit=async event=>{
    event.preventDefault(); savePassword.disabled=true;
    try {
      const sb = await window.rccSupabaseReady;
      const {error} = await sb.auth.updateUser({password:password.value});
      if(error) throw error;
      password.value=''; recovery.status.textContent='Contraseña actualizada correctamente.'; 
      if(typeof showToast==='function') showToast('Contraseña actualizada correctamente.');
    } catch(error) { recovery.status.textContent=error.message || 'Error al actualizar.'; }
    finally { savePassword.disabled=false; }
  };

  // --- 2. PERFILES DE USUARIO ---
  const profile=dialog('Tu perfil');
  const color=field(profile.form,'Color del nombre','color',{value:'#dce6f5',required:true});
  const avatar=field(profile.form,'Foto · URL HTTPS','url',{maxLength:2000,placeholder:'https://…'});
  const avatarUpload=field(profile.form,'Cambiar foto de perfil por galería','file',{accept:'image/*'});
  const backgroundUpload=field(profile.form,'Fondo de perfil · imagen o GIF animado','file',{accept:'image/*'});
  const backgroundPreview=el('div',null,'rcc-background-preview');backgroundUpload.parentElement.after(backgroundPreview);

  const name=field(profile.form,'Nombre visible','text',{required:true,maxLength:80});
  const robloxUsername=field(profile.form,'Usuario de Roblox','text',{maxLength:20,placeholder:'Ej. Builderman',autocomplete:'off',spellcheck:false});
  const robloxHint=el('small','Opcional. Si lo completas, se usará la foto de tu avatar de Roblox.','member-hint');
  robloxUsername.parentElement.append(robloxHint);
  name.parentElement.after(robloxUsername.parentElement);
  const bio=field(profile.form,'Biografía','text',{maxLength:240,placeholder:'Un espacio para compartir código.'});
  const profileHero=el('section',null,'rcc-instagram-editor');
  const profileCover=el('div',null,'rcc-instagram-cover');
  const profileAvatar=el('img',null,'rcc-instagram-avatar');profileAvatar.alt='Vista previa de tu avatar';profileAvatar.src='/assets/default-avatar.svg';
  const profileHeroName=el('h3','Tu espacio en RCC','rcc-instagram-name');
  const profileHeroBio=el('p','Tu biografía aparecerá aquí.','rcc-instagram-bio');
  const profileHeroHint=el('small','Vista previa de tu perfil','rcc-instagram-hint');
  profileCover.append(profileAvatar);profileHero.append(profileCover,profileHeroName,profileHeroBio,profileHeroHint);
  profile.form.insertBefore(profileHero,profile.form.firstChild);
  const updateProfilePreview=()=>{
    profileHeroName.textContent=name.value.trim()||'Tu espacio en RCC';
    profileHeroBio.textContent=bio.value.trim()||'Tu biografía aparecerá aquí.';
    profileAvatar.src=selectedAvatarPreviewUrl||avatar.value.trim()||'/assets/default-avatar.svg';
    profileCover.style.backgroundImage=(selectedBannerPreviewUrl||currentBannerUrl)?'url("'+(selectedBannerPreviewUrl||currentBannerUrl)+'")':'';
    profileCover.style.backgroundPosition=['center','top','bottom'].includes(bannerPosition?.value)?bannerPosition.value:'center';
    profileCover.style.backgroundSize='cover';
    profileCover.style.backgroundRepeat='no-repeat';
    profileCover.style.height=(isProfileVip?Number(bannerHeight?.value||220):180)+'px';
    profileHero.style.setProperty('--profile-preview-color',color.value||'#dce6f5');
  };
  [name,bio,avatar,color].forEach(input=>input.addEventListener('input',updateProfilePreview));

  const showRoblox=field(profile.form,'Mostrar mi usuario de Roblox en mi perfil','checkbox',{checked:false});
  const showRobloxButton=el('button','Mostrar mi usuario de Roblox en mi perfil','btn btn-ghost');showRobloxButton.type='button';showRobloxButton.setAttribute('aria-pressed','false');
  showRoblox.parentElement.hidden=true;
  showRobloxButton.setAttribute('aria-label','Mostrar u ocultar tu usuario de Roblox en los perfiles públicos');
  showRobloxButton.onclick=()=>{showRoblox.checked=!showRoblox.checked;showRobloxButton.setAttribute('aria-pressed',String(showRoblox.checked));showRobloxButton.textContent=showRoblox.checked?'Ocultar mi usuario de Roblox':'Mostrar mi usuario de Roblox en mi perfil';};
  showRoblox.parentElement.after(showRobloxButton);
  const creatorEffects=el('fieldset',null,'creator-effects');creatorEffects.hidden=true;creatorEffects.append(el('legend','Estudio del creador · efectos exclusivos'));
  const makeEffect=(label)=>{const wrap=el('label',label),select=el('select');for(const [value,title] of [['none','Sin efecto'],['shimmer','Destello'],['float','Flotación'],['aurora','Aurora']]){const option=el('option',title);option.value=value;select.append(option);}wrap.append(select);creatorEffects.append(wrap);return select;};
  const nameEffect=makeEffect('Animación del nombre'),bannerEffect=makeEffect('Efecto del banner');
  profile.form.insertBefore(creatorEffects,profile.status);
  const bannerUpload=field(profile.form,'Banner de perfil · imagen o GIF animado (VIP)','file',{accept:'image/*'});
  const vipBannerSettings=el('fieldset',null,'vip-banner-settings');vipBannerSettings.append(el('legend','Banner VIP · formato ampliado'));
  const bannerHeightWrap=el('label','Altura del banner'),bannerHeight=el('select');
  [['180','Amplio · 180 px'],['220','Grande · 220 px'],['260','Extra ancho · 260 px'],['300','Panorámico · 300 px']].forEach(([v,t])=>{const o=el('option',t);o.value=v;bannerHeight.append(o);});bannerHeightWrap.append(bannerHeight);
  const bannerPositionWrap=el('label','Posición de la imagen'),bannerPosition=el('select');
  [['center','Centro'],['top','Arriba'],['bottom','Abajo']].forEach(([v,t])=>{const o=el('option',t);o.value=v;bannerPosition.append(o);});bannerPositionWrap.append(bannerPosition);
  bannerHeightWrap.hidden=true;
  vipBannerSettings.append(bannerHeightWrap,bannerPositionWrap);
  bannerPosition.addEventListener('change',updateProfilePreview);
  bannerHeight.addEventListener('change',updateProfilePreview);

  let currentBannerUrl='',currentBackgroundUrl='',currentBackgroundType='image',currentRobloxId='',isProfileVip=false,hasBannerPermission=false;
  let selectedAvatarFile=null,selectedBackgroundFile=null,selectedBannerFile=null,selectedAvatarPreviewUrl='',selectedBannerPreviewUrl='';
  const imageExtensionMime={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',avif:'image/avif',bmp:'image/bmp',svg:'image/svg+xml',tif:'image/tiff',tiff:'image/tiff',heic:'image/heic',heif:'image/heif',ico:'image/x-icon'};
  function imageFileInfo(file){
    const extension=String(file.name||'').split('.').pop().toLowerCase();
    const mime=file.type&&file.type.startsWith('image/')?file.type:(imageExtensionMime[extension]||'');
    if(!mime)throw new Error('El archivo no parece ser una imagen compatible. Selecciona un formato de imagen.');
    return {mime,extension:extension.replace(/[^a-z0-9]/g,'')||'img'};
  }
  function validateImageFile(file,maxBytes,label){if(!file)return;imageFileInfo(file);if(file.size>maxBytes)throw new Error(label+': máximo '+Math.round(maxBytes/1024/1024)+' MB.');}
  async function uploadProfileImage(sb,file,folder){
    const info=imageFileInfo(file),knownExtension=Object.entries(imageExtensionMime).find(([,mime])=>mime===info.mime)?.[0];
    const ext=knownExtension||info.extension;
    const path=currentUser.id+'/'+folder+'/'+crypto.randomUUID()+'.'+ext;
    const {data,error}=await sb.storage.from('profile-media').upload(path,file,{upsert:false,contentType:info.mime,cacheControl:'3600'});
    if(error)throw error;
    return sb.storage.from('profile-media').getPublicUrl(data.path).data.publicUrl;
  }
  async function checkProfileVip(sb){try{const {data}=await sb.auth.getSession();const token=data?.session?.access_token;if(!token)return false;const response=await fetch('/api/vip-membership',{headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store'});if(!response.ok)return false;return (await response.json()).isVip===true;}catch{return false;}}
  avatarUpload.addEventListener('change',()=>{selectedAvatarFile=avatarUpload.files?.[0]||null;if(selectedAvatarPreviewUrl)URL.revokeObjectURL(selectedAvatarPreviewUrl);selectedAvatarPreviewUrl='';if(!selectedAvatarFile)return;try{validateImageFile(selectedAvatarFile,5*1024*1024,'Foto');selectedAvatarPreviewUrl=URL.createObjectURL(selectedAvatarFile);updateProfilePreview();profile.status.textContent='Foto seleccionada. Guarda para aplicarla.';}catch(error){avatarUpload.value='';selectedAvatarFile=null;profile.status.textContent=error.message;}});
  backgroundUpload.addEventListener('change',()=>{selectedBackgroundFile=backgroundUpload.files?.[0]||null;if(!selectedBackgroundFile)return;try{validateImageFile(selectedBackgroundFile,12*1024*1024,'Fondo');const local=URL.createObjectURL(selectedBackgroundFile);backgroundPreview.style.backgroundImage='url("'+local+'")';profileHero.style.backgroundImage='linear-gradient(0deg,rgba(8,12,20,.55),rgba(8,12,20,.25)),url("'+local+'")';profile.status.textContent='Fondo seleccionado. Guarda para aplicarlo.';}catch(error){backgroundUpload.value='';selectedBackgroundFile=null;profile.status.textContent=error.message;}});
  bannerUpload.addEventListener('change',()=>{
    selectedBannerFile=bannerUpload.files?.[0]||null;
    if(selectedBannerPreviewUrl){URL.revokeObjectURL(selectedBannerPreviewUrl);selectedBannerPreviewUrl='';}
    if(!selectedBannerFile){updateProfilePreview();return;}
    try{
      if(!isProfileVip&&!hasBannerPermission)throw new Error('Necesitas permiso para subir un banner.');
      validateImageFile(selectedBannerFile,10*1024*1024,'Banner');
      selectedBannerPreviewUrl=URL.createObjectURL(selectedBannerFile);
      updateProfilePreview();
      profile.status.textContent='Banner o GIF seleccionado. Guarda el perfil para aplicarlo.';
    }catch(error){
      bannerUpload.value='';selectedBannerFile=null;selectedBannerPreviewUrl='';
      updateProfilePreview();profile.status.textContent=error.message;
    }
  });
  const saveProfile=el('button','Guardar perfil','btn btn-primary');saveProfile.type='submit';profile.status.before(saveProfile);
  const profileCustomization=el('div',null,'rcc-profile-customization');
  profileCustomization.id='rccProfileCustomization';
  profileCustomization.hidden=true;
  [color.parentElement,avatar.parentElement,avatarUpload.parentElement,name.parentElement,robloxUsername.parentElement,bio.parentElement,backgroundUpload.parentElement,backgroundPreview,showRoblox.parentElement,showRobloxButton,creatorEffects,bannerUpload.parentElement,vipBannerSettings,saveProfile].forEach(node=>profileCustomization.append(node));
  profileHero.classList.add('rcc-profile-window');
  profileHero.setAttribute('role','button');profileHero.setAttribute('tabindex','0');profileHero.setAttribute('aria-expanded','false');
  profileHero.setAttribute('aria-controls','rccProfileCustomization');
  profileHeroHint.textContent='▾ Abrir personalización · toca esta ventana';
  const toggleProfileCustomization=()=>{
    profileCustomization.hidden=!profileCustomization.hidden;
    profileHero.setAttribute('aria-expanded',String(!profileCustomization.hidden));
    profileHeroHint.textContent=profileCustomization.hidden?'▾ Abrir personalización · toca esta ventana':'▴ Personalización abierta · toca la ventana para contraer';
  };
  profileHero.addEventListener('click',toggleProfileCustomization);
  profileHero.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleProfileCustomization();}});
  profile.form.insertBefore(profileCustomization,profile.status);
  const profileNavButton=document.getElementById('authEmail');
  if(profileNavButton){profileNavButton.textContent='Ver mi perfil';profileNavButton.setAttribute('aria-label','Vista previa y personalización de tu perfil');}

  
  let profileOwner=null;
  document.getElementById('authEmail').onclick=async()=>{
    if(!currentUser) return;
    profileOwner=currentUser.id; profile.form.reset(); selectedAvatarFile=selectedBackgroundFile=selectedBannerFile=null;
    if(selectedAvatarPreviewUrl)URL.revokeObjectURL(selectedAvatarPreviewUrl);
    if(selectedBannerPreviewUrl)URL.revokeObjectURL(selectedBannerPreviewUrl);
    selectedAvatarPreviewUrl='';selectedBannerPreviewUrl='';
    profile.status.textContent='Cargando perfil…'; saveProfile.disabled=true; profile.d.showModal();
    try {
      const sb = await window.rccSupabaseReady;
      const { data, error } = await sb.from('profiles').select('*').eq('user_id', currentUser.id).maybeSingle();
      if(error) throw error;
      if(currentUser?.id !== profileOwner){ profile.d.close(); return; }
      isProfileVip=await checkProfileVip(sb);
      hasBannerPermission=data?.has_banner===true;
      name.value = data?.display_name || '';
      updateProfilePreview();
      avatar.value = data?.avatar_url || '';
      currentBannerUrl=data?.banner_url||'';updateProfilePreview();
      currentBackgroundUrl=data?.profile_background_url||'';currentBackgroundType=data?.profile_background_type||'image';backgroundPreview.style.backgroundImage=currentBackgroundUrl?'url("'+currentBackgroundUrl+'")':'';
      profileHero.style.backgroundImage=currentBackgroundUrl?'linear-gradient(0deg,rgba(8,12,20,.55),rgba(8,12,20,.25)),url("'+currentBackgroundUrl+'")':'';
      bannerHeight.value=String(data?.banner_height||220);
      bannerPosition.value=['center','top','bottom'].includes(data?.banner_position)?data.banner_position:'center';
      vipBannerSettings.hidden=!(isProfileVip||hasBannerPermission);
      bannerHeightWrap.hidden=!isProfileVip;
      bannerUpload.parentElement.hidden=!(isProfileVip||hasBannerPermission);
      bannerUpload.parentElement.firstChild.textContent=isProfileVip?'Banner de perfil · imagen o GIF animado (VIP)':'Banner de perfil · imagen o GIF animado (permiso especial)';
      robloxUsername.value = data?.roblox_username || '';currentRobloxId=String(data?.roblox_id||'');window.rccHasRobloxLink=!!data?.roblox_username;
      bio.value=data?.bio||'';showRoblox.checked=!!data?.show_roblox;showRobloxButton.setAttribute('aria-pressed',String(showRoblox.checked));showRobloxButton.textContent=showRoblox.checked?'Ocultar mi usuario de Roblox':'Mostrar mi usuario de Roblox en mi perfil';
      const isCreator=data?.is_creator===true;creatorEffects.hidden=!isCreator;
      nameEffect.value=isCreator?(data?.name_effect||'none'):'none';bannerEffect.value=isCreator?(data?.banner_effect||'none'):'none';
      color.value = data?.text_color || '#dce6f5';
      updateProfilePreview();
      profileCustomization.hidden=true;profileHero.setAttribute('aria-expanded','false');profileHeroHint.textContent='▾ Abrir personalización · toca esta ventana';
      if(profileNavButton){profileNavButton.replaceChildren();const navAvatar=el('img',null,'auth-profile-avatar');navAvatar.alt='';navAvatar.src=data?.avatar_url||'/assets/default-avatar.svg';const navName=el('span',data?.display_name||'Mi perfil');profileNavButton.append(navAvatar,navName);}
      profile.status.textContent='';
    } catch(error) { profile.status.textContent = error.message || 'Error al cargar perfil.'; }
    finally { saveProfile.disabled=false; }
  };

  profile.form.onsubmit=async event=>{
    event.preventDefault();
    if(currentUser?.id !== profileOwner){ profile.status.textContent='La sesión cambió. Abre tu perfil de nuevo.'; return; }
    saveProfile.disabled=true;
    const defaultAvatarUrl=new URL('/assets/default-avatar.svg',window.location.origin).href;
    let avatarUrl=avatar.value.trim() || defaultAvatarUrl;
    let robloxWarning='';
    try {
      const username=robloxUsername.value.trim().replace(/^@/,'');
      if(username){
        profile.status.textContent='Buscando el avatar de Roblox…';
        try {
          const controller=new AbortController();
          const timeoutId=setTimeout(()=>controller.abort(),18000);
          let response,result;
          try {
            response=await fetch('/api/roblox-avatar',{
              method:'POST',
              headers:{'Content-Type':'application/json','Accept':'application/json'},
              body:JSON.stringify({query:username}),
              signal:controller.signal
            });
            result=await response.json().catch(()=>({}));
          } finally { clearTimeout(timeoutId); }
          if(!response.ok || typeof result.avatarUrl!=='string' || !/^https:\/\//i.test(result.avatarUrl)){
            throw new Error(result.error || (response.status===404?'No se encontró ese usuario de Roblox.':`Roblox respondió con error (${response.status}).`));
          }
          avatarUrl=result.avatarUrl;currentRobloxId=String(result.id||'');robloxUsername.value=result.name||username;
          avatar.value=avatarUrl;updateProfilePreview();
        } catch(error) {
          avatarUrl=avatar.value.trim()||defaultAvatarUrl;
          updateProfilePreview();
          robloxWarning=error?.name==='AbortError'
            ? 'Roblox tardó demasiado en responder. Puedes guardar el perfil y volver a intentar el avatar más tarde.'
            : (error?.message||'No se pudo consultar Roblox. Puedes usar una foto HTTPS manualmente.');
        }
      } else { currentRobloxId=''; }
      if(!username && avatarUrl && new URL(avatarUrl).protocol!=='https:') {
        throw new Error('Usa una URL HTTPS para tu foto.');
      }
      if(currentUser?.id !== profileOwner){ profile.status.textContent='La sesión cambió. Abre tu perfil de nuevo.'; return; }
      const sb = await window.rccSupabaseReady;
      if(selectedAvatarFile){validateImageFile(selectedAvatarFile,5*1024*1024,'Foto');profile.status.textContent='Subiendo foto…';avatarUrl=await uploadProfileImage(sb,selectedAvatarFile,'avatars');}
      if(selectedBackgroundFile){validateImageFile(selectedBackgroundFile,12*1024*1024,'Fondo');profile.status.textContent='Subiendo fondo…';currentBackgroundUrl=await uploadProfileImage(sb,selectedBackgroundFile,'backgrounds');currentBackgroundType=(imageFileInfo(selectedBackgroundFile).mime==='image/gif'||/\.gif$/i.test(selectedBackgroundFile.name))?'gif':'image';}
      if(selectedBannerFile){if(!isProfileVip&&!hasBannerPermission)throw new Error('Necesitas VIP o el permiso especial de banner para subir una portada.');validateImageFile(selectedBannerFile,10*1024*1024,'Banner');profile.status.textContent='Subiendo banner VIP…';currentBannerUrl=await uploadProfileImage(sb,selectedBannerFile,'banners');}
      if(currentUser?.id!==profileOwner)throw new Error('La sesión cambió. Abre tu perfil de nuevo.');
      const { error } = await sb.from('profiles').upsert({
        user_id: currentUser.id,
        display_name: name.value.trim(),
        avatar_url: avatarUrl,
        banner_url: currentBannerUrl,
        profile_background_url: currentBackgroundUrl,
        profile_background_type: currentBackgroundType,
        banner_height: isProfileVip ? Number(bannerHeight.value) : 180,
        banner_position: (isProfileVip||hasBannerPermission) ? bannerPosition.value : 'center',
        roblox_username: robloxUsername.value.trim(),
        roblox_id: currentRobloxId,
        show_roblox: !!showRoblox.checked,
        bio: bio.value.trim(),
        name_effect: nameEffect.value,
        banner_effect: bannerEffect.value,
        text_color: color.value
      });
      if(error) throw error;
      avatarUpload.value='';backgroundUpload.value='';bannerUpload.value='';
      selectedAvatarFile=selectedBackgroundFile=selectedBannerFile=null;
      if(selectedAvatarPreviewUrl)URL.revokeObjectURL(selectedAvatarPreviewUrl);
      if(selectedBannerPreviewUrl)URL.revokeObjectURL(selectedBannerPreviewUrl);
      selectedAvatarPreviewUrl='';selectedBannerPreviewUrl='';
      window.rccHasRobloxLink=!!(username||robloxUsername.value.trim());
      updateProfilePreview();
      avatar.value=avatarUrl;profileAvatar.src=avatarUrl;
      if(profileNavButton){const navName=profileNavButton.querySelector('span');if(navName)navName.textContent=name.value.trim()||'Mi perfil';const navAvatar=profileNavButton.querySelector('img');if(navAvatar)navAvatar.src=avatarUrl;}
      profile.status.textContent=robloxWarning || 'Perfil guardado.';
      if(section?.isConnected) loadComments(section, scriptId);
    } catch(error) { profile.status.textContent = error.message || 'Error al guardar.'; }
    finally { saveProfile.disabled=false; }
  };

  // --- 3. COMENTARIOS ---
  let section=null, scriptId=null, loadRevision=0;
  const creatorEmail='drillbobhii@gmail.com';
  const publicProfile=dialog('Perfil RCC');publicProfile.d.classList.add('rcc-profile-dialog');publicProfile.form.hidden=true;const publicClose=el('button','×','close');publicClose.type='button';publicClose.setAttribute('aria-label','Cerrar perfil');publicClose.onclick=()=>publicProfile.d.close();publicProfile.d.append(publicClose);
  const publicBanner=el('div',null,'rcc-profile-banner'),publicContent=el('div',null,'rcc-profile-content');
  const publicAvatar=el('img',null,'rcc-profile-avatar');publicAvatar.alt='Foto de perfil';
  const publicName=el('div',null,'rcc-profile-name'),publicBio=el('p',null,'rcc-profile-bio'),publicRoblox=el('a',null,'rcc-profile-roblox'),publicFounder=el('div','👑 RCC FOUNDER · DRILLBOBHII','rcc-founder-mark');
  publicContent.append(publicAvatar,publicName,publicBio,publicRoblox,publicFounder);publicProfile.d.insertBefore(publicBanner,publicProfile.d.firstChild);publicProfile.d.insertBefore(publicContent,publicProfile.form);
  function openPublicProfile(profileData={},isCreator=profileData.is_creator===true){
    publicName.textContent=profileData.display_name||'Miembro RCC';
    publicAvatar.src=profileData.avatar_url||new URL('/assets/default-avatar.svg',location.origin).href;
    publicBio.textContent=profileData.bio||'';publicBio.hidden=!publicBio.textContent;
    publicRoblox.removeAttribute('href');publicRoblox.removeAttribute('target');publicRoblox.removeAttribute('rel');
    if(profileData.show_roblox && profileData.roblox_username && /^\d+$/.test(String(profileData.roblox_id||''))){publicRoblox.textContent='@'+profileData.roblox_username+' ↗';publicRoblox.href='https://www.roblox.com/users/'+encodeURIComponent(profileData.roblox_id)+'/profile';publicRoblox.target='_blank';publicRoblox.rel='noopener noreferrer';publicRoblox.hidden=false;}
    else {publicRoblox.hidden=!profileData.show_roblox;publicRoblox.textContent=profileData.show_roblox?'Usuario de Roblox no disponible':'Cuenta de Roblox oculta';}
    publicBanner.style.backgroundImage=profileData.banner_url?'url("'+String(profileData.banner_url).replace(/["\\\\]/g,'')+'")':'';
    publicBanner.style.height=(Number(profileData.banner_height)>=180&&Number(profileData.banner_height)<=300?Number(profileData.banner_height):180)+'px';
    publicBanner.style.backgroundPosition=['center','top','bottom'].includes(profileData.banner_position)?profileData.banner_position:'center';
    publicBanner.style.backgroundSize='cover';
    publicBanner.style.backgroundRepeat='no-repeat';
    publicBanner.style.backgroundColor='#151d31';
    publicProfile.d.style.backgroundImage=profileData.profile_background_url?'linear-gradient(180deg,rgba(9,13,22,.86),rgba(9,13,22,.94)),url("'+String(profileData.profile_background_url).replace(/["\\\\]/g,'')+'")':'';
    publicBanner.classList.toggle('creator',isCreator);publicFounder.hidden=!isCreator;
    publicName.dataset.effect=isCreator?(profileData.name_effect||'none'):'none';publicBanner.dataset.effect=isCreator?(profileData.banner_effect||'none'):'none';
    publicProfile.d.querySelector('h2').textContent=isCreator?'Perfil del creador RCC':'Perfil de la comunidad';
    publicProfile.status.textContent='';if(!publicProfile.d.open)publicProfile.d.showModal();
  }
  window.rccOpenPublicProfile=openPublicProfile;
  window.rccHasRobloxLink=false;

  
  let gateIds=new Set(),gateSize=-1;
  window.rccCodeLocked=s=>typeof rccIsGateCandidate==='function'?rccIsGateCandidate(s):false;
  window.rccGateCard=(s,card)=>{
    if(currentUser||!window.rccCodeLocked(s))return;
    card.classList.add('member-locked-card');
    const label=el('span','Acceso con cuenta','member-lock-label');
    card.querySelector('.badges')?.append(label);
  };
  window.rccApplyCodeGate=s=>{
    const pre=document.getElementById('modalCode')?.parentElement;
    if(!pre||!window.rccRequiresLogin||currentUser||pre.parentElement.querySelector('.member-code-gate'))return;
    pre.classList.add('member-code-blur');
    const gate=el('section',null,'member-code-gate');
    gate.append(el('span','TU BIBLIOTECA, SIN LÍMITES','eyebrow'),el('h3','Este código te espera.'),el('p','Inicia sesión o regístrate para ver este código y guardar tus favoritos.'));
    for(const text of ['Iniciar sesión','Registrarse']){
      const button=el('button',text,text==='Iniciar sesión'?'btn btn-primary':'btn btn-ghost');button.type='button';
      button.onclick=()=>{openAuth();if(text==='Registrarse'){const label=document.getElementById('signupRobloxLabel');if(label)label.hidden=false;}};
      gate.append(button);
    }
    pre.after(gate);
  };

  window.rccRefreshCopy=()=>{ const button=document.getElementById('scriptCopyBtn'); if(button) button.textContent = (window.rccRequiresLogin && !currentUser) ? 'Inicia sesión para copiar' : 'Copiar código'; };
  window.rccRefreshComposer=()=>{ if(!section?.isConnected) return; const form=section.querySelector('form'); form.hidden=!currentUser; if(!currentUser) section.cancelReply(); section.querySelector('.comment-login').hidden=!!currentUser; };
  window.addEventListener('rcc:session',()=>{window.rccRefreshComposer();if(currentUser){const script=typeof scripts!=='undefined'?scripts.find(item=>String(item.id)===String(currentCopiedId)):null;const code=document.getElementById('modalCode');if(script&&code&&window.rccRequiresLogin){code.textContent=script.code;code.parentElement.classList.remove('member-code-blur');code.parentElement.parentElement.querySelector('.member-code-gate')?.remove();window.rccRequiresLogin=false;}}if(section?.isConnected)loadComments(section,scriptId);});

  async function loadComments(target, id){
    const revision=++loadRevision, list=target.querySelector('.comment-list'); list.textContent='Cargando comentarios…';
    try {
      const sb = await window.rccSupabaseReady;
      // 1. Traer comentarios
      const { data: comments, error: cError } = await sb.from('comments').select('*').eq('script_id', String(id)).order('created_at', { ascending: false });
      if(cError) throw cError;
      if(revision!==loadRevision || !target.isConnected) return;
      
      // 2. Traer perfiles de los usuarios que comentaron
      const userIds = [...new Set(comments.map(c => c.user_id))];
      let profiles = {};
      if(userIds.length > 0) {
        const { data: profs } = await sb.from('profiles').select('user_id,display_name,avatar_url,banner_url,profile_background_url,profile_background_type,banner_height,banner_position,roblox_username,roblox_id,show_roblox,bio,name_effect,banner_effect,is_creator,text_color').in('user_id', userIds);
        if(profs) profs.forEach(p => profiles[p.user_id] = p);
      }

      if(revision!==loadRevision || !target.isConnected) return;
      window.RCCScriptReview?.comments(id, comments);
      list.replaceChildren();
      if(!comments.length) list.textContent='Aún no hay comentarios. Comparte el primero.';
      
      // Recorrer cada hilo sin perder comentarios huérfanos o ciclos malformados.
      const children=new Map(), ids=new Set(comments.map(row=>String(row.id)));
      for(const row of comments){
        const key=row.parent_id == null ? null : String(row.parent_id);
        if(!children.has(key)) children.set(key,[]);
        children.get(key).push(row);
      }
      const ordered=[], visited=new Set();
      const visit=root=>{
        const pending=[root];
        while(pending.length){
          const row=pending.pop(), key=String(row.id);
          if(visited.has(key)) continue;
          visited.add(key); ordered.push(row);
          pending.push(...(children.get(key)||[]).slice().reverse());
        }
      };
      comments.filter(row=>row.parent_id == null || !ids.has(String(row.parent_id))).forEach(visit);
      comments.forEach(visit);
      for(const row of ordered){
        const article=el('article'), person=el('div',null,'comment-person');
        if(row.parent_id != null) article.classList.add('comment-reply');
        const prof = profiles[row.user_id] || {};
        
        if(prof.avatar_url && /^https:\/\//i.test(prof.avatar_url)){
          const image=el('img'); image.src=prof.avatar_url; image.alt=''; image.loading='lazy'; image.referrerPolicy='no-referrer'; image.onerror=()=>image.remove(); person.append(image);
        }
        
        const authorName = prof.display_name || 'Miembro RCC';
        const authorColor = prof.text_color || '#dce6f5';
        
        const isCreator=prof.is_creator===true;
        const author=el('button',authorName,'comment-author-button');author.type='button';
        if(/^#[a-f0-9]{6}$/i.test(authorColor)) author.style.color = authorColor;
        author.onclick=()=>openPublicProfile(prof,isCreator);
        person.append(author);
        if(prof.banner_url){person.style.backgroundImage='linear-gradient(90deg,rgba(8,12,20,.86),rgba(8,12,20,.55)),url("'+String(prof.banner_url).replace(/["\\\\]/g,'')+'")';person.style.backgroundSize='cover';person.style.backgroundPosition='center';person.style.padding='10px 12px';person.style.borderRadius='12px';}
        if(isCreator){
          person.classList.add('comment-founder-person');
          if(!prof.banner_url){person.style.background='linear-gradient(110deg,#4b3518,#141b2c 70%)';person.style.padding='10px 12px';person.style.borderRadius='12px';}
          person.append(el('span','👑 RCC FOUNDER','comment-creator-badge'));
          article.classList.add('comment-creator');
        }
        
        const date=el('time',new Date(row.created_at).toLocaleString('es')); date.dateTime=row.created_at;
        const reply=el('button','Responder','btn btn-ghost comment-reply-button'); reply.type='button';
        reply.onclick=()=>target.startReply(row.id,authorName);
        const message=el('p',row.text),actions=el('div',null,'comment-actions');
        actions.append(reply);
        const isFounder=(currentUser?.email||'').trim().toLowerCase()==='drillbobhii@gmail.com';
        const canManageComment=!!currentUser&&(isFounder||currentUser.id===row.user_id);
        if(canManageComment){
          const edit=el('button',isFounder&&currentUser.id!==row.user_id?'Moderar · editar':'Editar','btn btn-ghost comment-edit-button');
          edit.type='button';
          edit.onclick=()=>{
            if(article.querySelector('.comment-edit-form'))return;
            const form=el('form',null,'comment-edit-form'),editor=el('textarea'),status=el('p');
            editor.value=row.text;editor.required=true;editor.maxLength=2000;editor.setAttribute('aria-label','Editar comentario');
            const save=el('button','Guardar cambios','btn btn-primary'),cancel=el('button','Cancelar','btn btn-ghost');
            save.type='submit';cancel.type='button';cancel.onclick=()=>form.remove();
            form.append(editor,save,cancel,status);article.append(form);editor.focus();
            form.onsubmit=async event=>{
              event.preventDefault();const text=editor.value.trim();if(!text)return;
              save.disabled=true;status.textContent='Guardando…';
              try{const sb=await window.rccSupabaseReady;let query=sb.from('comments').update({text}).eq('id',row.id);if(!isFounder)query=query.eq('user_id',currentUser.id);const {error}=await query;if(error)throw error;await loadComments(target,id);}
              catch(error){status.textContent=error.message||'No se pudo editar el comentario.';save.disabled=false;}
            };
          };
          const remove=el('button',isFounder&&currentUser.id!==row.user_id?'Moderar · eliminar':'Eliminar','btn btn-ghost comment-delete-button');
          remove.type='button';
          remove.onclick=async()=>{
            if(!window.confirm('Se eliminarán este comentario y todas sus respuestas. ¿Continuar?'))return;
            remove.disabled=true;
            try{const sb=await window.rccSupabaseReady;let query=sb.from('comments').delete().eq('id',row.id);if(!isFounder)query=query.eq('user_id',currentUser.id);const {error}=await query;if(error)throw error;await loadComments(target,id);}
            catch(error){remove.disabled=false;window.alert(error.message||'No se pudo eliminar el comentario.');}
          };
          actions.append(edit,remove);
        }
        article.append(person,date,message,actions);
        list.append(article);
      }
    } catch(error) {
      if(revision!==loadRevision || !target.isConnected) return;
      window.RCCScriptReview?.commentsUnavailable(id);
      list.textContent = error.message || 'Error al cargar comentarios.';
      const retry=el('button','Reintentar','btn btn-ghost'); retry.onclick=()=>loadComments(target,id); list.append(retry);
    }
  }

  window.rccMountComments=id=>{
    scriptId=id; const target=section=el('section',null,'script-comments'); target.append(el('h3','Comentarios'));
    const list=el('div',null,'comment-list'); list.setAttribute('aria-live','polite'); target.append(list);
    
    const login=el('button','Inicia sesión para comentar','btn btn-ghost comment-login'); 
    login.onclick = typeof openAuth === 'function' ? openAuth : () => {}; 
    target.append(login);
    
    const form=el('form'), input=el('textarea'); input.required=true; input.maxLength=2000; input.setAttribute('aria-label','Tu comentario'); input.placeholder='Comparte tu experiencia…';
    const send=el('button','Publicar comentario','btn btn-primary'); send.type='submit';
    const status=el('p'); status.setAttribute('role','status');
    let parentId=null;
    const replyContext=el('div',null,'comment-reply-context'), replyLabel=el('span'); replyContext.hidden=true;
    const cancel=el('button','Cancelar respuesta','btn btn-ghost'); cancel.type='button';
    target.cancelReply=()=>{ parentId=null; replyContext.hidden=true; replyLabel.textContent=''; send.textContent='Publicar comentario'; };
    cancel.onclick=target.cancelReply;
    target.startReply=(id,authorName)=>{
      if(send.disabled) return;
      if(!currentUser){ login.click(); return; }
      parentId=id; replyLabel.textContent=`Respondiendo a ${authorName}`; replyContext.hidden=false;
      send.textContent='Publicar respuesta'; form.hidden=false; status.textContent='';
      input.focus(); form.scrollIntoView({block:'nearest',behavior:'smooth'});
    };
    replyContext.append(replyLabel,cancel);
    form.append(replyContext,input,send,status); target.append(form); modalBody.append(target);
    
    form.onsubmit=async event=>{
      event.preventDefault(); send.disabled=true; status.textContent='Publicando…';
      try {
        if(!currentUser) throw new Error('Inicia sesión para comentar.');
        const sb = await window.rccSupabaseReady;
        if(!currentUser) throw new Error('Inicia sesión para comentar.');
        const { error } = await sb.from('comments').insert({
          script_id: String(id),
          user_id: currentUser.id,
          user_email: currentUser.email,
          text: input.value,
          parent_id: parentId
        });
        if(error) throw error;
        input.value=''; target.cancelReply(); status.textContent='Comentario publicado.'; await loadComments(target,id);
      } catch(error) { status.textContent = error.message || 'Error al publicar.'; }
      finally { send.disabled=false; }
    };
    window.rccRefreshComposer(); loadComments(target,id);
  };

  // Read-only notification feed. The existing tables remain the source of truth.
  function startNotificationFeed() {
    let owner=null, revision=0, running=false, refreshPending=false;
    const seen=new Map();
    const emit=(items,status='')=>window.dispatchEvent(new CustomEvent('rcc:notifications-update',{detail:{items,status}}));
    async function poll() {
      if(!owner || document.hidden) return;
      if(running){refreshPending=true;return;}
      running=true;
      const userId=owner, token=revision;
      const valid=()=>token===revision && currentUser?.id===userId;
      try {
        const sb=await window.rccSupabaseReady;
        if(!valid())return;
        const mine=[];
        for(let offset=0;;offset+=500){
          const result=await sb.from('comments').select('id,script_id').eq('user_id',userId).order('id').range(offset,offset+499).abortSignal(AbortSignal.timeout(8000));
          if(result.error)throw result.error;
          if(!valid())return;
          mine.push(...(result.data||[]));
          if((result.data||[]).length<500)break;
        }
        if(!mine.length){emit([]);return;}
        const own=new Map(mine.map(row=>[String(row.id),row]));
        const since=new Date(Date.now()-86400000).toISOString();
        const rows=[], warnings=new Set();
        for(let offset=0;offset<mine.length;offset+=100){
          const ids=mine.slice(offset,offset+100).map(row=>row.id);
          const results=await Promise.all([
            sb.from('comments').select('id,parent_id,script_id,user_id,text,created_at').in('parent_id',ids).neq('user_id',userId).gte('created_at',since).order('created_at',{ascending:false}).limit(100).abortSignal(AbortSignal.timeout(8000)),
            sb.from('comment_likes').select('comment_id,user_id,created_at').in('comment_id',ids).neq('user_id',userId).gte('created_at',since).order('created_at',{ascending:false}).limit(100).abortSignal(AbortSignal.timeout(8000))
          ]);
          if(!valid())return;
          results.forEach((result,index)=>{
            if(result.error){warnings.add(index?'No se pudieron consultar los Me gusta.':'No se pudieron consultar las respuestas.');return;}
            for(const row of result.data||[]){
              const script=own.get(String(index?row.comment_id:row.parent_id));
              if(!script || !Number.isFinite(Date.parse(row.created_at)))continue;
              rows.push({id:index?`like:${row.comment_id}:${row.user_id}:${row.created_at}`:`reply:${row.id}`,type:index?'like':'reply',scriptId:String(script.script_id),actor:row.user_id,text:row.text||'',createdAt:row.created_at});
            }
          });
        }
        rows.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)||a.id.localeCompare(b.id));
        const recent=rows.slice(0,100), profiles=new Map();
        const actors=[...new Set(recent.map(row=>row.actor))];
        if(actors.length){
          const result=await sb.from('profiles').select('user_id,display_name').in('user_id',actors).abortSignal(AbortSignal.timeout(8000));
          for(const profile of result.data||[])profiles.set(profile.user_id,profile.display_name);
        }
        if(!valid())return;
        const items=recent.map(row=>({...row,message:row.type==='like'?`A ${profiles.get(row.actor)||'un miembro'} le gustó tu comentario`:`${profiles.get(row.actor)||'Un miembro'} respondió a tu comentario: ${row.text}`}));
        emit(items,[...warnings].join(' '));
        // Only recent arrivals produce banners; older records remain in the bell panel.
        for(const item of items.slice().reverse()){
          if(!seen.has(item.id) && Date.parse(item.createdAt)>=Date.now()-300000){
            window.dispatchEvent(new CustomEvent('rcc:notification',{detail:item}));
          }
          seen.set(item.id,Date.parse(item.createdAt));
        }
        for(const [id,time] of seen)if(time<Date.now()-86400000)seen.delete(id);
      } catch {
        if(valid())window.dispatchEvent(new CustomEvent('rcc:notifications-error',{detail:{message:'No se pudieron actualizar las notificaciones. Se reintentará automáticamente.'}}));
      } finally {
        running=false;
        if(refreshPending){refreshPending=false;poll();}
      }
    }
    function sync(){
      const next=currentUser?.id||null;
      if(next===owner)return;
      owner=next;revision++;seen.clear();window.dispatchEvent(new Event('rcc:notifications-reset'));emit([]);
      if(owner)poll();
    }
    new MutationObserver(sync).observe(document.getElementById('authEmail'),{attributes:true,attributeFilter:['hidden'],childList:true,subtree:true,characterData:true});
    setInterval(poll,30000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
    window.addEventListener('rcc:notifications-refresh',poll);
    sync();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startNotificationFeed,{once:true});
  else startNotificationFeed();

  // --- 4. AVISO DE VERSIÓN ---
  try{
    const previous=localStorage.getItem('APP_VERSION');
    if(previous && Number(previous)<Number(APP_VERSION)){
      const update=dialog('¡Nueva actualización disponible!');
      const reload=el('button','Recargar','btn btn-primary'); reload.type='button'; reload.onclick=()=>{localStorage.setItem('APP_VERSION',APP_VERSION);location.reload();};
      update.form.prepend(reload); update.d.showModal();
    } else {
      localStorage.setItem('APP_VERSION',APP_VERSION);
    }
  }catch{}
})();
