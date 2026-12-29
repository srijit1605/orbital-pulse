# Orbital Pulse — Product Backlog

Last updated: 2026-12-29

## Product Goal

Deliver **Orbital Pulse**, a unified dark mission-control web application backed by a Blood `0.0.26` HTTP server that combines major live satellite telemetry and space weather feeds with a real-time 3D Earth globe refreshed every 30 minutes using the latest satellite imagery—without faking unavailable data or exposing open-proxy/secret risks.

## Prioritization & Status Legend

- **Priorities:** `P0` (MVP blocker / security / core loop), `P1` (Core v1 feature), `P2` (Post-MVP enhancement), `P3` (Nice-to-have)
- **Sizes:** `XS` (< 2h), `S` (half-day), `M` (1–2 days), `L` (3–5 days; consider splitting), `XL` (must split before sprint)
- **Statuses:** `Backlog`, `Ready`, `In Progress`, `In Review`, `Done`, `Blocked`
- **Design Gate:** Sprint 1 stories marked `Ready` have locked-in requirements and testable ACs; `developer` implementation MUST wait for the linked `architect-designer` spec/ADR to be approved.

## Backlog Summary

| ID | Title | Epic / Area | Priority | Size | Dependencies | Status | Sprint |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| US-001 | Blood HTTP server, static assets & allowlisted feed proxy/cache | Platform & Security | P0 | M | None | Ready | Sprint 01 |
| US-002 | CelesTrak GP/TLE orbital feed & 3D Earth satellite markers | Orbits & 3D Globe | P0 | M | US-001 | Ready | Sprint 01 |
| US-003 | 30-minute NASA GIBS & NOAA GOES-19/18 imagery refresh | Earth Imagery | P0 | M | US-001, US-002 | Ready | Sprint 01 |
| US-004 | NOAA SWPC space weather mission-control panel | Space Weather | P1 | S | US-001 | Ready | Sprint 01 |
| US-005 | SatNOGS DB transmitters, env-key adapters & commercial catalog | Feeds & Extensibility | P1 | M | US-001, US-002 | Ready | Sprint 01 |
| US-006 | SSE live event stream & feed health diagnostics | Observability & UX | P1 | S | US-001 | Ready | Sprint 01 |
| US-007 | Automated test suite & GitHub Actions CI quality gates | Quality & CI/CD | P0 | S | US-001 | Ready | Sprint 01 |
| US-008 | Ground station pass predictions & saved watchlist | Mission Planning | P2 | M | US-002, US-005 | Backlog | Future |

---

## US-001: Blood HTTP Server, Static Assets & Allowlisted Feed Proxy/Cache

- **Status:** Ready
- **Priority:** P0
- **Size:** M
- **Epic / Area:** Platform & Security
- **Dependencies:** None
- **Design Spec:** `docs/agile/specs/US-001-blood-server-proxy.md` (pending `architect-designer`)
- **ADR:** `docs/agile/adrs/ADR-0001-blood-http-and-upstream-tls.md` (pending `architect-designer`)
- **Test Plan:** `docs/agile/test-plans/US-001-blood-server-proxy.md`

### User Story

**As a** mission-control operator,
**I want** a local Blood `0.0.26` HTTP server that serves the web UI and proxies/caches approved satellite feeds behind a strict host allowlist,
**So that** the browser can safely load CORS-restricted telemetry and 30-minute satellite imagery without exposing secrets or creating an open proxy.

### Acceptance Criteria

- **AC-1 (Happy Path — Default Loopback Bind & Static Serving):**
  - **Given** the server is started with default configuration
  - **When** a client requests `/` or a valid asset under `web/` (e.g. `.js`, `.css`, `.html`, `.svg`, `.json`)
  - **Then** the server binds exclusively to `127.0.0.1` on the configured port, serves the asset with the correct `Content-Type`, and includes baseline security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, and a documented `Content-Security-Policy`).
