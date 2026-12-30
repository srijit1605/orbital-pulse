# Sprint 03 Plan — Option B: Mission Planning & Observer Experience (`US-008`)

- **Dates:** 2026-12-30 to 2027-01-13
- **Sprint Goal:** Deliver client-side ground-station pass predictions (AOS, max elevation, LOS, compass bearings), resilient `localStorage` observer coordinates + satellite watchlist, and real-time 3D globe visibility footprint ring & observer beacon pin—with zero observer coordinates ever sent to the backend.
- **Status:** Complete (Ready for review/push)

## Delivered Scope
- `web/passes.js`: pure ES module with strict observer validation, resilient `localStorage` helpers, ENU look-angle math, great-circle footprint swath geometry, and 24-hour pass scanner.
- `web/globe.js`: pre-allocated cyan visibility footprint `LineLoop` + amber observer beacon pin (plus `Canvas2DFallbackGlobe.setObserver()` compatibility).
- `web/index.html`, `web/styles.css`, `web/ui.js`, `web/app.js`: **`PASSES`** tab, observer form (`Save` + `Use GPS`), `★ Watch` / `★ Watching` toggles, and clickable upcoming pass cards using safe DOM APIs (`textContent` only).
- `tests/passes.test.mjs`: unit tests covering validation bounds, corrupted/disabled `localStorage`, zenith/antipodal/cardinal look angles, footprint geometry, and 24-hour pass predictions.
- `.github/workflows/ci.yml`: added `node --test tests/passes.test.mjs` inside `web-checks`.
