# Sprint 01 Plan

- **Dates:** 2026-12-29 to 2027-01-12
- **Sprint Goal:** Deliver the end-to-end **Orbital Pulse** v1 MVP—a loopback-safe Blood `0.0.26` backend serving a zero-build Three.js/`satellite.js` 3D Earth mission-control UI with live CelesTrak orbits, 30-minute NASA GIBS & GOES-19/18 imagery refresh, NOAA SWPC space weather, SatNOGS + honest env-key/commercial adapters, SSE health diagnostics, and CI quality gates.
- **Status:** Planned

## Selected Stories

| ID | Title | Priority | Size | Status | Primary Owner(s) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| US-001 | Blood HTTP server, static assets & allowlisted feed proxy/cache | P0 | M | Ready | architect -> developer -> qa -> reviewer |
| US-007 | Automated test suite & GitHub Actions CI quality gates | P0 | S | Ready | qa -> devops -> developer -> reviewer |
| US-002 | CelesTrak GP/TLE orbital feed & 3D Earth satellite markers | P0 | M | Ready | architect -> developer -> qa -> reviewer |
| US-003 | 30-minute NASA GIBS & NOAA GOES-19/18 imagery refresh | P0 | M | Ready | architect -> developer -> qa -> reviewer |
| US-004 | NOAA SWPC space weather mission-control panel | P1 | S | Ready | architect -> developer -> qa -> reviewer |
| US-005 | SatNOGS DB transmitters, env-key adapters & commercial catalog | P1 | M | Ready | architect -> developer -> qa -> reviewer |
| US-006 | SSE live event stream & feed health diagnostics | P1 | S | Ready | architect -> developer -> qa -> reviewer |

*Deferred in backlog (not committed to Sprint 01):* `US-008` (Ground station pass predictions & saved watchlist, `P2`, `M`).

### Recommended Delivery Slices (to protect MVP scope)

1. **Slice A (Foundation & Gates):** `US-001` + `US-007` — secure server skeleton, allowlist/cache core, CI workflow, test harness.
2. **Slice B (Core 3D Globe Loop):** `US-002` + `US-003` — live CelesTrak orbits on 3D Earth + 30-minute NASA GIBS / GOES imagery refresh.
3. **Slice C (Telemetry, Adapters & Observability):** `US-004` + `US-005` + `US-006` — space weather panel, SatNOGS/env-key/commercial adapters, SSE & health drawer. *(If Blood `0.0.26` runtime constraints threaten sprint capacity, move `US-005` live env-key adapter network calls or SSE streaming fallback back to backlog explicitly rather than cutting corners on security or tests.)*

## Execution Breakdown

### Phase 0 — Architecture & Design Gate (runs first; unlocks `developer`)

- [ ] `architect-designer`: Produce ADR `docs/agile/adrs/ADR-0001-blood-http-and-upstream-tls.md` covering Blood `0.0.26` HTTP server architecture, outbound HTTPS/TLS fetch approach (given unaudited pre-alpha `tls`), SSE streaming capability vs polling fallback, and `web/` vendor vs SRI-pinned CDN strategy.
- [ ] `architect-designer`: Produce consolidated or per-story specs in `docs/agile/specs/` (`US-001`–`US-006`) locking down exact upstream URLs, `host + path` allowlist, cache TTLs, max byte limits, JSON schemas, env var names, and UI layout contracts.
- [ ] `scrum-master`: Confirm Design Gate is approved before releasing stories to `developer`.

### US-001: Blood HTTP Server, Static Assets & Allowlisted Feed Proxy/Cache

- [ ] `architect-designer`: Spec `docs/agile/specs/US-001-blood-server-proxy.md` + `ADR-0001` (allowlist rules, SSRF defenses, cache eviction, security headers, non-loopback warning).
- [ ] `developer`: Implement Blood HTTP server (`127.0.0.1` default), static `web/` handler with path-traversal protection, TTL in-memory cache, and allowlisted proxy with timeouts & byte caps.
- [ ] `qa-tester`: Write `docs/agile/test-plans/US-001-blood-server-proxy.md` and automated tests for allowlist/SSRF rejection, path traversal, cache hit/miss/stale, and upstream error payloads.
- [ ] `code-security-reviewer`: Read-only audit of proxy SSRF controls, redirect handling, header hygiene, static file serving, and Blood `0.0.26` memory/error handling.
- [ ] `devops-cicd`: Create `.env.example` with server host/port/timeout settings (no secrets).
- [ ] `scrum-master`: Verify DoD and update story status in `docs/agile/backlog.md`.

### US-002: CelesTrak GP/TLE Orbital Feed & 3D Earth Satellite Markers

