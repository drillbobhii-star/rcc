/* RCC script review: preserve patched warnings and remove rotating joke/meme notes. */
(() => {
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const localSignals = new Map();
  const empty = () => ({ total: 0, positive: 0, negative: 0, ban: 0 });
  const summarize = rows => globalThis.RCCReviewSignals.summarize(rows);

  function signals(script) {
    const remote = ['reviewed', 'partial'].includes(script.review?.commentsStatus)
      ? script.review.externalComments
      : null;
    const local = localSignals.get(String(script.id));
    const result = empty();
    for (const source of [remote, local]) {
      if (!source) continue;
      for (const key of Object.keys(result)) result[key] += Number(source[key]) || 0;
    }
    return result;
  }

  function assessment(script) {
    const name = String(script.name || 'Este script');
    const report = signals(script);
    let message = '';
    if (script.review?.status === 'patched') {
      message = name + ' está marcado como parcheado.';
    } else if (report.ban) {
      message = name + ': hay ' + report.ban + ' reporte(s) de sanción en los comentarios.';
    } else if (report.negative) {
      message = name + ': ' + report.negative + ' comentario(s) señalan fallos o parcheo.';
    } else if (report.positive) {
      message = name + ': ' + report.positive + ' comentario(s) favorables; no es una prueba de funcionamiento.';
    }
    return {
      status: script.review?.status || 'pending',
      label: script.review?.status === 'patched' ? 'Parcheado' : '',
      message
    };
  }

  function badge(script) {
    if (script.review?.status !== 'patched') return null;
    const button = el('button', 'Parcheado · ver aviso', 'patched-badge');
    button.type = 'button';
    button.setAttribute('aria-label', 'Parcheado: ver advertencia de ' + script.name);
    button.addEventListener('click', event => {
      event.stopPropagation();
      confirm(script);
    });
    return button;
  }

  function eligible(script) {
    return script.catalog_section === 'games' || script.platform === 'roblox';
  }

  function card(script, target) {
    if (!eligible(script)) return;
    const button = badge(script);
    if (button) target.querySelector('.badges')?.append(button);
  }

  function detail(script, target) {
    if (!eligible(script)) return;
    const button = badge(script);
    if (!button) return;
    const box = el('section', null, 'review-compact');
    box.append(button);
    target.querySelector('.compat-detail')?.before(box);
  }

  function comments(id, rows) {
    localSignals.set(String(id), summarize(rows));
  }

  function commentsUnavailable(id) {
    // Failed loading is not a negative report; discard only the temporary local summary.
    localSignals.delete(String(id));
  }

  let dialog = null;
  let timer = null;
  let returnFocus = null;

  function cancel(restore = true) {
    clearInterval(timer);
    timer = null;
    if (dialog) {
      if (dialog.open) dialog.close();
      dialog.remove();
      dialog = null;
    }
    if (restore && returnFocus?.isConnected) returnFocus.focus();
    returnFocus = null;
  }

  function confirm(script, action) {
    if (script?.review?.status !== 'patched') return false;
    cancel(false);
    returnFocus = document.activeElement;

    const node = dialog = el('dialog', null, 'patched-confirm');
    node.setAttribute('aria-labelledby', 'patchedConfirmTitle');
    node.setAttribute('aria-describedby', 'patchedConfirmText');

    const title = el('h3', 'Script marcado como parcheado');
    title.id = 'patchedConfirmTitle';
    const description = el(
      'p',
      script.name + ': es posible que no funcione. Usarlo con un ejecutor externo puede implicar sanción o baneo. No hay evidencia de que este script pueda evitar un baneo.'
    );
    description.id = 'patchedConfirmText';
    const status = el('p', null, 'patched-countdown');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    const actions = el('div', null, 'patched-confirm-actions');
    const no = el('button', 'No, volver', 'btn btn-ghost');
    const yes = el('button', null, 'btn btn-primary');
    no.type = yes.type = 'button';
    yes.disabled = true;

    let seconds = 5;
    const update = () => {
      status.textContent = seconds
        ? 'Lee el aviso · ' + seconds + ' s'
        : 'Puedes elegir. No se realiza ninguna acción automáticamente.';
      yes.textContent = seconds ? 'Sí, continuar (' + seconds + ')' : 'Sí, continuar';
      yes.disabled = seconds > 0;
    };

    update();
    actions.append(no, yes);
    node.append(title, description, status, actions);
    document.body.append(node);

    no.onclick = () => cancel();
    yes.onclick = () => {
      if (yes.disabled) return;
      cancel();
      action?.();
    };
    node.addEventListener('cancel', event => {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    });
    node.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }
    });
    node.addEventListener('click', event => {
      if (event.target === node) cancel();
    });

    node.showModal();
    no.focus();
    timer = setInterval(() => {
      if (dialog !== node) {
        clearInterval(timer);
        timer = null;
        return;
      }
      seconds--;
      update();
      if (!seconds) {
        clearInterval(timer);
        timer = null;
      }
    }, 1000);
    return true;
  }

  window.RCCScriptReview = {
    assessment,
    card,
    detail,
    comments,
    commentsUnavailable,
    summarize,
    confirm,
    cancel
  };
})();
