(() => {
  'use strict';
  if (document.getElementById('rccAiRoot')) return;

  const STORAGE_KEY = 'rcc-ai-position-v1';
  const PANEL_STORAGE_KEY = 'rcc-ai-panel-position-v1';
  const MAX_HISTORY = 18;
  const MAX_TOOL_ACTIONS = 6;
  let position = null;
  let panelPosition = null;
  let panelManuallyPositioned = false;
  let dragging = null;
  let panel = null;
  let log = null;
  let input = null;
  let sendButton = null;
  let status = null;
  let busy = false;
  let history = [];
  let dragMovedUntil = 0;

  const style = document.createElement('style');
  style.textContent = [
    '#rccAiRoot{position:fixed;width:54px;height:54px;z-index:9550;pointer-events:none;touch-action:none}',
    '#rccAiLauncher{position:absolute;inset:0;display:grid;place-items:center;width:54px;height:54px;border:1px solid var(--border-glass,#ffffff40);border-radius:50%;background:var(--accent,#9ec9f5);color:#07121d;font:800 23px system-ui;box-shadow:0 8px 24px #0007;cursor:grab;pointer-events:auto;touch-action:none}',
    '#rccAiLauncher:focus-visible,#rccAiPanel button:focus-visible,#rccAiInput:focus-visible{outline:2px solid var(--accent,#9ec9f5);outline-offset:3px}',
    '#rccAiPanel{position:fixed;left:0;top:0;width:min(390px,calc(100vw - 20px));height:min(570px,calc(100dvh - 40px));min-height:180px;display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--border-glass,#ffffff30);border-radius:18px;background:var(--surface,rgba(13,19,30,.98));color:var(--text,#f4f7fb);box-shadow:0 14px 44px #0009;font:14px/1.45 system-ui,sans-serif;pointer-events:auto}',
    '#rccAiPanel[hidden]{display:none!important}',
    '.rcc-ai-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-bottom:1px solid var(--border-glass,#ffffff20);background:var(--panel,rgba(255,255,255,.05));cursor:grab;user-select:none;touch-action:none}',
    '.rcc-ai-head strong{display:block;font-size:14px}.rcc-ai-head small{display:block;color:var(--muted,#aab6c5);font-size:11px}',
    '.rcc-ai-close{flex:none;border:0;border-radius:10px;background:transparent;color:inherit;width:32px;height:32px;font-size:21px;cursor:pointer}',
    '#rccAiLog{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:9px;padding:13px;overscroll-behavior:contain}',
    '.rcc-ai-message{max-width:94%;align-self:flex-start;padding:9px 11px;border:1px solid var(--border-glass,#ffffff18);border-radius:13px;background:rgba(255,255,255,.055);white-space:pre-wrap;overflow-wrap:anywhere}',
    '.rcc-ai-message.user{align-self:flex-end;background:color-mix(in srgb,var(--accent,#9ec9f5) 18%,transparent);border-color:color-mix(in srgb,var(--accent,#9ec9f5) 35%,transparent)}',
    '.rcc-ai-message.error{border-color:#c76e6e80;color:#ffc0c0}',
    '#rccAiStatus{min-height:18px;padding:0 13px 7px;color:var(--muted,#aab6c5);font-size:11px}',
    '.rcc-ai-compose{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:10px;border-top:1px solid var(--border-glass,#ffffff20)}',
    '#rccAiInput{width:100%;min-width:0;min-height:42px;max-height:110px;resize:vertical;border:1px solid var(--border-glass,#ffffff35);border-radius:12px;padding:10px;background:var(--bg,#0b1019);color:inherit;font:13px/1.4 system-ui,sans-serif}',
    '#rccAiSend{border:0;border-radius:12px;padding:0 14px;background:var(--accent,#9ec9f5);color:#07121d;font-weight:750;cursor:pointer}',
    '#rccAiSend:disabled{opacity:.45;cursor:wait}',
    '.rcc-ai-foot{padding:0 12px 10px;color:var(--muted,#aab6c5);font-size:10px}',
    '@media(max-width:520px){#rccAiPanel{width:calc(100vw - 16px);height:min(70dvh,570px);max-height:calc(100dvh - 90px)}#rccAiRoot{z-index:9550}}',
    '@media(prefers-reduced-motion:reduce){#rccAiPanel{scroll-behavior:auto}}'
  ].join('');
  document.head.append(style);

  const root = document.createElement('div');
  root.id = 'rccAiRoot';
  const launcher = document.createElement('button');
  launcher.id = 'rccAiLauncher';
  launcher.type = 'button';
  launcher.setAttribute('aria-label', 'Abrir RCC AI');
  launcher.setAttribute('aria-expanded', 'false');
  launcher.setAttribute('aria-controls', 'rccAiPanel');
  launcher.title = 'RCC AI';
  launcher.textContent = '✦';
  root.append(launcher);
  document.body.append(root);

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
  function defaultPosition() {
    return {
      x: Math.max(8, window.innerWidth - 70),
      y: Math.max(8, window.innerHeight - 112)
    };
  }
  function loadPosition() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return saved;
    } catch (_) {}
    return defaultPosition();
  }
  function savePosition() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(position)); } catch (_) {}
  }
  function loadPanelPosition() {
    try {
      const saved = JSON.parse(localStorage.getItem(PANEL_STORAGE_KEY) || 'null');
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
        panelManuallyPositioned = true;
        return saved;
      }
    } catch (_) {}
    return null;
  }
  function savePanelPosition() {
    if (!panelPosition) return;
    try { localStorage.setItem(PANEL_STORAGE_KEY, JSON.stringify(panelPosition)); } catch (_) {}
  }
  function place() {
    position.x = clamp(position.x, 6, Math.max(6, window.innerWidth - 60));
    position.y = clamp(position.y, 6, Math.max(6, window.innerHeight - 60));
    root.style.left = position.x + 'px';
    root.style.top = position.y + 'px';
    if (!panel) return;

    const panelWidth = Math.min(390, Math.max(180, window.innerWidth - 20));
    panel.style.width = panelWidth + 'px';
    panel.style.right = 'auto';
    if (!panelManuallyPositioned) {
      const openBelow = position.y < window.innerHeight * 0.45;
      const availableHeight = openBelow
        ? window.innerHeight - position.y - 78
        : position.y - 18;
      const panelHeight = Math.max(180, Math.min(570, availableHeight));
      const left = clamp(position.x + 27 - panelWidth / 2, 10, Math.max(10, window.innerWidth - panelWidth - 10));
      const top = openBelow ? position.y + 68 : position.y - panelHeight - 14;
      panelPosition = {
        x: left,
        y: clamp(top, 10, Math.max(10, window.innerHeight - panelHeight - 10))
      };
      panel.style.height = panelHeight + 'px';
    } else {
      const panelHeight = Math.max(180, Math.min(570, window.innerHeight - 20));
      panel.style.height = panelHeight + 'px';
      panelPosition = panelPosition || { x: 10, y: 10 };
      panelPosition.x = clamp(panelPosition.x, 10, Math.max(10, window.innerWidth - panelWidth - 10));
      panelPosition.y = clamp(panelPosition.y, 10, Math.max(10, window.innerHeight - panelHeight - 10));
    }
    panel.style.left = panelPosition.x + 'px';
    panel.style.top = panelPosition.y + 'px';
    panel.style.bottom = 'auto';
  }
  position = loadPosition();
  place();

  function message(text, kind = 'assistant') {
    if (!log) return;
    const bubble = document.createElement('div');
    bubble.className = 'rcc-ai-message' + (kind === 'user' ? ' user' : kind === 'error' ? ' error' : '');
    bubble.textContent = String(text || '');
    log.append(bubble);
    log.scrollTop = log.scrollHeight;
    return bubble;
  }
  function setStatus(text) {
    if (status) status.textContent = text || '';
  }
  function ensurePanel() {
    if (panel) return;
    panel = document.createElement('section');
    panel.id = 'rccAiPanel';
    panel.hidden = true;
    panelPosition = loadPanelPosition();
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Conversación con RCC AI');

    const head = document.createElement('header');
    head.className = 'rcc-ai-head';
    const brand = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = 'RCC AI';
    const subtitle = document.createElement('small');
    subtitle.textContent = 'Busca, navega y usa las herramientas de RCC';
    brand.append(title, subtitle);
    const close = document.createElement('button');
    close.className = 'rcc-ai-close';
    close.type = 'button';
    close.setAttribute('aria-label', 'Cerrar RCC AI');
    close.textContent = '×';
    head.append(brand, close);

    log = document.createElement('div');
    log.id = 'rccAiLog';
    log.setAttribute('aria-live', 'polite');
    status = document.createElement('div');
    status.id = 'rccAiStatus';
    status.setAttribute('role', 'status');
    const form = document.createElement('form');
    form.className = 'rcc-ai-compose';
    input = document.createElement('textarea');
    input.id = 'rccAiInput';
    input.rows = 1;
    input.maxLength = 2000;
    input.placeholder = 'Pregúntale algo a RCC…';
    input.setAttribute('aria-label', 'Mensaje para RCC AI');
    sendButton = document.createElement('button');
    sendButton.id = 'rccAiSend';
    sendButton.type = 'submit';
    sendButton.textContent = 'Enviar';
    form.append(input, sendButton);
    const foot = document.createElement('div');
    foot.className = 'rcc-ai-foot';
    foot.textContent = 'La IA puede equivocarse. RCC no ejecuta scripts del catálogo.';
    panel.append(head, log, status, form, foot);
    root.append(panel);

    close.addEventListener('click', closePanel);
    form.addEventListener('submit', sendMessage);
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        form.requestSubmit();
      }
    });
    head.addEventListener('pointerdown', startDrag);
    message('¡Hola! Soy RCC AI. Puedo buscar scripts, abrir fichas, cambiar secciones, aplicar filtros y llevarte al ofuscador.');
    place();
  }
  function openPanel() {
    ensurePanel();
    panel.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    place();
    input.focus();
  }
  function closePanel() {
    if (!panel) return;
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    launcher.focus();
  }
  function startDrag(event) {
    if (event.button !== undefined && event.button !== 0) return;
    if (event.target.closest('button')) return;
    beginDrag(event, 'panel');
  }
  function beginDrag(event, target = 'launcher') {
    if (event.button !== undefined && event.button !== 0) return;
    const current = target === 'panel' ? panelPosition : position;
    if (!current) return;
    dragging = {
      target,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: current.x,
      y: current.y
    };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch (_) {}
    event.preventDefault();
  }
  launcher.addEventListener('pointerdown', event => beginDrag(event, 'launcher'));
  document.addEventListener('pointermove', event => {
    if (!dragging || event.pointerId !== dragging.pointerId) return;
    const dx = event.clientX - dragging.startX;
    const dy = event.clientY - dragging.startY;
    if (Math.abs(dx) + Math.abs(dy) > 5) {
      if (dragging.target === 'launcher') dragMovedUntil = Date.now() + 300;
      else panelManuallyPositioned = true;
    }
    if (dragging.target === 'panel') {
      panelPosition = { x: dragging.x + dx, y: dragging.y + dy };
    } else {
      position.x = dragging.x + dx;
      position.y = dragging.y + dy;
    }
    place();
  });
  document.addEventListener('pointerup', event => {
    if (!dragging || event.pointerId !== dragging.pointerId) return;
    const target = dragging.target;
    dragging = null;
    if (target === 'panel' && panelManuallyPositioned) savePanelPosition();
    else if (target === 'launcher' && dragMovedUntil > Date.now()) savePosition();
  });
  document.addEventListener('pointercancel', () => { dragging = null; });
  window.addEventListener('resize', place);
  launcher.addEventListener('click', () => {
    if (dragMovedUntil > Date.now()) return;
    if (panel && !panel.hidden) closePanel();
    else openPanel();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel && !panel.hidden) closePanel();
  });

  async function authHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    try {
      const client = await window.rccSupabaseReady;
      const result = await client.auth.getSession();
      const token = result?.data?.session?.access_token;
      if (token) headers.Authorization = 'Bearer ' + token;
    } catch (_) {}
    return headers;
  }
  async function callModel(turnId) {
    const response = await fetch('/api/rcc-ai', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: await authHeaders(),
      body: JSON.stringify({ turn_id: turnId, messages: history.slice(-MAX_HISTORY) })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'No se pudo conectar con RCC AI.');
    return data;
  }
  function appendToolMessage(call, content) {
    history.push({
      role: 'tool',
      tool_call_id: call.id,
      name: call.function.name,
      content: String(content).slice(0, 5000)
    });
  }
  async function runTools(calls, turnId, totalRef) {
    const actions = window.RCCAIActions;
    if (!actions) throw new Error('Las herramientas de RCC todavía no están disponibles.');
    for (const call of calls) {
      totalRef.count++;
      if (totalRef.count > MAX_TOOL_ACTIONS) throw new Error('La IA alcanzó el límite de acciones para este turno.');
      const name = call?.function?.name;
      const fn = actions[name];
      if (typeof fn !== 'function') {
        appendToolMessage(call, JSON.stringify({ error: 'Acción no permitida.' }));
        continue;
      }
      let args;
      try {
        args = JSON.parse(call.function.arguments || '{}');
        if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('invalid args');
      } catch (_) {
        appendToolMessage(call, JSON.stringify({ error: 'Argumentos inválidos.' }));
        continue;
      }
      setStatus('RCC está usando: ' + name.replace(/_/g, ' ') + '…');
      try {
        const result = await fn(args);
        appendToolMessage(call, JSON.stringify(result ?? { ok: true }));
      } catch (error) {
        appendToolMessage(call, JSON.stringify({ error: error?.message || 'No se pudo completar la acción.' }));
      }
    }
  }
  async function sendMessage(event) {
    event?.preventDefault?.();
    if (busy) return;
    const prompt = input.value.trim();
    if (!prompt) return;
    input.value = '';
    history.push({ role: 'user', content: prompt });
    message(prompt, 'user');
    busy = true;
    sendButton.disabled = true;
    const turnId = crypto.randomUUID();
    const totalRef = { count: 0 };
    try {
      let finished = false;
      for (let round = 0; round < 5; round++) {
        setStatus(round === 0 ? 'RCC AI está pensando…' : 'Preparando la respuesta…');
        const data = await callModel(turnId);
        const assistant = data.choices?.[0]?.message;
        if (!assistant || assistant.role !== 'assistant') throw new Error('RCC AI devolvió una respuesta incompleta.');
        const normalized = {
          role: 'assistant',
          content: typeof assistant.content === 'string' ? assistant.content : null
        };
        const calls = Array.isArray(assistant.tool_calls) ? assistant.tool_calls.slice(0, 4) : [];
        if (calls.length) normalized.tool_calls = calls;
        history.push(normalized);
        if (calls.length) {
          await runTools(calls, turnId, totalRef);
          continue;
        }
        const answer = typeof assistant.content === 'string' ? assistant.content.trim() : '';
        if (answer) message(answer);
        else message('No recibí una respuesta de texto. Prueba a formular la petición de otra manera.', 'error');
        finished = true;
        break;
      }
      if (!finished) message('La tarea necesitó demasiados pasos. Puedes dividirla en peticiones más pequeñas.', 'error');
    } catch (error) {
      message(error?.message || 'No se pudo completar la solicitud.', 'error');
    } finally {
      busy = false;
      sendButton.disabled = false;
      setStatus('');
      log.scrollTop = log.scrollHeight;
      history = history.slice(-MAX_HISTORY);
      input.focus();
    }
  }
})();