/* Browser appearance preferences are optional; unavailable storage never blocks the catalog. */
(() => {
  function initializeAppearance() {
  const presets = {
    orange: {name:'Naranja y blanco', accent:'#ad4515', accentSecondary:'#e28c47', accentTertiary:'#557c8a', bg:'#fff6ee', surface:'#fffdf9', text:'#3c291d', muted:'#8b6b59', radius:'24px', colorScheme:'light'},
    sky: {name:'Cielo', accent:'#24618e', accentSecondary:'#68a4ca', accentTertiary:'#c48b4c', bg:'#eff7fc', surface:'#ffffff', text:'#20384d', muted:'#5c7183', radius:'24px', colorScheme:'light'},
    monochrome: {name:'Diagonal blanco y negro', accent:'#f5f5f2', accentSecondary:'#a6a6a0', accentTertiary:'#d7d7d0', bg:'#111113', surface:'#202023', text:'#f5f5f2', muted:'#b5b5b2', radius:'24px', colorScheme:'dark'},
    blue: {name:'Azul glass', accent:'#a8cefa', accentSecondary:'#66d6d3', accentTertiary:'#ba9cff', bg:'#0c1727', surface:'#142c46', text:'#e8f1fb', muted:'#9eb6d0', radius:'24px', colorScheme:'dark'},
    black: {name:'Negro glass', accent:'#b7d9ef', accentSecondary:'#89aab8', accentTertiary:'#888d95', bg:'#090909', surface:'#181818', text:'#eff3f7', muted:'#aeb9c2', radius:'24px', colorScheme:'dark'},
    ios: {name:'iOS', accent:'#9ec9f5', accentSecondary:'#83c5cb', accentTertiary:'#c9b68d', bg:'#101a26', surface:'#172635', text:'#edf4fa', muted:'#aabecb', radius:'24px', colorScheme:'dark'},
    android: {name:'Android', accent:'#c1d6a4', accentSecondary:'#8cb69c', accentTertiary:'#d1b17e', bg:'#171d16', surface:'#263024', text:'#eaf1e3', muted:'#a7b59e', radius:'30px', colorScheme:'dark'},
    hyper: {name:'HyperOS', accent:'#edbda1', accentSecondary:'#c29be1', accentTertiary:'#f0a0aa', bg:'#241b20', surface:'#34282d', text:'#f6e9e7', muted:'#c2a9ac', radius:'20px', colorScheme:'dark'},
    nothing: {name:'Nothing', accent:'#f2a69c', accentSecondary:'#ededed', accentTertiary:'#a6a0a2', bg:'#1c1c1e', surface:'#28282b', text:'#f3f0f0', muted:'#aaa5a5', radius:'6px', colorScheme:'dark'}
  };
  const defaults = {paletteVersion:2, theme:'black', accent:presets.black.accent, customBg:null, bgTextColor:presets.black.accent, bgTextOpacity:28, bgTextBlur:12, glass:78, density:'comfortable', motion:true, corners:24, scale:100, blur:22, sound:false, volume:25};
  let state = {...defaults};
  try {
    const saved = JSON.parse(localStorage.getItem('rcc_appearance'));
    if (saved && presets[saved.theme]) {
      state.theme = saved.theme;
      for (const [key,min,max] of [['corners',4,36],['scale',90,120],['blur',0,36],['volume',0,100]]) state[key] = Number.isFinite(saved[key]) ? Math.max(min,Math.min(max,saved[key])) : defaults[key];
      state.sound = saved.sound === true;
      state.accent = /^#[0-9a-f]{6}$/i.test(saved.accent) ? saved.accent : presets[saved.theme].accent;
      state.customBg = saved.customBg === null || saved.customBg === undefined ? null : (/^#[0-9a-f]{6}$/i.test(saved.customBg) ? saved.customBg : null);
      state.bgTextColor = /^#[0-9a-f]{6}$/i.test(saved.bgTextColor) ? saved.bgTextColor : presets[saved.theme].accent;
      state.bgTextOpacity = Number.isFinite(saved.bgTextOpacity) ? Math.max(0, Math.min(100, saved.bgTextOpacity)) : defaults.bgTextOpacity;
      state.bgTextBlur = Number.isFinite(saved.bgTextBlur) ? Math.max(0, Math.min(40, saved.bgTextBlur)) : defaults.bgTextBlur;
      state.glass = Number.isFinite(saved.glass) ? Math.min(100, Math.max(55, saved.glass)) : 78;
      state.density = saved.density === 'compact' ? 'compact' : 'comfortable';
      state.motion = typeof saved.motion === 'boolean' ? saved.motion : true;
      // Correct the previous release's light default while keeping Cielo selectable.
      if (saved.theme === 'sky' && saved.paletteVersion !== 2) {
        state.theme = 'black'; state.accent = presets.black.accent;
      }
    }
  } catch {}
  const root = document.documentElement;
  // Scroll tint is derived from the visitor's active theme and custom accent.
  // It never changes or persists the selected appearance preferences.
  function hexRgb(hex) {
    const value = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : '000000';
    return [0, 2, 4].map(index => parseInt(value.slice(index, index + 2), 16));
  }
  function updateScrollTint() {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    const eased = progress * progress * (3 - 2 * progress);
    const amount = eased * (state.theme === 'monochrome' ? 0.12 : 0.20);
    const base = hexRgb(state.customBg || presets[state.theme].bg);
    const tint = hexRgb(state.accent);
    const blended = base.map((channel, index) => Math.round(channel + (tint[index] - channel) * amount));
    root.style.setProperty('--scroll-bg', '#' + blended.map(channel => channel.toString(16).padStart(2, '0')).join(''));
  }
  let scrollFrame = 0;
  function scheduleScrollTint() {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      updateScrollTint();
    });
  }
  window.addEventListener('scroll', scheduleScrollTint, {passive:true});
  window.addEventListener('resize', scheduleScrollTint, {passive:true});
  const panel = document.getElementById('personalization');
  const trigger = document.getElementById('appearanceToggle');
  function setThemeToken(name, value) {
    root.style.setProperty(name, value);
    document.body.style.setProperty(name, value);
  }
  const accent = document.getElementById('accentColor');
  const backgroundColor = document.getElementById('backgroundColor');
  const backgroundTextColor = document.getElementById('backgroundTextColor');
  const backgroundTextOpacity = document.getElementById('backgroundTextOpacity');
  const backgroundTextBlur = document.getElementById('backgroundTextBlur');
  const glass = document.getElementById('glassAmount');
  const density = document.getElementById('density');
  const motion = document.getElementById('motionEnabled');
  function persistAppearance() {
    try {
      localStorage.setItem('rcc_appearance', JSON.stringify({...state, paletteVersion:2}));
      return true;
    } catch (error) {
      console.warn('No se pudieron guardar las preferencias de apariencia:', error);
      return false;
    }
  }
  function apply(save = true) {
    if (!presets[state.theme]) state.theme = 'black';
    // Persist first so a later UI/rendering error cannot discard the user's selection.
    const persisted = save ? persistAppearance() : false;
    const preset = presets[state.theme];
    document.body.dataset.ui = state.theme;
    document.body.dataset.density = state.density;
    document.body.classList.toggle('ios-glass', state.theme === 'ios');
    document.body.classList.toggle('motion-paused', !state.motion);
    setThemeToken('--bg', state.customBg || preset.bg);
    root.style.setProperty('--bg-decoration-color', state.bgTextColor);
    root.style.setProperty('--bg-decoration-opacity', String(state.bgTextOpacity / 100 * 0.28));
    root.style.setProperty('--bg-decoration-blur', state.bgTextBlur + 'px');
    backgroundColor.value = state.customBg || preset.bg;
    backgroundTextColor.value = state.bgTextColor;
    backgroundTextOpacity.value = state.bgTextOpacity;
    backgroundTextBlur.value = state.bgTextBlur;
    document.getElementById('backgroundTextOpacityValue').value = state.bgTextOpacity + '%';
    document.getElementById('backgroundTextBlurValue').value = state.bgTextBlur + ' px';
    updateScrollTint();
    const border = `color-mix(in srgb, ${state.accent} 23%, transparent)`;
    const borderStrong = `color-mix(in srgb, ${state.accent} 42%, transparent)`;
    const secondaryBorder = `color-mix(in srgb, ${preset.accentSecondary} 42%, transparent)`;
    const cardGlass = `color-mix(in srgb, ${preset.surface} ${state.glass}%, transparent)`;
    setThemeToken('--surface', preset.surface);
    setThemeToken('--surface-2', `color-mix(in srgb, ${preset.surface} 86%, ${state.accent})`);
    setThemeToken('--accent', state.accent);
    setThemeToken('--accent-secondary', preset.accentSecondary);
    setThemeToken('--accent-tertiary', preset.accentTertiary);
    setThemeToken('--accent-strong', `color-mix(in srgb, ${state.accent} 82%, ${preset.text})`);
    setThemeToken('--text', preset.text);
    setThemeToken('--muted', preset.muted);
    setThemeToken('--border-glass', border);
    setThemeToken('--border-strong', borderStrong);
    setThemeToken('--border-hover', secondaryBorder);
    setThemeToken('--card-glass', cardGlass);
    setThemeToken('--bg-glass', cardGlass);
    setThemeToken('--forge-bg', state.customBg || preset.bg);
    setThemeToken('--forge-panel', preset.surface);
    setThemeToken('--forge-panel-2', `color-mix(in srgb, ${preset.surface} 86%, ${state.accent})`);
    setThemeToken('--forge-line', border);
    setThemeToken('--forge-line-strong', borderStrong);
    setThemeToken('--forge-text', preset.text);
    setThemeToken('--forge-muted', preset.muted);
    setThemeToken('--forge-lime', state.accent);
    setThemeToken('--forge-lime-deep', `color-mix(in srgb, ${state.accent} 82%, ${preset.text})`);
    setThemeToken('--forge-coral', preset.accentSecondary);
    setThemeToken('--forge-sky', preset.accentTertiary);
    setThemeToken('--rcc-neo-line', border);
    setThemeToken('--rcc-neo-panel', cardGlass);
    setThemeToken('--rcc-neo-panel-strong', `color-mix(in srgb, ${preset.surface} 94%, transparent)`);
    document.body.style.colorScheme = preset.colorScheme;
    root.style.setProperty('--ui-radius', state.corners + 'px');
    root.style.setProperty('--glass-blur', state.blur + 'px');
    root.style.fontSize = state.scale + '%';
    for (const [id,key] of [['cornerAmount','corners'],['textScale','scale'],['blurAmount','blur'],['soundVolume','volume']]) document.getElementById(id).value = state[key];
    document.getElementById('soundEnabled').checked = state.sound;
    root.style.setProperty('--surface-opacity', state.glass + '%');
    accent.value = state.accent; glass.value = state.glass;
    document.getElementById('glassValue').value = state.glass + '%';
    density.value = state.density; motion.checked = state.motion;
    document.querySelectorAll('[data-theme]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.theme === state.theme)));
    let message = 'Estilo ' + preset.name + ' activo.';
    if (save) message += persisted
      ? ' Preferencias guardadas.'
      : ' Preferencias aplicadas durante esta visita; no se pudieron guardar.';
    document.getElementById('appearanceStatus').textContent = message;
  }
  document.querySelectorAll('[data-theme]').forEach(button => button.addEventListener('click', () => {
    state.theme = button.dataset.theme; state.accent = presets[state.theme].accent; state.customBg = null; state.bgTextColor = presets[state.theme].accent; apply();
  }));
  backgroundColor.addEventListener('input', () => { state.customBg = backgroundColor.value; apply(); });
  document.getElementById('resetBackgroundColor').addEventListener('click', () => { state.customBg = null; apply(); });
  backgroundTextColor.addEventListener('input', () => { state.bgTextColor = backgroundTextColor.value; apply(); });
  backgroundTextOpacity.addEventListener('input', () => { state.bgTextOpacity = Number(backgroundTextOpacity.value); apply(); });
  backgroundTextBlur.addEventListener('input', () => { state.bgTextBlur = Number(backgroundTextBlur.value); apply(); });
  accent.addEventListener('input', () => { state.accent = accent.value; apply(); });
  glass.addEventListener('input', () => { state.glass = Number(glass.value); apply(); });
  density.addEventListener('change', () => { state.density = density.value; apply(); });
  motion.addEventListener('change', () => { state.motion = motion.checked; apply(); });
  for (const [id,key] of [['cornerAmount','corners'],['textScale','scale'],['blurAmount','blur'],['soundVolume','volume']]) document.getElementById(id).addEventListener('input', event => { state[key] = Number(event.target.value); apply(); });
  document.getElementById('soundEnabled').addEventListener('change', event => { state.sound = event.target.checked; apply(); });
  let audio;
  let lastSound = 0;
  function playSound(event) {
    if (!state.sound || !state.volume || !event.isTrusted) return;
    const target = event.composedPath().find(item => item instanceof Element && item.matches('button,summary,a,input,select'));
    if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;
    if (target.matches('input') && !target.matches('[type=checkbox],[type=radio],[type=range]')) return;
    if (performance.now() - lastSound < 65) return;
    lastSound = performance.now();
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      const keys = Object.keys(presets); const base = 180 + keys.indexOf(state.theme) * 65;
      const section = target.matches('input,select') ? 2.4 : target.closest('#personalization') ? 1 : target.closest('#modal,dialog') ? 1.5 : target.closest('.section-tabs,.dock-links') ? 2 : 1.25;
      const oscillator = audio.createOscillator(), gain = audio.createGain();
      oscillator.type = ['black','nothing'].includes(state.theme) ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(base * section, audio.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(base * section * 0.65, audio.currentTime + 0.11);
      gain.gain.setValueAtTime(0.0001, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(state.volume / 100 * 0.12, audio.currentTime + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.15);
      oscillator.connect(gain); gain.connect(audio.destination); oscillator.start(); oscillator.stop(audio.currentTime + 0.17);
    } catch { /* Optional sound never blocks navigation. */ }
  }
  document.addEventListener('click', playSound);
  document.addEventListener('change', playSound);
  document.getElementById('resetAppearance').addEventListener('click', () => { state = {...defaults}; apply(); });
  trigger.addEventListener('click', () => {
    panel.open = !panel.open;
    if (panel.open) {
      if (typeof closeSidebar === 'function') closeSidebar();
      // Opening preferences must not move the visitor away from their current reading position.
      panel.querySelector('summary').focus({preventScroll:true});
    }
  });
  panel.addEventListener('toggle', () => trigger.setAttribute('aria-expanded', String(panel.open)));
  apply(false);
  }

  // This script is deferred in index.html; wait for the full DOM before
  // restoring localStorage and wiring the appearance controls.
  if (document.readyState === 'loading' || document.readyState === 'interactive') {
    document.addEventListener('DOMContentLoaded', initializeAppearance, { once: true });
  } else {
    initializeAppearance();
  }
})();