- **AC-2 (Happy Path — Allowlisted Proxy & TTL Caching):**
  - **Given** an incoming proxy request targets a host and path prefix present in the compiled/configured allowlist (CelesTrak, NOAA SWPC, NASA GIBS, NOAA GOES-19/18, SatNOGS DB)
  - **When** the same resource is requested twice within its configured TTL
  - **Then** the first request fetches upstream over HTTPS with a timeout and caches the response with `fetched_at` and `ttl_seconds`; the second request returns the cached payload without hitting upstream and reports cache status (`hit` vs `miss`).
- **AC-3 (Validation / Error Path — Upstream Failure):**
  - **Given** an allowlisted upstream host times out, returns a non-2xx status, or exceeds the max response byte limit
  - **When** a client requests that feed endpoint
  - **Then** if a valid cached entry exists it is served with `status: "stale"` and an error summary; otherwise the endpoint returns a structured JSON error payload with `status: "error"` (zero fake data, no raw stack traces or internal paths).
- **AC-4 (Boundary / Security — SSRF & Path Traversal Rejection):**
  - **Given** a client requests a proxy URL outside the allowlist, using a non-HTTPS scheme, targeting loopback/private/link-local IPs, containing redirects to non-allowlisted hosts, or requests a static path containing `..`, encoded traversal (`%2e%2e`), or symlinks escaping `web/`
  - **When** the server evaluates the request
  - **Then** the server rejects it immediately with HTTP `403` or `400` without issuing any outbound request or reading outside `web/`.
- **AC-5 (Boundary / Config — Non-Loopback Warning & No Secrets):**
  - **Given** the operator explicitly overrides the bind host to a non-loopback address (e.g., `0.0.0.0`)
  - **When** the server starts
  - **Then** it logs a prominent startup warning referencing Blood `0.0.26` pre-alpha / unaudited TLS status and never logs env-key secret values.

### Out of Scope

- User authentication, multi-tenant RBAC, or public internet TLS termination (server is designed for local loopback execution behind an external reverse proxy if ever exposed).
- Persistent disk/database storage (in-memory cache with configurable bounds is sufficient for v1).
- Unrestricted/dynamic user-supplied proxy URLs.

### Notes / Subagent Handoffs

- **Architect:** Lock down outbound HTTPS strategy given Blood `0.0.26` pre-alpha / unaudited `tls` module, cache eviction policy, max response sizes (binary imagery vs JSON), and exact `host + path` allowlist. Use `std.SecureMap` for untrusted request keys if keyed dynamically.
- **Developer:** Follow Blood `0.0.26` rules from `AGENTS.md` (no imports, `//`/`///` only, `let` mutable, no `as`, effects/errors with `provide`, `@derive(std.Json)`).
- **QA:** Test path traversal (`../`, `%2e%2e%2f`, null bytes), SSRF bypass attempts (userinfo `@`, IP literals, uppercase hosts, redirect hops), TTL expiry boundaries, and max-body enforcement.
- **DevOps:** Document `ORBITAL_PULSE_HOST`, `ORBITAL_PULSE_PORT`, and feed timeout env vars in `.env.example`.

---

## US-002: CelesTrak GP/TLE Orbital Feed & 3D Earth Satellite Markers

- **Status:** Ready
- **Priority:** P0
- **Size:** M
- **Epic / Area:** Orbits & 3D Globe
- **Dependencies:** US-001
- **Design Spec:** `docs/agile/specs/US-002-celestrak-3d-globe.md` (pending `architect-designer`)
- **Test Plan:** `docs/agile/test-plans/US-002-celestrak-3d-globe.md`

### User Story

**As a** satellite tracker,
**I want** live CelesTrak GP/TLE orbital elements rendered on an interactive 3D Earth globe with continuous client-side orbital propagation,
**So that** I can visualize real satellite positions, ground tracks, and metadata in real time between backend refreshes.

### Acceptance Criteria

- **AC-1 (Happy Path — Normalized Orbital Feed):**
  - **Given** CelesTrak GP/TLE data is available via the allowlisted proxy
  - **When** the frontend requests `/api/orbits` (optionally filtered by curated group such as `stations`, `weather`, `active-subset`)
  - **Then** the Blood backend returns normalized JSON containing `status: "live" | "stale"`, `source: "celestrak"`, `fetched_at`, `ttl_seconds`, `count`, and bounded satellite records (`norad_id`, `name`, `group`, `tle_line1`, `tle_line2` or normalized GP elements).
