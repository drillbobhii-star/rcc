/* Cloudflare Pages owns the same-origin API; no database URL or keys reach the browser. */
(() => {
  window.RCCTrendsConfig = Object.freeze({
    apiUrl: "/api/trends",
    refreshMs: 60000
  });
})();
