# Scope of Progress Assessment — Orbital Pulse

- **Date:** 2026-12-30
- **Commit / Branch:** `main @ 95d2a4d`
- **Assessed By:** Software Factory (`scope-of-progress`)
- **Context / Goal:** Evidence-based assessment of the current Blood `0.0.26` + zero-build Three.js build, distinct directions for progress, and required improvements before Sprint 02.

> **Read-Only Assessment:** No production code, CI workflows, sprint logs, or `backlog.md` entries were modified during this review.

---

## 1. Current Build Snapshot

| Capability / Area | Status | Evidence (Files / Checks) | Gaps or Drift |
| :--- | :--- | :--- | :--- |
| Blood server, allowlist proxy, static server & TTL cache | `Verified` | `src/main.blood`, `src/router.blood`, `src/upstream.blood`, `src/security.blood`, `src/cache.blood`, `src/static_files.blood`; `blood check` (`ok`), `blood lint` (`0 findings`), `blood test` (`35/35 passed`), binary built (`bin/orbital-pulse`, 930 KB) | Single-threaded blocking accept loop serializes slow upstream `curl` fetches; `Connection: close` only, no `ETag`/`304`, no rate limiting |
| Zero-key live feeds (CelesTrak, NOAA SWPC, NASA GIBS, GOES-19/18, SatNOGS DB) | `Built (Unverified)` | `src/feeds.blood`, `src/parsers.blood`, `web/api.js`, `web/ui.js` | Unit-tested against fixtures; no automated live-contract or browser E2E checks recorded in repo |
| 3D Earth globe & SGP4 propagation | `Built (Unverified)` | `web/globe.js`, `web/orbits.js`, `web/app.js`; `node --check --input-type=module` passed for all 5 JS files | Dynamically imports `three@0.172.0` & `satellite.js@5.0.0` from `cdn.jsdelivr.net/+esm` (no SRI, breaks offline, requires loosening CSP) |
| Mobile responsive UI & FIRMS `VIIRS_NOAA20_NRT` switch | `Built (Unverified)` | `git log` (`95d2a4d`), `web/styles.css` (1,255 lines), `web/index.html` | No automated responsive/visual E2E tests (e.g., Playwright) |
| NASA FIRMS active fires (`FIRMS_MAP_KEY`) | `Built (Unverified)` | `src/feeds.blood:84-117, 617-700`, `src/upstream.blood` (`-K -` stdin config) | Live API path requires user-supplied key; returns honest `unconfigured` when unset |
| Copernicus Data Space & ISRO MOSDAC adapters | `Scaffolded` | `src/feeds.blood:121-161` | Env presence check only (`configured_stub` / `unconfigured`); no OAuth or data fetch implemented |
| Commercial satellite catalog | `Verified` | `src/catalog.blood`, `src/catalog_tests.blood` | Discovery links only (`catalog_only`), accurately never mocked as live |
| SSE live updates (`/api/stream`) | `Scaffolded` | `src/sse.blood`, `src/router.blood:351-385` | One-shot `short_poll_event_stream` response rather than persistent push streaming (single-threaded loop limitation) |
| CI/CD & Container Deploy (`Dockerfile.vercel`) | `Built (Unverified)` | `.github/workflows/ci.yml` (484 lines), `Dockerfile.vercel` (68 lines) | CI does not build/smoke-test `Dockerfile.vercel`; `blood-lang.org/install.sh` lacks pinned SHA-256; actions use `@v4`/`@v2` tags instead of commit SHAs |
| Agile docs (`docs/agile/`) | `Drifted / Missing` | `docs/agile/backlog.md`, `docs/agile/sprints/sprint-01.md` | All 7 Sprint 01 stories still show `Ready` with unchecked task boxes and `pending` spec/ADR paths (`ADR-0001-blood-http-and-upstream-tls.md` vs actual `ADR-0001-blood-threejs-architecture.md`); no `docs/agile/retros/sprint-01.md` |

