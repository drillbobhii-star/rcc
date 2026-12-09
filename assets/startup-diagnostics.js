/* RCC startup diagnostics: observes existing work without changing the loading strategy. */
(() => {
  if (window.RCCStartupDiagnostics) return;

  const startedAt = performance.now();
  const entries = [];
  const active = new Map();
  let sequence = 0;
  let panel, summary, list, countNode;
  let hasFailure = false;

  const safeDetail = value => {
    if (value == null) return '';
    if (value instanceof Error) return value.message || value.name;
    if (typeof value === 'string') return value.slice(0, 420);
    try { return JSON.stringify(value).slice(0, 420); }
    catch { return String(value).slice(0, 420); }
  };

  function render() {
    if (!panel) return;
    const failed = entries.filter(item => item.status === 'fallido').length;
    const running = entries.filter(item => item.status === 'en curso').length;
    const completed = entries.filter(item => item.status === 'correcto').length;
    summary.textContent = failed
      ? 'Diagnóstico RCC · ' + failed + ' fallo(s)'
      : running
        ? 'Diagnóstico RCC · ' + running + ' proceso(s) activos'
        : 'Diagnóstico RCC · ' + completed + ' proceso(s) correctos';
    countNode.textContent = Math.round(performance.now() - startedAt) + ' ms';
    list.replaceChildren();
    for (const item of entries.slice(-36)) {
      const row = document.createElement('li');
      row.className = 'rcc-diag-' + item.status.replace(' ', '-');
      const heading = document.createElement('div');
      heading.className = 'rcc-diag-heading';
      const name = document.createElement('strong');
      name.textContent = item.label;
      const status = document.createElement('span');
      status.textContent = item.status;
      heading.append(name, status);
      const detail = document.createElement('small');
      const elapsed = Number.isFinite(item.duration) ? ' · ' + Math.round(item.duration) + ' ms' : '';
      detail.textContent = (item.detail || 'Sin detalles adicionales') + elapsed;
      row.append(heading, detail);
      list.append(row);
    }
    panel.dataset.failed = failed ? 'true' : 'false';
  }

  function add(id, label, status, detail, duration) {
    const item = { id, label, status, detail: safeDetail(detail), duration };
    entries.push(item);
    if (entries.length > 120) entries.shift();
    if (status === 'fallido') hasFailure = true;
    render();
    const logger = status === 'fallido' ? console.error : status === 'correcto' ? console.info : console.debug;
    logger.call(console, '[RCC diagnóstico]', label, status, item.detail || '');
    return item;
  }

  const api = {
    begin(id, label, detail) {
      const key = String(id || 'proceso') + '#' + (++sequence);
      active.set(key, performance.now());
      add(key, label || id || 'Proceso', 'en curso', detail);
      return key;
    },
    done(key, detail) {
      const start = active.get(key);
      active.delete(key);
      const previous = entries.findLast ? entries.findLast(item => item.id === key) : [...entries].reverse().find(item => item.id === key);
      add(key, previous?.label || String(key), 'correcto', detail, start == null ? undefined : performance.now() - start);
    },
    fail(key, error, detail) {
      const start = active.get(key);
      active.delete(key);
      const previous = entries.findLast ? entries.findLast(item => item.id === key) : [...entries].reverse().find(item => item.id === key);
      add(key, previous?.label || String(key), 'fallido', detail || safeDetail(error), start == null ? undefined : performance.now() - start);
    },
    info(label, detail) { add('info#' + (++sequence), label, 'correcto', detail); },
    getSnapshot() { return entries.map(item => ({ ...item })); }
  };
  window.RCCStartupDiagnostics = api;

  const style = document.createElement('style');
  style.textContent = `
    #rccStartupDiagnostics{position:fixed;right:10px;bottom:10px;z-index:2500;width:min(390px,calc(100vw - 20px));max-height:48vh;color:#eee;background:#111;border:1px solid #555;border-radius:10px;font:12px/1.4 system-ui,sans-serif;box-shadow:0 3px 14px #0008}
    #rccStartupDiagnostics summary{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:9px 12px;cursor:pointer;font-weight:650;list-style:none}
    #rccStartupDiagnostics summary::-webkit-details-marker{display:none}
    #rccStartupDiagnostics ol{margin:0;padding:0 12px 10px 30px;overflow:auto;max-height:36vh}
    #rccStartupDiagnostics li{padding:6px 0;border-top:1px solid #333;overflow-wrap:anywhere}
    #rccStartupDiagnostics .rcc-diag-heading{display:flex;justify-content:space-between;gap:8px}
    #rccStartupDiagnostics small{display:block;color:#aaa;margin-top:2px}
    #rccStartupDiagnostics .rcc-diag-fallido .rcc-diag-heading{color:#ff8585}
    #rccStartupDiagnostics .rcc-diag-correcto .rcc-diag-heading{color:#a7e6b1}
    #rccStartupDiagnostics .rcc-diag-en-curso .rcc-diag-heading{color:#f2d28b}
    @media(max-width:600px){#rccStartupDiagnostics{right:6px;bottom:6px;width:calc(100vw - 12px);max-height:40vh}}
  `;
  document.head.append(style);
  panel = document.createElement('details');
  panel.id = 'rccStartupDiagnostics';
  panel.open = true;
  const header = document.createElement('summary');
  summary = document.createElement('span');
  summary.textContent = 'Diagnóstico RCC · Iniciando';
  countNode = document.createElement('small');
  countNode.textContent = '0 ms';
  header.append(summary, countNode);
  list = document.createElement('ol');
  panel.append(header, list);
  (document.body || document.documentElement).append(panel);

  window.addEventListener('error', event => {
    const target = event.target;
    if (target && target !== window && target.src) {
      api.info('Archivo externo no cargado', String(target.src).split('?')[0]);
      hasFailure = true;
      render();
      return;
    }
    const label = event.message || 'Error JavaScript';
    const key = api.begin('runtime-error', 'Error JavaScript', label);
    api.fail(key, event.error || label, event.filename ? event.filename.split('?')[0] + ':' + event.lineno : label);
  }, true);
  window.addEventListener('unhandledrejection', event => {
    const key = api.begin('unhandled-rejection', 'Promesa rechazada');
    api.fail(key, event.reason);
  });

  if ('PerformanceObserver' in window) {
    try {
      const observer = new PerformanceObserver(records => {
        for (const resource of records.getEntries()) {
          const name = String(resource.name || '');
          if (!/(catalog-index|catalog-content|catalog\/part-|catalog-facets|scripts\.json|\/assets\/[^/?]+\.js)/i.test(name)) continue;
          const shortName = name.split('/').pop().split('?')[0];
          const bytes = Number(resource.transferSize) || 0;
          api.info('Recurso recibido: ' + shortName, Math.round(resource.duration) + ' ms' + (bytes ? ' · ' + bytes + ' bytes' : ' · caché o tamaño no disponible'));
        }
      });
      observer.observe({ type: 'resource', buffered: true });
    } catch {}
  }
})();
