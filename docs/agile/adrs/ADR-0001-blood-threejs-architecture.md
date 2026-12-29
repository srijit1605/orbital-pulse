# ADR-0001: Blood 0.0.26 Backend Proxy & Zero-Build Three.js 3D Globe Architecture

- **Status:** Accepted
- **Date:** 2026-12-29
- **Related Stories:** US-001

## Context

`orbital-pulse` is a local-first, live Earth and orbital mission-control dashboard that combines:

- Real-time orbital telemetry (CelesTrak GP/TLE JSON + SatNOGS DB transmitters)
- Live space-weather monitoring (NOAA SWPC solar wind, Kp index, X-ray flux, alerts)
- Periodic global Earth imagery (NASA GIBS composites every 30 minutes + NOAA GOES-19/18 Full Disk GeoColor/IR previews)
- Optional authenticated Earth-observation adapters (NASA FIRMS, Copernicus Data Space, ISRO MOSDAC) and a commercial imagery catalog (Planet, Maxar, Capella, Umbra, GHGSat, S-AIS)

Key technical constraints and requirements:

1. **Blood `0.0.26` backend requirement:** The project standardizes on Blood `0.0.26` (Apple Silicon macOS) for the backend runtime, pure-logic tests (`blood test`), linting (`blood lint`), and compiled binary output (`blood build`).
2. **Pre-alpha TLS caveat:** Blood `0.0.26` is pre-alpha and its `http.tls` package is explicitly unaudited for production security. Upstream public feeds (NASA GIBS, NOAA SWPC, NOAA GOES CDN, CelesTrak, SatNOGS, FIRMS) all require HTTPS (`TLS 1.2+`).
3. **Browser CORS & WebGL texture tainting:** Direct browser fetches to satellite imagery CDNs or telemetry APIs risk CORS rejections, inconsistent rate limits, leaking optional API keys (`FIRMS_MAP_KEY`), and tainted WebGL canvases in Three.js.
4. **Zero-build frontend preference:** Keeping `web/` as native ES modules avoids introducing a Node/npm bundler toolchain alongside Blood, reducing CI complexity and supply-chain surface.

## Options Considered

1. **Option A — Pure Frontend (Direct Browser Fetches + Static File Server)**
   - Pros: Minimal backend code; no proxy latency.
   - Cons: Breaks on upstream CORS policies (especially WebGL texture loading and API headers); cannot hold server-side env secrets (`FIRMS_MAP_KEY`, `COPERNICUS_CLIENT_*`, `MOSDAC_*`); no shared cache or rate-limit protection for 30-min Earth composites; underutilizes Blood backend architecture.

2. **Option B — Blood `0.0.26` Backend (`http` + `http.tls` with Safe `curl` Fallback) + Zero-Build Three.js / `satellite.js` Frontend**
   - Pros:
     - Clean separation of concerns: Blood handles routing, static file confinement, strict upstream host allowlisting, caching/TTL, stale-while-revalidate degradation, SSE fan-out, env-key status gating, and JSON normalization.
     - Zero-build ES module frontend renders a 60 FPS WebGL 3D Earth in Three.js and propagates SGP4 orbits smoothly between backend refreshes via `satellite.js`—no Node build step required.
     - Same-origin `/api/proxy/image` eliminates browser CORS failures and keeps API keys strictly server-side.
     - Full unit-testability of Blood domain logic (`security`, `cache`, `parsers`, `catalog`, `router`) via `blood test`.
   - Cons:
     - Blood `0.0.26` `http.tls` may exhibit pre-alpha TLS handshake, cipher, or dependency-resolution friction against real-world CDNs.
     - If falling back to an external `curl` binary via `std.sys.Process`, runtime requires system `curl` and careful argument-array handling (zero shell interpolation, no unrestricted redirects, stdin config for secret-bearing URLs).
     - Blood server defaults must remain localhost-bound (`127.0.0.1`) given pre-alpha HTTP/TLS maturity.

3. **Option C — Node.js / Python Backend Proxy + Bundled React/Vite Frontend**
   - Pros: Mature TLS stacks and ecosystem tooling.
   - Cons: Contradicts the locked-in Blood `0.0.26` stack decision; introduces two package managers/build toolchains and heavier maintenance overhead for a single-binary local dashboard.

## Decision

Adopt **Option B: Blood `0.0.26` HTTP Backend + Zero-Build Three.js / `satellite.js` Frontend**.