### Readiness Check Summary
- **Functionality:** Strong, cohesive v1 feature set (8,014 total lines across 17 Blood files + 7 web files). Zero-key telemetry/imagery and honest `unconfigured` / `catalog_only` states are in place; Copernicus & MOSDAC remain stubs.
- **Architecture & Data:** Clean separation of modules (`config`, `security`, `cache`, `upstream`, `parsers`, `feeds`, `catalog`, `sse`, `router`, `static_files`). Main constraint is the single-threaded synchronous `curl` execution inside `handle_client` (`src/main.blood:60-138`) + volatile in-memory cache (cold-reset on Vercel scale-to-zero).
- **Security & Privacy:** Very strong baseline: strict host allowlist, `-q` disabling `~/.curlrc`, `--proto =https --proto-redir =https --tlsv1.2`, no `-L` blind redirects, `-K -` stdin URL passing for secret-bearing FIRMS calls, `read_regular_bounded_nofollow`, CSP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `.env` gitignored (`0600`), and comprehensive CI secret/workflow scans. Main gaps: `cdn.jsdelivr.net` in `script-src` without SRI (`src/router.blood:5`), unpinned `install.sh` in CI & Docker, mutable `@v4`/`@v2` action tags, and no per-IP request/refresh throttling when deployed with `HOST=0.0.0.0`.
- **Testing & QA:** Solid Blood unit tests (`35/35 passed` in `*_tests.blood`) and strong JS static XSS/syntax checks in CI. Missing: measured coverage verification against `AGENTS.md`'s `>= 80%` target, browser E2E/visual tests (WebGL fallback, 30-min countdown, mobile drawer, satellite selection), and Docker build/runtime smoke tests.
- **Operations & CI/CD:** Mature `.github/workflows/ci.yml` with `contents: read`, concurrency cancellation, secret scan, and artifact upload. Missing: `Dockerfile.vercel` build check, external uptime/latency/error-rate diagnostics in `/api/health`, and documented rollback/warm-up behavior for stateless Vercel Container Functions.
- **UX / Accessibility / Performance:** Clean ARIA roles, `aria-live`, keyboard-friendly tabs, and mobile drawer backdrop (`web/index.html`, commit `95d2a4d`). Missing: automated accessibility/Lighthouse pass and offline bundle independence (Three.js + `satellite.js` depend on CDN).

---

## 2. Shared Bottlenecks (Fix Before Scaling)

1. **Single-threaded blocking upstream fetches (`src/main.blood:132`, `src/upstream.blood`):** Cold cache misses or slow NASA/NOAA endpoints block every concurrent request (and browser parallel asset/API calls) up to `UPSTREAM_TOTAL_TIMEOUT_S + 2s`—amplified by Vercel scale-to-zero cold starts.
2. **External CDN dependency in CSP (`src/router.blood:5`, `web/globe.js:243`, `web/orbits.js:13`):** Dynamic `+esm` imports from `cdn.jsdelivr.net` lack SRI, prevent offline use, and weaken `script-src`.
3. **Zero browser/E2E or container CI verification (`.github/workflows/ci.yml`, `Dockerfile.vercel`):** Frontend regressions (mobile layout, popover, layer swaps, WebGL fallback) and Docker build breaks aren't caught automatically.
4. **Agile & supply-chain drift:** `backlog.md`/`sprint-01.md` no longer reflect shipped code, no Sprint 01 retro exists, and both CI and `Dockerfile.vercel` execute unchecksummed `install.sh` + tag-pinned GitHub Actions.

---

## 3. Possible Directions for Progress

### Option A: Harden, Vendor & Verify v1.0 ("Ship-Ready Public Control Room") *(Recommended)*
- **Outcome:** Turns the impressive MVP into a reliable, offline-capable, strictly CSP-hardened, CI-verified public deployment with zero supply-chain or cold-start surprises.
- **Required Improvements to Current Build:**
  - Vendor `three@0.172.0` + `OrbitControls` + `satellite.js@5.0.0` under `web/vendor/` and tighten `CSP_HEADER_VALUE` to `script-src 'self'`.
  - Add a Playwright smoke/responsive E2E suite (desktop + mobile viewport, layer swap, satellite search/popover, WebGL fallback, offline error banner) and a `docker build -f Dockerfile.vercel` smoke job in CI.
  - Add `ETag` / `If-None-Match` (`304`) for static & cached imagery/JSON responses, per-IP/route lightweight rate limiting for non-loopback `HOST=0.0.0.0` deploys, and request latency/error counters on `/api/health`.
  - Pin GitHub Actions to 40-char commit SHAs (plus checksum/mirror guidance for Blood `0.0.26`).
  - Reconcile `docs/agile/backlog.md`, `sprint-01.md`, spec/ADR links, and write `docs/agile/retros/sprint-01.md`.
- **Trade-offs & Risks:** Adds no flashy new satellite features for one sprint; vendored Three.js slightly increases repo size (~1 MB).
- **Relative Effort:** `M`

### Option B: Mission Planning & Observer Experience (`US-008` + Orbital Analytics)
- **Outcome:** Transforms Orbital Pulse from a passive globe viewer into a practical daily tool for radio amateurs, astrophotographers, and satellite observers (ground-station pass predictions, AOS/LOS/max elevation, saved watchlist, sensor swath footprints, SatNOGS tuning workflow).
- **Required Improvements to Current Build:**
  - Resolve Option A's browser E2E testing + `web/vendor/` first (so pass-prediction math & UI have regression tests and work offline in the field).
  - Add pure client-side pass prediction module (`web/passes.js`) with unit tests (invalid lat/lon, polar orbits, `localStorage` disabled/cleared).
  - Add observer location UX (manual lat/lon + optional browser geolocation, never sent to backend) and bookmark/watchlist persistence.
  - Render ground-track + estimated footprint swath rings on `web/globe.js` with strict GPU disposal.