- **AC-2 (Happy Path — 3D Globe & Smooth Propagation):**
  - **Given** valid orbital records are loaded in the zero-build ES module web UI
  - **When** the user views the 3D Earth globe (Three.js + `satellite.js`)
  - **Then** satellites animate smoothly along SGP4-propagated positions at 60 FPS target (bounded rendering budget) between backend TLE refreshes, with interactive orbit/zoom/pan controls and dark mission-control styling.
- **AC-3 (Happy Path — Inspect, Filter & Search):**
  - **Given** satellites are rendered on the globe
  - **When** the user filters by group, searches by name or NORAD ID, or clicks a satellite marker
  - **Then** the UI highlights the selected satellite, renders its orbital path/ground track, and opens a details panel showing NORAD ID, group, live lat/lon/altitude/velocity, and TLE epoch.
- **AC-4 (Validation / Error Path — Malformed or Missing TLE / Upstream Down):**
  - **Given** a record contains an invalid TLE/SGP4 propagation result, or CelesTrak returns an error with no cache
  - **When** the backend normalizes the feed or the frontend propagates positions
  - **Then** malformed individual records are skipped and counted without crashing valid records, and a full feed failure displays a clear error state with zero fabricated placeholder satellites.
- **AC-5 (Boundary — Catalog Size Cap & WebGL Fallback):**
  - **Given** an upstream group exceeds the configured record limit (e.g., mega-constellations) or WebGL is unavailable in the browser
  - **When** the feed loads or the page initializes
  - **Then** the backend enforces a documented max satellite cap and returns `truncated: true` with total count; if WebGL initialization fails, the UI shows an informative fallback status while keeping tabular/metadata panels usable.

### Out of Scope

- Full 20,000+ object debris cloud rendering simultaneously without clustering/LOD.
- Historical orbit playback or collision conjunction analysis.
- Backend-side SGP4 propagation per frame (propagation runs client-side in `satellite.js`).

### Notes / Subagent Handoffs

