# Orbital Pulse — Project Engineering Standards

## Tech Stack
- **Backend Language & Runtime:** Blood `0.0.26` (`/Users/srijit.ghosh/.blood/bin/blood`, Apple Silicon macOS)
- **Backend Architecture:** Blood HTTP server (`http` + `http.tls`, or clean Blood API server) serving JSON endpoints, CORS-safe proxy/cache for satellite imagery & telemetry, SSE live updates, and static web assets from `web/`
- **Frontend / 3D Globe:** Zero-build ES module web app (`web/`) using Three.js (WebGL 3D Earth) + `satellite.js` (client-side SGP4 animation between backend TLE refreshes) with dark mission-control styling
- **Live Data Sources (v1):**
  - Zero-key live: CelesTrak (GP/TLE orbits), NOAA SWPC (solar wind, K-index, X-ray flux, alerts), NASA GIBS (WMTS 30-min global composite texture), NOAA GOES-19/18 (GeoColor disk/CONUS & IR), SatNOGS DB (transmitter metadata)
  - Env-key adapters (graceful unconfigured state, never faked): NASA FIRMS (`FIRMS_MAP_KEY`), Copernicus Data Space (`COPERNICUS_CLIENT_ID`, `COPERNICUS_CLIENT_SECRET`), ISRO MOSDAC (`MOSDAC_USER`, `MOSDAC_PASS`)
  - Commercial catalog (info/links only, never mocked as live): Planet, Maxar, Capella, Umbra, GHGSat, S-AIS
- **CI/CD:** GitHub Actions (`.github/workflows/ci.yml`)

## Canonical Commands
*(Always invoke `/Users/srijit.ghosh/.blood/bin/blood` or ensure `$HOME/.blood/bin` is on `PATH`.)*
- **Check:** `blood check`
- **Test:** `blood test`
- **Lint:** `blood lint`
- **Build:** `blood build orbital_pulse.main -o ./bin/orbital-pulse`
- **Run:** `blood run`

## Blood `0.0.26` Hard Rules (Do / Don't)
- **No imports:** only `@prelude` items are bare; use full paths (`std.json.*`, `std.sys.*`, `std.text.*`, `std.bytes.*`).
- **Comments:** `//` and `///` only (no `/* */`).
- **Variables:** `let` is mutable by default (never write `let mut`).
- **Parameters:** borrow by default; annotate `mut` / `move` at both signature and call site.
- **Literals & Casts:** annotate integer literals when ambiguous (`5u64`); no `as` keyword (use `.to_u64()`, `.to_i64()`, `.to_u8()`).
- **Length:** `.len()` (method, not field).
- **Effects & Errors:** `fn f() -> T needs { S } fails { E }`; propagate with `?` / `??`; wire `provide { ... }` at roots (`main`, tests).
- **JSON & Maps:** use `@derive(std.Json)`; prefer `get_view` / `at_view` over cloning `get`; use `std.SecureMap` if handling untrusted keys.
- **Security Note:** Blood `0.0.26` is pre-alpha and its `tls` module is unaudited for production. Bind server to `127.0.0.1` by default, never hardcode secrets, never expose arbitrary URL open proxies (strict host allowlist on proxy endpoints!).

## Testing Criteria Overrides
- Pure Blood logic (cache TTLs, JSON parsing/normalization, allowlist validation, HTTP route builders, env-key status mapping): **>= 80% coverage / full happy + error + boundary tests** via `blood test`.
- Never fake live upstream satellite data when an API key is missing or upstream fails; return structured `status: "unconfigured" | "error"` payloads.
- Detailed Blood `0.0.26` reference: [.agents/skills/blood-lang/SKILL.md](.agents/skills/blood-lang/SKILL.md)
