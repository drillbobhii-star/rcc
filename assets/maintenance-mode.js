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
    if (requestPending || screen.hidden) return;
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

      if (state.bypass === true || state.active !== true) {
        closeScreen();
        return;
      }

      if (signedInEmail) {
        account.textContent = "Sesión iniciada como " + signedInEmail + ". Esta cuenta no puede omitir el mantenimiento; vuelve más tarde.";
        login.hidden = false;
        login.textContent = "Cambiar de cuenta";
      } else {
        account.textContent = "Inicia sesión con drillbobhii@gmail.com para acceder durante el mantenimiento.";
        login.hidden = false;
        login.textContent = "Iniciar sesión";
      }

      const remainingMs = Number(state.remainingMs);
      if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
        closeScreen();
        return;
      }

      // Use the server-calculated remaining duration, not a browser-persisted clock.
      deadline = Date.now() + remainingMs;
      renderCountdown();
      if (!intervalId) intervalId = window.setInterval(renderCountdown, 1000);
    } catch (caught) {
      error.textContent = caught instanceof Error ? caught.message : "Conexión temporalmente no disponible.";
      retry.hidden = false;
    } finally {
      requestPending = false;
    }
  }

  retry.addEventListener("click", checkMaintenance);
  login.addEventListener("click", () => {
    // Reuse RCC’s existing sign-in modal and Supabase auth flow.
    document.getElementById("loginBtn")?.click();
  });

  window.rccSupabaseReady?.then(client => {
    client.auth.onAuthStateChange(() => {
      // Re-check the server-validated account after login/logout without resetting the timer.
      checkMaintenance();
    });
  }).catch(() => {});

  checkMaintenance();
})();