- [ ] `architect-designer`: Spec `docs/agile/specs/US-002-celestrak-3d-globe.md` (curated CelesTrak groups, max satellite cap, cache TTL, normalized JSON schema, Three.js/`satellite.js` asset loading).
- [ ] `developer`: Implement Blood CelesTrak fetcher/normalizer (`/api/orbits`) and zero-build ES module Three.js globe with `satellite.js` SGP4 animation, group filter, search, click-to-inspect, orbit ring/ground track, and WebGL fallback.
- [ ] `qa-tester`: Write `docs/agile/test-plans/US-002-celestrak-3d-globe.md`, Blood unit tests for TLE/GP parsing & truncation/malformed-line handling, and frontend smoke/contract checks.
- [ ] `code-security-reviewer`: Review DOM XSS safety (escaping satellite names/metadata), CSP compatibility, and bounded catalog limits.
- [ ] `devops-cicd`: Ensure vendored/pinned frontend assets (if used) pass CI static checks.
- [ ] `scrum-master`: Verify DoD and update story status in `docs/agile/backlog.md`.

### US-003: 30-Minute NASA GIBS & NOAA GOES-19/18 Imagery Refresh

- [ ] `architect-designer`: Spec `docs/agile/specs/US-003-imagery-30min-refresh.md` (exact GIBS layer IDs, equirectangular projection, actual upstream cadence, GOES-19/18 disk/CONUS/IR URLs, byte caps, 30-min cache headers).
- [ ] `developer`: Implement binary imagery proxy/cache endpoints and frontend texture swapper (`True Color`, `Infrared`, `Night Lights`), GOES-19/18 preview panel, 30-minute countdown timer, debounced manual refresh, stale fallback, and GPU texture disposal.
- [ ] `qa-tester`: Write `docs/agile/test-plans/US-003-imagery-30min-refresh.md`, tests for 30-min TTL/countdown boundary logic, manual refresh debounce, stale-texture retention on error, and imagery byte caps.
- [ ] `code-security-reviewer`: Verify binary Content-Type allowlist, cache-key sanitization, and no unbounded memory caching of large images.
- [ ] `devops-cicd`: Verify CI runs imagery proxy unit tests using local fixtures (no live NASA/NOAA calls).
- [ ] `scrum-master`: Verify DoD and update story status in `docs/agile/backlog.md`.

### US-004: NOAA SWPC Space Weather Mission-Control Panel

- [ ] `architect-designer`: Spec `docs/agile/specs/US-004-noaa-swpc-panel.md` (exact SWPC endpoints, array-of-arrays parsing, TTLs, severity thresholds, partial-failure payload shape).
- [ ] `developer`: Implement Blood SWPC normalizer (`/api/space-weather`) and mission-control Space Weather panel with units, severity badges, sparkline/trends, alerts list, and honest degraded/error states.
- [ ] `qa-tester`: Write `docs/agile/test-plans/US-004-noaa-swpc-panel.md` and tests covering header rows, null entries, empty alerts, and partial sub-feed failures.
- [ ] `code-security-reviewer`: Verify safe rendering of alert text (no `innerHTML` injection) and no silent zero-filling of missing metrics.
- [ ] `devops-cicd`: N/A (covered by `US-007` CI gates).
- [ ] `scrum-master`: Verify DoD and update story status in `docs/agile/backlog.md`.

### US-005: SatNOGS DB Transmitters, Env-Key Adapters & Commercial Catalog

- [ ] `architect-designer`: Spec `docs/agile/specs/US-005-adapters-and-catalog.md` (shared adapter status contract, SatNOGS endpoint & TTL, FIRMS/Copernicus/MOSDAC auth expectations, secret-redaction rules, commercial catalog schema).
- [ ] `developer`: Implement `/api/transmitters`, `/api/adapters` (FIRMS, Copernicus, MOSDAC returning `unconfigured` when unset), `/api/catalog/commercial` (Planet, Maxar, Capella, Umbra, GHGSat, S-AIS), and corresponding UI panels/sections.
- [ ] `qa-tester`: Write `docs/agile/test-plans/US-005-adapters-and-catalog.md` and tests covering `norad_id` validation, unset/partial/error/live env-key states, secret redaction, and commercial `catalog_only` labeling.
- [ ] `code-security-reviewer`: Audit secret handling (`FIRMS_MAP_KEY`, `COPERNICUS_CLIENT_ID`, `COPERNICUS_CLIENT_SECRET`, `MOSDAC_USER`, `MOSDAC_PASS`), confirm zero hardcoded keys or fake live responses.
- [ ] `devops-cicd`: Document all optional adapter env vars in `.env.example` (blank values only) and ensure secret scanning covers them.
- [ ] `scrum-master`: Verify DoD and update story status in `docs/agile/backlog.md`.

