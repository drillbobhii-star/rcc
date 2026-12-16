/* RCC AI floating assistant. The UI is lazy in spirit: no network request until the user sends a message. */
(() => {
  'use strict';
  if (document.getElementById('rccAIHost')) return;

  const api = window.RCCAI;
  if (!api || typeof api.execute !== 'function') return;

  const MAX_INPUT = 4000;
  const MAX_HISTORY = 14;
  const MAX_TOOL_ROUNDS = 3;
  const history = [];
  let busy = false;
  let dragState = null;
  let moved = false;
  let statusBubble = null;

  const element = (tag, attrs = {}, text = '') => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === 'className') node.className = value;
      else if (key === 'hidden') node.hidden = Boolean(value);
      else node.setAttribute(key, String(value));
    }
    if (text) node.textContent = text;
    return node;
  };

  const style = element('style');
  style.textContent = [
    '#rccAIHost{position:fixed;inset:0;z-index:1999;pointer-events:none;font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#eef3fb}',
    '#rccAIHost *{box-sizing:border-box}',
    '.rcc-ai-heading .rcc-ai-mark{display:grid;place-items:center;width:22px;height:22px;flex-shrink:0;border-radius:50%;background:#8fb5cf;color:#102338;font-size:13px}',
    '#rccAIButton{position:fixed;right:24px;bottom:104px;pointer-events:auto;display:flex;align-items:center;gap:9px;padding:12px 16px;border:1px solid #9bbbd84d;border-radius:999px;background:#17283b;color:#f1f7ff;box-shadow:0 8px 28px #0005;font:700 13px system-ui;cursor:grab;touch-action:none}',
    '#rccAIButton:active{cursor:grabbing}',
    '#rccAIButton .rcc-ai-mark{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#8fb5cf;color:#102338;font-size:13px}',
    '#rccAIPanel{position:fixed;right:24px;bottom:104px;pointer-events:auto;display:flex;flex-direction:column;width:min(390px,calc(100vw - 24px));height:min(590px,calc(100vh - 110px));min-height:320px;border:1px solid #7088a54a;border-radius:18px;background:#101a28;color:#eef3fb;box-shadow:0 18px 55px #0009;overflow:hidden;font:13px/1.45 system-ui,sans-serif}',
    '#rccAIPanel[hidden],#rccAIButton[hidden]{display:none!important}',
    '.rcc-ai-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;background:#19283a;border-bottom:1px solid #ffffff16;cursor:move;touch-action:none;user-select:none}',
    '.rcc-ai-heading{min-width:0;display:flex;align-items:center;gap:9px}',
    '.rcc-ai-heading strong{display:block;font-size:14px;line-height:1.2}',
    '.rcc-ai-heading small{display:block;margin-top:3px;color:#aebed0;font-size:10px;font-weight:500}',
    '.rcc-ai-head-actions{display:flex;gap:5px;flex-shrink:0}',
    '.rcc-ai-head button{border:1px solid #ffffff1a;border-radius:8px;padding:6px 9px;background:#ffffff0c;color:#e8f0fa;font-size:16px;cursor:pointer}',
    '#rccAIMessages{display:flex;flex:1;flex-direction:column;gap:9px;min-height:0;padding:13px;overflow:auto;overscroll-behavior:contain}',
    '.rcc-ai-message{max-width:94%;padding:10px 12px;border:1px solid #ffffff12;border-radius:12px;background:#1b2a3d;color:#eaf1fa;white-space:pre-wrap;overflow-wrap:anywhere}',
    '.rcc-ai-message.user{align-self:flex-end;background:#263e55;border-color:#7ea8cb30}',
    '.rcc-ai-message.error{border-color:#b76a6a66;background:#352329;color:#ffdede}',
    '.rcc-ai-message.system{align-self:center;max-width:100%;padding:5px 8px;border:0;background:transparent;color:#9eafc2;font-size:11px;text-align:center}',
    '.rcc-ai-message button{margin-top:8px;border:1px solid #9bbbd866;border-radius:8px;padding:7px 10px;background:#243c53;color:#eaf4ff;font-weight:650;cursor:pointer}',
    '.rcc-ai-suggestions{display:flex;gap:6px;flex-wrap:wrap;padding:0 12px 10px}',
    '.rcc-ai-suggestions button{border:1px solid #ffffff20;border-radius:999px;padding:6px 9px;background:#17283a;color:#d8e6f5;font-size:11px;cursor:pointer}',
    '.rcc-ai-compose{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:10px;border-top:1px solid #ffffff16;background:#111d2c}',
    '#rccAIInput{width:100%;min-height:42px;max-height:108px;resize:vertical;border:1px solid #637b944f;border-radius:10px;padding:10px;background:#0c1521;color:#f4f7fb;font:13px/1.4 system-ui;outline:none}',
    '#rccAIInput:focus{border-color:#8fb5cf}',
    '#rccAISend{align-self:stretch;border:0;border-radius:10px;padding:0 14px;background:#8fb5cf;color:#102338;font-weight:800;cursor:pointer}',
    '#rccAISend:disabled{opacity:.5;cursor:wait}',
    '.rcc-ai-foot{padding:0 12px 9px;background:#111d2c;color:#91a4b9;font-size:10px}',
    '@media(max-width:520px){#rccAIButton{right:14px;bottom:94px;padding:10px 12px}#rccAIPanel{width:calc(100vw - 16px);height:min(76vh,590px);min-height:300px}}',
    '@media(prefers-reduced-motion:reduce){#rccAIPanel{scroll-behavior:auto}}'
  ].join('');
  document.head.append(style);

  const host = element('div', { id: 'rccAIHost' });
  const launcher = element('button', { id: 'rccAIButton', type: 'button', 'aria-controls': 'rccAIPanel', 'aria-expanded': 'false' });
  launcher.append(element('span', { className: 'rcc-ai-mark', 'aria-hidden': 'true' }, '✦'), element('span', {}, 'RCC AI'));

  const panel = element('section', { id: 'rccAIPanel', hidden: true, 'aria-label': 'Asistente RCC AI' });
  const header = element('header', { className: 'rcc-ai-head' });
  const heading = element('div', { className: 'rcc-ai-heading' });
  heading.append(element('span', { className: 'rcc-ai-mark', 'aria-hidden': 'true' }, '✦'));
  const headingText = element('div');
  headingText.append(element('strong', {}, 'RCC AI'), element('small', {}, 'Tu asistente dentro de RCC'));
  heading.append(headingText);
  const headActions = element('div', { className: 'rcc-ai-head-actions' });
  const clearButton = element('button', { type: 'button', 'aria-label': 'Nueva conversación', title: 'Nueva conversación' }, '↺');
  const closeButton = element('button', { type: 'button', 'aria-label': 'Cerrar RCC AI', title: 'Cerrar' }, '×');
  headActions.append(clearButton, closeButton);
  header.append(heading, headActions);

  const messages = element('div', { id: 'rccAIMessages', 'aria-live': 'polite', 'aria-relevant': 'additions text' });
  const suggestions = element('div', { className: 'rcc-ai-suggestions' });
  const form = element('form', { className: 'rcc-ai-compose' });
  const input = element('textarea', {
    id: 'rccAIInput',
    rows: '2',
    maxlength: String(MAX_INPUT),
    placeholder: 'Pide algo a RCC AI…',
    'aria-label': 'Mensaje para RCC AI'
  });
  const send = element('button', { id: 'rccAISend', type: 'submit' }, 'Enviar');
  form.append(input, send);
  const foot = element('div', { className: 'rcc-ai-foot' }, 'Tus mensajes se procesan con los proveedores de IA configurados. No compartas contraseñas ni claves. Verifica siempre las respuestas y las fichas.');
  panel.append(header, messages, suggestions, form, foot);
  host.append(launcher, panel);
  document.body.append(host);

  function appendMessage(text, kind = 'assistant', withLogin = false) {
    const bubble = element('div', { className: 'rcc-ai-message' + (kind === 'user' ? ' user' : kind === 'error' ? ' error' : kind === 'system' ? ' system' : '') });
    bubble.textContent = String(text || '');
    if (withLogin) {
      const login = element('button', { type: 'button' }, 'Iniciar sesión');
      login.addEventListener('click', () => { closePanel(); document.getElementById('loginBtn')?.click(); });
      bubble.append(document.createElement('br'), login);
    }
    messages.append(bubble);
    messages.scrollTop = messages.scrollHeight;
    return bubble;
  }

  function setBusy(value, label = '') {
    busy = value;
    send.disabled = value;
    clearButton.disabled = value;
    send.textContent = value ? '…' : 'Enviar';
    input.disabled = value;
    if (label) {
      if (!statusBubble) {
        statusBubble = element('div', { className: 'rcc-ai-message system', role: 'status' });
        messages.append(statusBubble);
      }
      statusBubble.textContent = label;
      messages.scrollTop = messages.scrollHeight;
    } else if (statusBubble) {
      statusBubble.remove();
      statusBubble = null;
    }
  }

  function savePosition() {
    try {
      const buttonRect = launcher.getBoundingClientRect();
      const panelRect = panel.hidden ? null : panel.getBoundingClientRect();
      let previous = {};
      try { previous = JSON.parse(localStorage.getItem('rcc.ai.position.v1') || '{}') || {}; } catch { previous = {}; }
      const position = { ...previous, button: { left: Math.round(buttonRect.left), top: Math.round(buttonRect.top) } };
      if (panelRect) position.panel = { left: Math.round(panelRect.left), top: Math.round(panelRect.top) };
      localStorage.setItem('rcc.ai.position.v1', JSON.stringify(position));
    } catch { /* Position persistence is optional. */ }
  }

  function clampPosition(node, left, top) {
    const rect = node.getBoundingClientRect();
    const margin = 8;
    const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
    const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
    node.style.left = Math.round(Math.max(margin, Math.min(maxLeft, left))) + 'px';
    node.style.top = Math.round(Math.max(margin, Math.min(maxTop, top))) + 'px';
    node.style.right = 'auto';
    node.style.bottom = 'auto';
  }

  function restorePosition() {
    try {
      const saved = JSON.parse(localStorage.getItem('rcc.ai.position.v1') || 'null');
      if (saved?.button && Number.isFinite(saved.button.left) && Number.isFinite(saved.button.top)) {
        clampPosition(launcher, saved.button.left, saved.button.top);
      }
      if (saved?.panel && Number.isFinite(saved.panel.left) && Number.isFinite(saved.panel.top)) {
        clampPosition(panel, saved.panel.left, saved.panel.top);
        panel.dataset.positioned = 'true';
      }
    } catch { /* Use the default position. */ }
    requestAnimationFrame(() => {
      if (!launcher.style.left) clampPosition(launcher, window.innerWidth - launcher.offsetWidth - 24, window.innerHeight - launcher.offsetHeight - 104);
    });
  }

  function openPanel() {
    panel.hidden = false;
    const rect = panel.getBoundingClientRect();
    clampPosition(panel, rect.left, rect.top);
    panel.dataset.positioned = 'true';
    launcher.setAttribute('aria-expanded', 'true');
    if (!messages.childElementCount) {
      appendMessage('¡Hola! Puedo buscar scripts, abrir secciones, aplicar filtros y ayudarte con las herramientas de RCC.');
      appendMessage('Prueba: «Busca scripts para Blox Fruits autofarm».', 'system');
    }
    requestAnimationFrame(() => input.focus());
  }

  function closePanel() {
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
  }

  function clearConversation() {
    history.length = 0;
    messages.replaceChildren();
    appendMessage('Conversación nueva. ¿Qué hacemos en RCC?');
    input.focus();
  }

  async function accessToken() {
    if (!window.rccSupabaseReady) throw new Error('No se pudo iniciar el servicio de cuentas.');
    const supabase = await window.rccSupabaseReady;
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error('No se pudo comprobar tu sesión.');
    const token = data?.session?.access_token;
    if (!token) {
      const error = new Error('Inicia sesión para usar RCC AI.');
      error.code = 'AUTH_REQUIRED';
      throw error;
    }
    return token;
  }

  function compactHistory() {
    if (history.length <= MAX_HISTORY) return;
    let start = history.length - MAX_HISTORY;
    while (start < history.length && history[start]?.role !== 'user') start++;
    if (start >= history.length) {
      history.length = 0;
      return;
    }
    history.splice(0, start);
  }

  function createRequestId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  async function callModel(toolRound = 0, requestId) {
    compactHistory();
    const token = await accessToken();
    const response = await fetch('/api/rcc-ai', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token
      },
      body: JSON.stringify({ messages: history, requestId })
    });
    let payload;
    try { payload = await response.json(); }
    catch { throw new Error('El servidor de RCC AI devolvió una respuesta inválida.'); }
    if (!response.ok) {
      if (payload?.diagnostic) {
        // Safe categorical metadata only; never log prompts, provider URLs or secrets.
        console.error('[RCC AI] Provider diagnostic', {
          code: payload.code || null,
          diagnostic: payload.diagnostic
        });
      }
      throw new Error(payload?.error || 'No se pudo responder en este momento.');
    }

    const message = payload?.message;
    if (!message || message.role !== 'assistant') throw new Error('El motor de IA no devolvió un mensaje válido.');
    history.push(message);

    const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
    if (calls.length) {
      if (toolRound >= MAX_TOOL_ROUNDS) {
        history.push({ role: 'assistant', content: 'Detuve la cadena de acciones para evitar un bucle. Puedes pedirme que continúe.' });
        appendMessage('Detuve la cadena de acciones para evitar un bucle. Puedes pedirme que continúe.', 'assistant');
        return;
      }
      if (message.content) appendMessage(message.content);
      setBusy(true, 'Ejecutando una acción de RCC…');
      for (const call of calls) {
        let result;
        try {
          const args = JSON.parse(call.function.arguments || '{}');
          result = await api.execute(call.function.name, args);
        } catch (error) {
          result = { error: error instanceof Error ? error.message : 'La acción no se pudo completar.' };
        }
        history.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(result).slice(0, 10000)
        });
      }
      await callModel(toolRound + 1, requestId);
      return;
    }

    if (message.content) appendMessage(message.content);
    else appendMessage('Listo.');
  }

  async function submitMessage(value) {
    const text = String(value || '').trim().slice(0, MAX_INPUT);
    if (!text || busy) return;
    appendMessage(text, 'user');
    history.push({ role: 'user', content: text });
    input.value = '';
    setBusy(true, 'RCC AI está pensando…');
    try {
      await callModel(0, createRequestId());
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo conectar con RCC AI.';
      const authRequired = error && typeof error === 'object' && error.code === 'AUTH_REQUIRED';
      appendMessage(message, authRequired ? 'assistant' : 'error', authRequired);
    } finally {
      setBusy(false);
      input.disabled = false;
      input.focus();
    }
  }

  function startDrag(event, node, onClick) {
    if (event.button !== 0 || event.target.closest('button')) return;
    const rect = node.getBoundingClientRect();
    dragState = { node, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top };
    moved = false;
    node.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    const move = moveEvent => {
      if (!dragState || moveEvent.pointerId !== dragState.pointerId) return;
      const dx = moveEvent.clientX - dragState.startX;
      const dy = moveEvent.clientY - dragState.startY;
      if (Math.abs(dx) + Math.abs(dy) > 5) moved = true;
      if (moved) clampPosition(node, dragState.left + dx, dragState.top + dy);
    };
    const finish = finishEvent => {
      if (!dragState || finishEvent.pointerId !== dragState.pointerId) return;
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', finish);
      node.removeEventListener('pointercancel', finish);
      const didMove = moved;
      dragState = null;
      if (didMove) savePosition();
      else onClick?.();
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', finish);
    node.addEventListener('pointercancel', finish);
  }

  launcher.addEventListener('click', event => {
    if (event.detail === 0) {
      if (panel.hidden) openPanel();
      else closePanel();
    }
  });

  launcher.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const rect = launcher.getBoundingClientRect();
    dragState = { node: launcher, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top };
    moved = false;
    launcher.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    const move = moveEvent => {
      if (!dragState || moveEvent.pointerId !== dragState.pointerId) return;
      const dx = moveEvent.clientX - dragState.startX;
      const dy = moveEvent.clientY - dragState.startY;
      if (Math.abs(dx) + Math.abs(dy) > 5) moved = true;
      if (moved) clampPosition(launcher, dragState.left + dx, dragState.top + dy);
    };
    const finish = finishEvent => {
      if (!dragState || finishEvent.pointerId !== dragState.pointerId) return;
      launcher.removeEventListener('pointermove', move);
      launcher.removeEventListener('pointerup', finish);
      launcher.removeEventListener('pointercancel', finish);
      const didMove = moved;
      dragState = null;
      if (didMove) savePosition();
      else if (panel.hidden) openPanel();
      else closePanel();
    };
    launcher.addEventListener('pointermove', move);
    launcher.addEventListener('pointerup', finish);
    launcher.addEventListener('pointercancel', finish);
  });

  header.addEventListener('pointerdown', event => startDrag(event, panel, null));
  closeButton.addEventListener('click', closePanel);
  clearButton.addEventListener('click', clearConversation);
  form.addEventListener('submit', event => {
    event.preventDefault();
    void submitMessage(input.value);
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitMessage(input.value);
    }
  });
  suggestions.append(
    ...[
      ['Buscar Blox Fruits', 'Busca scripts para Blox Fruits autofarm'],
      ['Abrir Studio', 'Abre la sección Roblox Studio'],
      ['Ayuda RCC', '¿Qué puedo hacer en RCC?']
    ].map(([label, prompt]) => {
      const button = element('button', { type: 'button' }, label);
      button.addEventListener('click', () => void submitMessage(prompt));
      return button;
    })
  );
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) closePanel();
  });
  window.addEventListener('resize', () => {
    clampPosition(launcher, launcher.getBoundingClientRect().left, launcher.getBoundingClientRect().top);
    if (!panel.hidden) clampPosition(panel, panel.getBoundingClientRect().left, panel.getBoundingClientRect().top);
    savePosition();
  });

  restorePosition();
})();
