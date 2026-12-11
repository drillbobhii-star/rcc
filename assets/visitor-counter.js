// Records unique browsers privately through the same-origin Cloudflare Pages Function.
// The HttpOnly cookie stays server-owned; no IP address or fingerprint is collected.
async function initRccVisitorTracking() {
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

  } catch (error) {
    // Analytics must never interfere with RCC startup.
    console.error("[RCC visitors] No se pudo registrar la visita.", error);
  }
}

initRccVisitorTracking();
