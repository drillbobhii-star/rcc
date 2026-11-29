// Counts unique browsers through the same-origin Cloudflare Pages Function.
// The server owns the HttpOnly visitor cookie; no IP address or fingerprint is collected.
async function initRccVisitorCounter() {
  const counters = [
    document.getElementById("visitorCount"),
    document.getElementById("mobileVisitorCount"),
  ].filter(Boolean);

  if (!counters.length) return;

  try {
    const response = await fetch("/api/visitors", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
      },
      body: "{}",
    });

    if (!response.ok) {
      throw new Error("HTTP " + response.status);
    }

    const payload = await response.json();
    if (!Number.isSafeInteger(payload?.total) || payload.total < 0) {
      throw new Error("Respuesta inválida del contador de visitantes.");
    }

    const formatted = new Intl.NumberFormat("es").format(payload.total);
    for (const counter of counters) {
      counter.textContent = formatted;
    }
  } catch (error) {
    // Keep the neutral placeholder; a failed analytics request must not break RCC.
    console.error("[RCC visitors] No se pudo actualizar el contador.", error);
  }
}

initRccVisitorCounter();