- **Trade-offs & Risks:** Still leaves Copernicus/MOSDAC stubbed and Vercel cold-start stalls unaddressed if done before Option A.
- **Relative Effort:** `M–L`

### Option C: Live Earth-Observation Data Platform (Copernicus + MOSDAC + Timelapse + Persistent Cache)
- **Outcome:** Upgrades Orbital Pulse into a multi-agency live EO monitoring console by turning `configured_stub` adapters into real OAuth/STAC integrations, adding multi-hour cloud/thermal timelapse playback, and persisting cached imagery/metadata across restarts.
- **Required Improvements to Current Build:**
  - Replace/augment the single-threaded synchronous accept loop with bounded worker/async handling or an external edge cache/reverse proxy so heavy EO downloads never stall UI requests.
  - Implement OAuth token exchange & refresh (with secret redaction and bounded token TTL) for Copernicus Data Space and authentication for ISRO MOSDAC—plus mock-HTTP test fixtures so CI stays offline.
  - Add optional persistent snapshot cache (filesystem volume or object storage) to survive container scale-to-zero and enable multi-frame timelapse.
  - Expand `cache.blood` memory budget controls & eviction policies for multi-frame imagery.
- **Trade-offs & Risks:** Highest complexity; Blood `0.0.26` pre-alpha runtime lacks mature async HTTP/OAuth ergonomics, increasing maintenance cost unless backed by a companion cache/worker or newer Blood release.
- **Relative Effort:** `L`

---

## 4. Recommendation & Deferred Scope

- **Recommended Direction:** **Option A (Harden, Vendor & Verify v1.0)** first as a crisp Sprint 02, immediately unlocking **Option B (`US-008` pass predictions & watchlist)** in Sprint 03.
  - *Why:* Your backend security and Blood unit tests are already remarkably strong, while the remaining weak spots are all **last-mile reliability, strict CSP/supply-chain hygiene, browser E2E proof, and doc drift**—every future direction benefits from fixing these once.
- **Explicitly Deferred:** Full Copernicus/MOSDAC live OAuth pipelines, multi-hour timelapse storage, and public-internet direct Blood TLS exposure (keep behind Vercel/reverse proxy).

---

## 5. Required Improvements Plan (Pending Direction Sign-Off)

| Priority | Improvement | Why Needed | Factory Owner | Verification Signal |
| :--- | :--- | :--- | :--- | :--- |
| `Now` | Reconcile `backlog.md`, `sprint-01.md`, spec/ADR links, and write `docs/agile/retros/sprint-01.md` | Reflects actual build and closes Sprint 01 cleanly | `scrum-master` | Zero stale `Ready`/`pending` items for shipped code |
| `Now` | Vendor `three@0.172.0` + `satellite.js@5.0.0` in `web/vendor/` and tighten CSP to `script-src 'self'` | Removes CDN runtime dependency, adds offline safety, closes CSP gap | `developer` + `code-security-reviewer` | Zero `cdn.jsdelivr.net` requests; CSP header has `script-src 'self'` |
| `Now` | Add `Dockerfile.vercel` build check & pin GitHub Actions to full 40-char commit SHAs | Prevents silent deploy breaks and tag-mutation supply-chain risk | `devops-cicd` | Green Docker build job + SHA-pinned `uses:` in `ci.yml` |
| `Next` | Add Playwright smoke & responsive E2E tests (desktop, mobile, satellite selection, layer swap, WebGL fallback) | Protects `web/` behavior beyond syntax checks | `qa-tester` | Green E2E job on CI using mocked/fixture backend responses |
| `Next` | Add `ETag`/`304`, lightweight rate limiting (for `HOST=0.0.0.0`), and upstream latency/error stats in `/api/health` | Cuts repeat bandwidth and mitigates abuse/cold-start load on Vercel | `architect-designer` + `developer` | `304` verified on repeat asset fetch; `/api/health` exposes sanitized counters |
| `Later` | Re-evaluate Blood single-threaded concurrency or add external edge/persistent cache when scaling to live EO/timelapse | Required before Option C (Copernicus/MOSDAC/timelapse) | `architect-designer` | Load test shows imagery fetch does not block `/api/health` or static files |

---

## 6. Open Decisions

- **Deployment target priority:** Is **Vercel Container Functions (`HOST=0.0.0.0`)** your primary public hosting target (justifying rate limits + cold-start caching), or mainly **local/self-hosted desktop (`127.0.0.1`)**?
- **Next product focus after hardening:** After Option A, do you prefer **Option B** (observer pass predictions, watchlist, swaths) or **Option C** (real Copernicus/MOSDAC imagery adapters & timelapse)?
- **Blood `0.0.26` runtime strategy:** Do you want to stay pure Blood `0.0.26` (even with `curl` transport & single-threaded loop) as a language showcase, or consider a thin caching reverse proxy in front?
