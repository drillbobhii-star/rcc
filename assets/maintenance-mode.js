(() => {
  const screen = document.getElementById("rcc-maintenance-screen");
  if (!screen) return;

  const timer = screen.querySelector("[data-rcc-maintenance-time]");
  const error = screen.querySelector("[data-rcc-maintenance-error]");
  const retry = screen.querySelector("[data-rcc-maintenance-retry]");
  const login = screen.querySelector("[data-rcc-maintenance-login]");
  const account = screen.querySelector("[data-rcc-maintenance-account]");
  let intervalId = 0;
  let deadline = 0;
  let requestPending = false;
  let recheckRequested = false;

  function closeScreen() {
    if (intervalId) window.clearInterval(intervalId);
    intervalId = 0;
    screen.hidden = true;
  }

  function renderCountdown() {
    const remaining = Math.max(0, deadline - Date.now());
    const totalSeconds = Math.ceil(remaining / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    timer.textContent = [hours, minutes, seconds]
      .map(value => String(value).padStart(2, "0"))
      .join(":");

    if (remaining <= 0) closeScreen();
  }

  async function checkMaintenance() {
    if (requestPending || screen.hidden) {
      if (requestPending) recheckRequested = true;
      return;
    }
    requestPending = true;
    retry.hidden = true;
    error.textContent = "";

    try {
      let accessToken = "";
      let signedInEmail = "";
      try {
        const client = await window.rccSupabaseReady;
        const { data } = await client.auth.getSession();
        accessToken = data.session?.access_token || "";
        signedInEmail = data.session?.user?.email?.trim().toLowerCase() || "";
      } catch {
        // Visitors can still receive the public maintenance status without a session.
      }

      const response = await fetch("/api/maintenance", {
        method: "GET",
        cache: "no-store",
        headers: accessToken ? { Authorization: "Bearer " + accessToken } : {},
      });
      if (!response.ok) throw new Error("No se pudo comprobar el estado. Reintenta en unos segundos.");
      const state = await response.json();

      // Only the server-validated API response may authorize the bypass.
      if (state.bypass === true || state.active !== true) {
        closeScreen();
        return;
      }

      if (signedInEmail) {
        account.textContent = "Sesión iniciada como " + signedInEmail + ". Esta cuenta no puede omitir el mantenimiento; puedes cambiar de cuenta.";
        login.textContent = "Cambiar de cuenta";
      } else {
        account.textContent = "Inicia sesión con drillbobhii@gmail.com para acceder durante el mantenimiento.";
        login.textContent = "Iniciar sesión";
      }
      login.hidden = false;

      const remainingMs = Number(state.remainingMs);
      if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
        closeScreen();
        return;
      }

      // The server owns the deadline; signing in never resets the 15-hour window.
      deadline = Date.now() + remainingMs;
      renderCountdown();
      if (!intervalId) intervalId = window.setInterval(renderCountdown, 1000);
    } catch (caught) {
      error.textContent = caught instanceof Error ? caught.message : "Conexión temporalmente no disponible.";
      retry.hidden = false;
    } finally {
      requestPending = false;
      if (recheckRequested) {
        recheckRequested = false;
        checkMaintenance();
      }
    }
  }

  retry.addEventListener("click", checkMaintenance);
  login.addEventListener("click", () => {
    // Reuse RCC's existing Supabase sign-in modal; do not create a second auth flow.
    document.getElementById("loginBtn")?.click();
  });

  window.rccSupabaseReady?.then(client => {
    client.auth.onAuthStateChange(event => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") checkMaintenance();
    });
  }).catch(() => {});

  checkMaintenance();
})();