1. **Backend Responsibilities (Blood `0.0.26`):**
   - Bind to `127.0.0.1:8080` by default (configurable via `HOST` and `PORT`).
   - Serve API routes (`/api/*`), Server-Sent Events (`/api/stream`), strictly allowlisted image proxy/cache routes (`/api/proxy/image?layer=...`), and path-confined static files from `web/`.
   - Enforce bounded in-memory caches with explicit TTLs (e.g., 1800s for Earth imagery, 60–300s for space weather, 900s for CelesTrak GP elements, 3600s for SatNOGS DB) and stale-while-revalidate fallback on upstream failures.
   - Never expose arbitrary URL proxying; resolve every upstream URL from an immutable internal allowlist map keyed by validated IDs.
   - Return explicit `status: "unconfigured"` payloads when optional env keys are absent; never fabricate live data.

2. **Pre-Alpha `http.tls` Trade-off & Verified Fallback Plan:**
   - **Primary transport:** Test `http.tls` empirically against the allowlisted HTTPS upstream hosts during initial implementation (`blood pkg add http http.tls`).
   - **Fallback transport (if `http.tls` fails to build, grant capabilities, or handshake reliably with NASA/NOAA/CelesTrak TLS endpoints):** Encapsulate outbound fetches behind a single `upstream.blood` interface backed by `std.sys.Process.run` invoking `/usr/bin/curl` with:
     - **Strict argument array** (no `/bin/sh -c`, zero shell string interpolation).
     - **HTTPS-only protocol pin:** `--proto`, `=https`, `--tlsv1.2`.
     - **Explicit timeouts & size bounds:** `--connect-timeout`, `5`, `--max-time`, `15`, `--max-filesize`, `<limit>`.
     - **No blind redirects:** omit `-L` so a compromised/changed upstream cannot 302-redirect into an internal/non-allowlisted host (follow at most 2 redirects manually only after re-validating `Location` against the exact host allowlist, or fail cleanly).
     - **Secret hygiene for authenticated URLs (NASA FIRMS):** pass the URL via stdin (`--config -` or `-K -`) instead of CLI `argv` so `FIRMS_MAP_KEY` is never visible in local process listings (`ps`), and redact keys from all error strings and logs.
   - Whichever transport is active, record it accurately in `/api/health` (`"upstream_transport": "blood_http_tls" | "curl_allowlisted"`) and document honestly in `README.md`.

3. **Frontend Responsibilities (Zero-Build ES Modules in `web/`):**
   - Load Three.js and `satellite.js` via pinned local ESM vendor files (`web/vendor/`) as primary (offline-safe, strict `script-src 'self'` CSP), or pinned CDN ESM with explicit CSP allowlist if vendoring is deferred.
   - Fetch only same-origin `/api/*` endpoints and consume `/api/stream` SSE events.
   - Compute real-time satellite positions (ECI -> geodetic -> Three.js Cartesian) client-side using SGP4 between 15-minute CelesTrak backend refreshes.

## Consequences

- **Positive:**
  - Single Blood backend binary (`./bin/orbital-pulse`) serves API, SSE, imagery cache, and static UI on localhost with zero Node/bundler requirements.
  - Same-origin proxying eliminates browser CORS/WebGL canvas taint errors and protects optional API credentials.
  - Decoupled `upstream.blood` boundary isolates Blood `0.0.26` pre-alpha TLS risk to one module with a safe, testable fallback and zero changes to domain parsers or frontend contracts.
  - Strict localhost default (`127.0.0.1`) and host allowlisting reduce exposure from pre-alpha runtime bugs.
- **Trade-offs / Risks:**
  - **Pre-alpha security posture:** Blood `0.0.26` (`http` / `http.tls`) is unaudited. Do **not** expose `orbital-pulse` directly to the public internet without placing a hardened reverse proxy (e.g., Caddy/nginx) with TLS termination and auth in front of it.
  - **External binary dependency (fallback mode only):** If `curl` fallback is activated, CI and user environments must have `curl` available and outbound HTTPS egress permitted (unit tests remain fully offline via mocked/injected transport).
  - **In-memory cache volatility:** Restarting the server clears cached textures/telemetry and triggers fresh upstream fetches; acceptable for a v1 local dashboard.
  - **Memory footprint:** Caching up to 7–8 `2048×1024` JPEG/PNG images in memory (~2–15 MB total) is bounded and well within desktop limits; cache byte caps prevent unbounded growth.
- **Follow-up Actions:**
  - **developer:** Empirically validate `http` + `http.tls` in `package.blood` first; activate the `curl` argument-array fallback inside `src/upstream.blood` only if `http.tls` hits blocking build or TLS handshake issues, and document the active transport in `README.md`.
  - **qa-tester:** Verify allowlist enforcement, static path traversal denial, cache TTL/stale-while-revalidate state transitions, and zero secret leakage in unit/integration tests without requiring live internet access.
  - **devops-cicd:** Ensure `.github/workflows/ci.yml` installs Blood `0.0.26` (plus Clang 16+), runs `blood check`, `blood lint`, `blood test`, and `blood build`, and runs lightweight static checks on `web/` ES module syntax and forbidden secret patterns.