### US-006: SSE Live Event Stream & Feed Health Diagnostics

- [ ] `architect-designer`: Spec `docs/agile/specs/US-006-sse-and-health.md` (SSE framing/events, client cap, disconnect cleanup, fallback polling contract, `/api/health` & `/api/feeds/status` schemas).
- [ ] `developer`: Implement `/api/events`, `/api/health`, `/api/feeds/status`, EventSource client with exponential backoff + polling fallback, and Diagnostics drawer.
- [ ] `qa-tester`: Write `docs/agile/test-plans/US-006-sse-and-health.md` and tests for SSE formatting, client-cap HTTP `503`, reconnect backoff, and health payload redaction.
- [ ] `code-security-reviewer`: Review DoS/connection-exhaustion bounds, `Cache-Control: no-cache`, and error/path non-disclosure.
- [ ] `devops-cicd`: Confirm health check contract is suitable for local smoke checks in CI/scripts.
- [ ] `scrum-master`: Verify DoD and update story status in `docs/agile/backlog.md`.

### US-007: Automated Test Suite & GitHub Actions CI Quality Gates

- [ ] `architect-designer`: Advise on Blood `0.0.26` module layout so pure logic is cleanly testable without live sockets.
- [ ] `developer`: Ensure `blood check`, `blood lint`, `blood test`, and `blood build orbital_pulse.main -o ./bin/orbital-pulse` succeed cleanly; expose pure functions for >= 80% coverage.
- [ ] `qa-tester`: Write `docs/agile/test-plans/US-007-ci-and-tests.md`, verify happy/error/boundary coverage target across pure Blood logic, and validate deterministic fixture usage.
- [ ] `code-security-reviewer`: Audit `.github/workflows/ci.yml` for pinned SHAs, least-privilege permissions, script injection risks, and absence of gate bypasses.
- [ ] `devops-cicd`: Author `.github/workflows/ci.yml` running check, lint, test, build, frontend JS syntax/static checks, and secret scanning; document Blood `0.0.26` runner/artifact pinning and branch protection recommendations.
- [ ] `scrum-master`: Verify DoD and update story status in `docs/agile/backlog.md`.

## Risks & Dependencies

| Risk / Dependency | Impact | Mitigation / Owner |
| :--- | :--- | :--- |
| **Blood `0.0.26` pre-alpha runtime & unaudited `tls`** | High | Bind to `127.0.0.1` by default, keep proxy strictly host-allowlisted, validate outbound HTTPS & SSE streaming capability first in `ADR-0001` (`architect-designer`). |
| **Sprint 1 scope load (4 `M` + 3 `S` stories)** | High | Execute in Slices A -> B -> C. If blocked by pre-alpha Blood quirks, keep Slices A & B intact and defer Slice C items (`US-005` live calls / SSE fallback) explicitly to Sprint 02. (`scrum-master`) |
| **Blood `0.0.26` availability in GitHub Actions runners** | Med | Verify whether macOS/Linux release tarballs exist with checksums, or document cached/self-hosted runner setup without silently skipping checks (`devops-cicd`). |
| **NASA GIBS cadence vs 30-min refresh expectation** | Med | Confirm true upstream latency/availability of chosen GIBS layers in `US-003` spec; display actual satellite capture timestamp separately from last local poll timestamp (`architect-designer`). |
| **CelesTrak rate limiting & large constellation payloads** | Med | Enforce curated groups, backend record cap, and respectful cache TTL (avoid aggressive polling) (`architect-designer` / `developer`). |
| **Frontend deps (`three`, `satellite.js`) CDN vs vendoring** | Med | Decide in `ADR-0001` between vendoring under `web/vendor/` (offline-safe, strict CSP) vs SRI-pinned CDN (`architect-designer` / `code-security-reviewer`). |
| **No live credentials for FIRMS / Copernicus / MOSDAC** | Low | Verify `unconfigured` and mocked error/live contract paths only in tests; live verification awaits user-supplied env keys (`qa-tester`). |

## Sprint Exit Checklist

- [ ] Every committed story meets DoD (ACs verified, `coding-standards` + `AGENTS.md`, `testing-criteria` >= 80% pure Blood logic, `code-security-reviewer` `APPROVE`/`APPROVE WITH NOTES`, CI green) or is explicitly moved back to `backlog.md` with reason
- [ ] `docs/agile/adrs/ADR-0001-blood-http-and-upstream-tls.md` and specs in `docs/agile/specs/` are updated and aligned with implemented behavior
- [ ] `.env.example` reflects all env vars with blank values only; zero secrets committed
- [ ] CI on default branch is green (or any Blood runner constraint explicitly approved by user)
- [ ] Retrospective written at `docs/agile/retros/sprint-01.md`
