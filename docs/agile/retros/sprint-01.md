# Sprint 01 Retrospective

- **Dates:** 2026-12-29 to 2026-12-30
- **Sprint Goal:** Deliver the end-to-end **Orbital Pulse** v1 MVP — Blood `0.0.26` backend serving a zero-build Three.js/`satellite.js` 3D Earth mission-control UI with live feeds, honest unconfigured/catalog states, SSE health diagnostics, and CI quality gates.
- **Outcome:** Met (with documented pre-alpha constraints carried into Sprint 02)
- **Previous Retro Follow-Up:** N/A (first sprint)

## Delivery Signals (Evidence)

- **Stories Committed / Completed / Carried Over:** `7 / 7 / 0` (with Copernicus/MOSDAC intentionally shipped as honest `configured_stub` and SSE as `short_poll_event_stream`)
- **Rework / Bounces:** Arctic/South Pacific imagery gaps patched (`7371266`); Vercel Container build added (`04407ae`); mobile layout & FIRMS `VIIRS_NOAA20_NRT` updated (`95d2a4d`)
- **Tests & Coverage:** `35/35` Blood unit tests passing; `5/5` JS syntax/static XSS checks green; live HTTP smoke test added in Sprint 02
- **CI/CD Health:** `.github/workflows/ci.yml` established with `blood check/lint/test/build`, web sanity checks, and secret scanning

## What Worked Well

- Strict security baseline from day one (`curl` allowlist, `-q`, TLS 1.2+, `-K -` stdin URL config, `read_regular_bounded_nofollow`, CSP, honest `unconfigured`/`paid_enterprise` states).
- Zero-build ES module frontend + Canvas2D/Kepler fallbacks kept complexity low and eliminated bundler churn.

## What Didn't Work (with Root Causes)

- **Issue:** `docs/agile/backlog.md` and `sprint-01.md` fell behind shipped commits (`Ready`/`pending` after delivery).
  - **Root cause:** Story status transitions were not updated alongside commits.
  - **Stage affected:** `scrum-master`
- **Issue:** External `cdn.jsdelivr.net` imports forced a relaxed `script-src` CSP and broke offline usage.
  - **Root cause:** Quick initial prototyping skipped vendoring under `web/vendor/`.
  - **Stage affected:** `architect-designer` / `developer`
- **Issue:** CI used mutable `@v4`/`@v2` tags and did not build `Dockerfile.vercel` or run an HTTP smoke test against the compiled binary.
  - **Root cause:** Container deployment was added after the initial CI workflow (`04407ae`).
  - **Stage affected:** `devops-cicd` / `qa-tester`

## Keep / Stop / Try

- **Keep:** Honest `unconfigured`/`catalog_only` states, Blood `0.0.26` `-K -` secret handling, and zero-build ES modules.
- **Stop:** Relying on external runtime CDNs for core 3D/orbit libraries or shipping new Dockerfiles without a CI build check.
- **Try (Max 3):**
  1. Vendor `three` + `satellite.js` under `web/vendor/` and enforce `script-src 'self'` in CI + tests.
  2. Run `scripts/smoke-test.mjs` against the compiled binary and build `Dockerfile.vercel` in CI.
  3. Update `docs/agile/backlog.md` and sprint docs inside the same milestone commit as shipped code.

## Workflow Improvement Actions

| ID | Change Target | Concrete Edit Summary | Owner | Verify Next Sprint By | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| ACT-1 | `web/vendor/` + `src/router.blood` | Vendor Three.js/satellite.js, tighten CSP to `script-src 'self'`, reject CDN URLs in CI | `developer` | Smoke test asserts strict CSP & zero CDN requests | Applied (Sprint 02) |
| ACT-2 | `.github/workflows/ci.yml` | Pin all actions to 40-char SHAs, add `docker-smoke` job | `devops-cicd` | Green CI with zero mutable `@v*` tags | Applied (Sprint 02) |
| ACT-3 | `scripts/smoke-test.mjs` | Add automated live HTTP binary smoke test (CSP, ETag/304, 405, traversal, health counters) | `qa-tester` | Smoke test passes on every build | Applied (Sprint 02) |