- **Architect:** Define curated CelesTrak groups, catalog cap, cache TTL (respecting CelesTrak's 2-hour/rate-limit guidance), normalized JSON schema, and Three.js / `satellite.js` vendoring vs SRI-pinned CDN decision.
- **Developer:** Ensure `web/` remains zero-build ES modules; avoid blocking the main thread on propagation.
- **QA:** Unit-test Blood TLE/GP parser against real-format fixtures, truncated lines, empty responses, and oversized group caps. Smoke-test Three.js scene lifecycle & selection behavior.

---

## US-003: 30-Minute NASA GIBS & NOAA GOES-19/18 Imagery Refresh

- **Status:** Ready
- **Priority:** P0
- **Size:** M
- **Epic / Area:** Earth Imagery
- **Dependencies:** US-001, US-002
- **Design Spec:** `docs/agile/specs/US-003-imagery-30min-refresh.md` (pending `architect-designer`)
- **Test Plan:** `docs/agile/test-plans/US-003-imagery-30min-refresh.md`

### User Story

**As a** mission-control operator,
**I want** the 3D Earth texture and geostationary weather preview to auto-refresh every 30 minutes from NASA GIBS and NOAA GOES-19/18 with switchable layers and a manual refresh control,
**So that** I always view up-to-date global cloud cover, infrared, night-lights, and disk/CONUS imagery with clear freshness timestamps.

### Acceptance Criteria

- **AC-1 (Happy Path — Layer Selection & Texture Wrapping):**
  - **Given** the 3D Earth globe is initialized
  - **When** the user switches between `True Color`, `Infrared`, and `Night Lights` layers (backed by allowlisted NASA GIBS WMTS/composite imagery)
  - **Then** the backend returns cached/proxied imagery with `X-Orbital-Fetched-At`, `X-Orbital-Cache-Status`, and layer metadata; the globe swaps its surface texture cleanly without recreating the WebGL scene or interrupting satellite animation.
- **AC-2 (Happy Path — GOES-19/18 GeoColor Preview):**
  - **Given** the imagery panel is open
  - **When** the user toggles between GOES-19/18 GeoColor full-disk, CONUS, and IR views
  - **Then** the UI loads the corresponding allowlisted NOAA GOES image through the Blood proxy with source attribution, timestamp, and cache status.
- **AC-3 (Happy Path — 30-Minute Auto-Refresh Countdown & Manual Refresh):**
  - **Given** imagery is loaded
  - **When** the page remains open
  - **Then** a live countdown timer ticks toward the next 30-minute (`1800s`) refresh cycle; at `00:00` (or when the user clicks the manual refresh button), fresh imagery is requested and the timer resets.
- **AC-4 (Validation / Error Path — Stale Preservation on Refresh Failure):**
  - **Given** a valid texture/image is already displayed and a subsequent refresh fails or times out
  - **When** the refresh completes with an error
  - **Then** the last-known-good texture stays visible, the UI displays a `stale` indicator with the last-updated timestamp and error reason, and the timer schedules a safe retry.
- **AC-5 (Boundary — Refresh Debounce & Non-Overlapping Requests):**
  - **Given** an imagery refresh request is already in flight or was triggered manually within the cooldown window
  - **When** the user repeatedly clicks manual refresh
  - **Then** duplicate upstream requests are coalesced/debounced and the button shows a loading/cooldown state so upstream servers are not hammered.

### Out of Scope

- Animated multi-hour satellite cloud-loop playback/timelapse.
- Full-resolution tile pyramid zooming down to street level (global composite + GOES preview snapshots only for v1).
- Client-side imagery compositing of raw Level-1B radiances.

### Notes / Subagent Handoffs

- **Architect:** Confirm exact NASA GIBS layer identifiers, equirectangular (`EPSG:4326`) projection compatibility with Three.js sphere UV mapping, actual upstream latency/availability (note daily composite lag vs near-real-time layers), and exact NOAA GOES-19/18 URLs and max byte sizes.
- **Developer:** Dispose old Three.js `Texture` objects on swap to prevent GPU memory leaks.
- **QA:** Test 30-minute timer logic (with controllable clock/fast-forward), manual refresh debounce, texture swap failure preserving prior image, and binary image proxy size caps.

---

## US-004: NOAA SWPC Space Weather Mission-Control Panel

- **Status:** Ready
- **Priority:** P1
- **Size:** S
- **Epic / Area:** Space Weather
- **Dependencies:** US-001
- **Design Spec:** `docs/agile/specs/US-004-noaa-swpc-panel.md` (pending `architect-designer`)
- **Test Plan:** `docs/agile/test-plans/US-004-noaa-swpc-panel.md`

### User Story

**As a** satellite operations analyst,
**I want** a live NOAA SWPC space weather panel displaying solar wind, planetary K-index, X-ray flare flux, and active alerts,
**So that** I can assess geomagnetic and radiation conditions affecting orbiting spacecraft alongside the 3D view.

### Acceptance Criteria

- **AC-1 (Happy Path — Normalized Space Weather Endpoint):**
  - **Given** NOAA SWPC JSON endpoints are reachable via the allowlisted proxy
  - **When** the UI requests `/api/space-weather`
  - **Then** the backend returns normalized JSON with `status: "live" | "stale"`, `fetched_at`, `ttl_seconds`, latest solar wind metrics (speed, density, `Bt`/`Bz`), planetary K-index (`Kp`), latest X-ray flux / flare class estimate, and active alerts list.
- **AC-2 (Happy Path — Mission-Control Panel Display):**
  - **Given** `/api/space-weather` returns valid data
  - **When** the user views the Space Weather panel
  - **Then** each metric renders with units, severity badge (e.g., quiet/active/storm thresholds), recent trend indicator/sparkline, active alert summaries, and last-updated timestamp.
- **AC-3 (Validation / Error Path — Partial Sub-Feed Failure):**
  - **Given** one NOAA SWPC sub-feed (e.g., alerts) fails or returns malformed JSON while solar wind and Kp succeed
  - **When** the backend normalizes `/api/space-weather`
  - **Then** healthy sub-feeds still render normally, the failed sub-feed explicitly reports `status: "error"` (never `0` or fabricated nominal values), and overall status reflects degraded state (`partial` / `stale`).
- **AC-4 (Boundary — Empty Alerts & Missing Numeric Nulls):**
  - **Given** NOAA SWPC emits `null` entries in time-series rows or zero active alerts
  - **When** the parser processes the array
  - **Then** null data rows are skipped safely when picking latest valid readings, and zero active alerts displays an explicit "No active alerts" state.

### Out of Scope

- Predictive ML geomagnetic storm forecasting.
- Push notifications, email, or SMS alert routing.
- Historical archive export beyond the recent window returned by SWPC.

### Notes / Subagent Handoffs

- **Architect:** Pin exact NOAA SWPC JSON endpoints (note array-of-arrays vs object-array shapes in SWPC APIs) and define TTLs (e.g., 1–5 min for live telemetry, 5 min for alerts).
- **QA:** Cover SWPC header-row array-of-arrays parsing, trailing null values, partial upstream failure, and empty alerts array.

---

## US-005: SatNOGS DB Transmitters, Env-Key Adapters & Commercial Catalog

- **Status:** Ready
- **Priority:** P1
- **Size:** M
- **Epic / Area:** Feeds & Extensibility
- **Dependencies:** US-001, US-002
- **Design Spec:** `docs/agile/specs/US-005-adapters-and-catalog.md` (pending `architect-designer`)
- **Test Plan:** `docs/agile/test-plans/US-005-adapters-and-catalog.md`

### User Story

**As a** power user extending Orbital Pulse,
**I want** live SatNOGS DB transmitter metadata per satellite, graceful env-key adapters for NASA FIRMS, Copernicus Data Space, and ISRO MOSDAC, and an honest catalog of commercial providers,
**So that** I can inspect real RF metadata and unlock optional feeds with API keys without seeing fake data for unconfigured or commercial sources.

### Acceptance Criteria

- **AC-1 (Happy Path — SatNOGS DB Transmitters):**
  - **Given** a user selects a satellite with a valid NORAD catalog ID
  - **When** the UI requests `/api/transmitters?norad_id=<id>`
  - **Then** the Blood backend validates that `norad_id` is a positive integer, fetches cached SatNOGS DB transmitter metadata via the allowlist, and displays frequency, mode, modulation, and alive/status flags (or "No transmitters listed" when empty).
- **AC-2 (Happy Path — Unconfigured Env-Key Adapters):**
  - **Given** `FIRMS_MAP_KEY`, `COPERNICUS_CLIENT_ID`/`COPERNICUS_CLIENT_SECRET`, or `MOSDAC_USER`/`MOSDAC_PASS` are unset or blank in the environment
  - **When** the UI queries `/api/adapters` or any individual adapter endpoint
  - **Then** the backend returns `status: "unconfigured"` with the required env var *names* (never values), setup instructions/docs URL, and zero fabricated telemetry rows.
- **AC-3 (Validation / Error Path — Configured Env-Key Adapter Auth/Upstream Error):**
  - **Given** env vars are set for an adapter (e.g., `FIRMS_MAP_KEY`)
  - **When** an upstream call fails authentication or times out
  - **Then** the backend returns `status: "error"` with a sanitized reason (e.g., `auth_failed`, `timeout`, `upstream_5xx`) and guarantees secret values/tokens are scrubbed from HTTP responses and logs.
- **AC-4 (Happy Path — Commercial Satellite Catalog):**
  - **Given** the user opens the Commercial Catalog section
  - **When** the UI queries `/api/catalog/commercial`
  - **Then** it lists Planet, Maxar, Capella, Umbra, GHGSat, and S-AIS with `status: "catalog_only"`, capability summary, and official documentation links—explicitly labeled as non-live reference links and never mocked as live feeds.
- **AC-5 (Boundary — Query Parameter Validation & Secret Hygiene):**
  - **Given** a client passes non-numeric, negative, or injection-style values to `norad_id`
  - **When** `/api/transmitters` handles the request
  - **Then** it rejects the request with HTTP `400` without issuing an upstream call. `.env.example` documents all optional env vars with empty placeholder values.

### Out of Scope

- Storing or accepting API keys through a web UI form or writing secrets to disk.
- Full Copernicus imagery downloading/processing pipelines or automated commercial tasking/checkout.
- SatNOGS ground-station waterfall image decoding or live demodulation.

### Notes / Subagent Handoffs

- **Architect:** Define common adapter status contract (`live`, `stale`, `unconfigured`, `error`, `catalog_only`), exact SatNOGS endpoint & caching per NORAD ID, and strict secret-redaction helper.
- **QA:** Verify all 3 env-key adapters across `unset`, `partial-set` (e.g., only `COPERNICUS_CLIENT_ID` set), `mocked-error`, and `mocked-live` cases, plus secret-leak assertions in responses/logs.
- **DevOps:** Add `FIRMS_MAP_KEY`, `COPERNICUS_CLIENT_ID`, `COPERNICUS_CLIENT_SECRET`, `MOSDAC_USER`, and `MOSDAC_PASS` as blank entries in `.env.example`.

---

## US-006: SSE Live Event Stream & Feed Health Diagnostics

- **Status:** Ready
- **Priority:** P1
- **Size:** S
- **Epic / Area:** Observability & UX
- **Dependencies:** US-001
- **Design Spec:** `docs/agile/specs/US-006-sse-and-health.md` (pending `architect-designer`)
- **Test Plan:** `docs/agile/test-plans/US-006-sse-and-health.md`

### User Story

**As a** mission-control operator,
**I want** a Server-Sent Events (SSE) live update stream and a feed health diagnostics drawer,
**So that** the dashboard updates automatically when feeds refresh and I can immediately see which feeds are live, stale, unconfigured, or failing.

### Acceptance Criteria

- **AC-1 (Happy Path — SSE Live Stream):**
  - **Given** the browser opens `/api/events`
  - **When** the server completes a feed refresh, imagery refresh tick, or periodic heartbeat
  - **Then** it emits properly framed `text/event-stream` events (`event`, `id`, `data` JSON) with `Cache-Control: no-cache`, and the UI updates feed timestamps/status indicators without manual page reloads.
- **AC-2 (Happy Path — Health & Diagnostics Endpoints + Drawer):**
  - **Given** the server is running
  - **When** a client queries `/api/health` or `/api/feeds/status` (or opens the Diagnostics drawer in the UI)
  - **Then** it displays server uptime/version plus per-feed status (`live`, `stale`, `unconfigured`, `error`, `catalog_only`), cache age, next refresh timestamp, last latency, and last sanitized error code.
- **AC-3 (Validation / Error Path — SSE Disconnect & Reconnect):**
  - **Given** the SSE connection drops or the server restarts
  - **When** the client detects disconnection
  - **Then** the UI transitions its connection badge to `reconnecting`, reconnects with bounded exponential backoff, falls back to polling `/api/feeds/status` until restored, and clears stale timers cleanly.
- **AC-4 (Boundary — Connection Limit & Safe Error Disclosure):**
  - **Given** concurrent SSE clients hit the configured maximum or an internal feed fails
  - **When** a new SSE client connects or `/api/health` is read
  - **Then** excess SSE connections receive HTTP `503` (preventing resource exhaustion), disconnected clients are cleaned up promptly, and health responses never leak secrets, tokens, or filesystem paths.

### Out of Scope

- Distributed pub/sub broker (Redis/NATS) across multiple backend instances.
- Prometheus/OpenTelemetry exporter (can be added in a future story).
- Persistent incident log database.

### Notes / Subagent Handoffs

- **Architect:** Verify how Blood `0.0.26` HTTP server supports streaming chunked/SSE responses and concurrent client teardown; specify fallback polling contract if Blood's HTTP loop is single-connection or buffered.
- **QA:** Test SSE wire-format framing (`event:\ndata:\n\n`), multi-line JSON safety, client cap enforcement, and health response redaction.

---

## US-007: Automated Test Suite & GitHub Actions CI Quality Gates

- **Status:** Ready
- **Priority:** P0
- **Size:** S
- **Epic / Area:** Quality & CI/CD
- **Dependencies:** US-001
- **Design Spec:** N/A (follows `AGENTS.md` and `testing-criteria` / `github-actions-cicd` skills)
- **Test Plan:** `docs/agile/test-plans/US-007-ci-and-tests.md`

### User Story

**As a** maintainer of Orbital Pulse,
**I want** automated Blood unit tests, frontend contract/syntax checks, and a GitHub Actions CI workflow enforcing check, lint, test, build, and security gates,
**So that** regressions, Blood compile breaks, or security issues cannot be merged silently.

### Acceptance Criteria

- **AC-1 (Happy Path — Pure Blood Logic Test Coverage):**
  - **Given** core pure Blood modules exist (allowlist/SSRF guard, path traversal guard, cache TTL/stale policy, JSON normalizers, env-key status mapper, SSE/HTTP builders)
  - **When** `blood test` runs locally or in CI
  - **Then** all happy, error, and boundary test cases pass targeting **>= 80% coverage** of pure Blood logic, with zero skipped/disabled assertions.
- **AC-2 (Happy Path — GitHub Actions CI Pipeline):**
  - **Given** a pull request or push targets the default branch
  - **When** `.github/workflows/ci.yml` executes
  - **Then** it runs `blood check`, `blood lint`, `blood test`, `blood build orbital_pulse.main -o ./bin/orbital-pulse`, frontend JS syntax/static checks for `web/`, and a secret/security scan—with pinned action versions/SHAs and least-privilege `permissions: contents: read`.
- **AC-3 (Validation / Error Path — Gate Enforcement):**
  - **Given** a test fails, `blood lint`/`blood check` reports an error, or a hardcoded secret pattern is introduced
  - **When** CI runs
  - **Then** the workflow fails non-zero and clearly identifies the failing job/step (no `continue-on-error: true` bypassing required gates).
- **AC-4 (Boundary — Pre-Alpha Toolchain Availability):**
  - **Given** Blood `0.0.26` is pre-alpha and may require a specific runner OS/arch or pinned release artifact
  - **When** CI documentation and workflow setup are authored
  - **Then** the workflow pins the exact Blood `0.0.26` version/checksum or documents the self-hosted/cached macOS runner requirement explicitly without silently substituting a different compiler.

### Out of Scope

- Automated production deployment or container registry publishing.
- Paid third-party SaaS SAST licenses.
- Live upstream network calls inside unit test CI jobs (tests must use deterministic local fixtures).

### Notes / Subagent Handoffs

- **QA:** Author test plans in `docs/agile/test-plans/` and verify `blood test` exercises happy, error, and boundary paths cleanly with `provide { ... }` handlers.
- **DevOps:** Verify whether Blood `0.0.26` has downloadable Linux/macOS CI artifacts or requires a macOS Apple Silicon runner/release tarball checksum. Include branch-protection recommendations in PR/summary.

---

## US-008: Ground Station Pass Predictions & Saved Watchlist *(Deferred)*

- **Status:** Backlog
- **Priority:** P2
- **Size:** M
- **Epic / Area:** Mission Planning
- **Dependencies:** US-002, US-005
- **Design Spec:** TBD
- **Test Plan:** TBD

### User Story

**As a** radio amateur or satellite observer,
**I want** to configure a local observer latitude/longitude and bookmark favorite satellites to see upcoming visible/overhead pass predictions,
**So that** I can track passes and coordinate listening using SatNOGS transmitter frequencies.

### Acceptance Criteria

- **AC-1 (Happy Path):**
  - **Given** the user enters a valid observer coordinate and bookmarks one or more satellites
  - **When** pass prediction is requested
  - **Then** the UI calculates and lists upcoming AOS, max elevation, and LOS times client-side and persists the watchlist in `localStorage` without sending coordinates to external servers.
- **AC-2 (Validation / Error Path):**
  - **Given** invalid lat/lon values (outside `[-90, 90]` / `[-180, 180]`)
  - **When** the user submits observer settings
  - **Then** the form shows inline validation errors and refuses to save invalid coordinates.
- **AC-3 (Boundary):**
  - **Given** `localStorage` is disabled or cleared
  - **When** the app loads
  - **Then** it operates normally in-memory without crashing.

### Out of Scope

- Server-side user accounts or cross-device sync.
- Automated antenna rotator control (rotctld/rigctld).
