# Orbital Pulse

Real-time dark mission-control 3D Earth dashboard powered by **Blood `0.0.26`** (backend API, allowlisted HTTPS proxy/cache, SSE updates, static file server) and **zero-build ES modules** (**Three.js** WebGL globe + **satellite.js** SGP4 orbit propagation, with graceful offline Canvas2D fallback).

> **Pre-alpha Security Notice:** Blood `0.0.26` is pre-alpha software and its `http.tls` package is unaudited for production. Orbital Pulse binds strictly to `127.0.0.1:8080` by default and proxies upstream HTTPS through an explicitly allowlisted `/usr/bin/curl` transport (no shell interpolation, `--proto =https --tlsv1.2`, no blind redirects, `-K -` stdin config for secret-bearing URLs). Do **not** expose directly to the public internet without placing a hardened reverse proxy in front of it.

## Quick Start

```bash
# Optional: copy env template if adding NASA FIRMS / Copernicus / MOSDAC keys
cp .env.example .env

# Run canonical Blood checks
/Users/srijit.ghosh/.blood/bin/blood check
/Users/srijit.ghosh/.blood/bin/blood lint
/Users/srijit.ghosh/.blood/bin/blood test --show-output

# Build single native binary
/Users/srijit.ghosh/.blood/bin/blood build orbital_pulse.main -o ./bin/orbital-pulse

# Run server (opens at http://127.0.0.1:8080)
./bin/orbital-pulse
```

## Live Data Sources

### Zero-Key Public Feeds (Active Out of the Box)
- **CelesTrak** (`celestrak.org`): GP JSON orbital elements (`stations`, `weather`, `visual`, `starlink` capped at 300 by default)
- **NOAA SWPC** (`services.swpc.noaa.gov`): solar wind plasma, planetary K-index (`G0`–`G5`), GOES X-ray flux, alerts
- **NASA GIBS** (`gibs.earthdata.nasa.gov`): WMS 1.1.1 EPSG:4326 global composites (`true_color`, `infrared`, `night_lights`, `fire_thermal` overlay) cached every **30 minutes** with automatic UTC yesterday rollback
- **NOAA GOES-19 / GOES-18** (`cdn.star.nesdis.noaa.gov`): GeoColor and IR Band 13 full-disk previews
- **SatNOGS DB** (`db.satnogs.org`): active satellite transmitter metadata

### Optional Env-Key Adapters (Honest `unconfigured` State When Unset)
| Env Variable(s) | Provider | Status |
| :--- | :--- | :--- |
| `FIRMS_MAP_KEY` | NASA FIRMS Active Fires | Live CSV adapter when key is set; `status: "unconfigured"` when unset |
| `COPERNICUS_CLIENT_ID`, `COPERNICUS_CLIENT_SECRET` | Copernicus Data Space | Env detection & status (`configured_stub` / `unconfigured`) |
| `MOSDAC_USER`, `MOSDAC_PASS` | ISRO MOSDAC | Env detection & status (`configured_stub` / `unconfigured`) |

### Commercial Imagery Catalog (`paid_enterprise`)
Planet Labs, Maxar Intelligence, Capella Space, Umbra Space, GHGSat, and S-AIS Maritime are listed strictly as discovery metadata with official documentation links — never mocked as live telemetry.

## Configuration

| Variable | Default | Notes |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` | Loopback default; logs warning if non-loopback |
| `PORT` | `8080` | Integer `1..65535` |
| `EARTH_REFRESH_SECONDS` | `1800` | Clamped to `300..86400` |

## Upstream Transport Note

During Sprint 1 implementation in an offline sandbox, `blood pkg add http` was unavailable (no GitHub egress). Rather than adding fragile external dependencies, the server uses Blood's built-in `std.sys.Net` for HTTP/1.1 + `text/event-stream` (`sse_mode: "short_poll_event_stream"` so the single-threaded accept loop never stalls) and `/usr/bin/curl` via `std.sys.run_bytes` / `std.sys.spawn_stdin` (`upstream_transport: "curl_allowlisted"`). To experiment with Blood's `http` / `http.tls` package outside the sandbox, run `/Users/srijit.ghosh/.blood/bin/blood pkg add http http.tls`.

## Architecture & Docs
- Spec: [docs/agile/specs/US-001-orbital-pulse.md](docs/agile/specs/US-001-orbital-pulse.md)
- ADR: [docs/agile/adrs/ADR-0001-blood-threejs-architecture.md](docs/agile/adrs/ADR-0001-blood-threejs-architecture.md)
- Blood 0.0.26 standards: [AGENTS.md](AGENTS.md)

## Deploy to Vercel (Container Function)

This repo ships a multi-stage [`Dockerfile.vercel`](./Dockerfile.vercel) (Ubuntu 24.04, Clang 18, Blood `0.0.26`, non-root runtime user) that Vercel auto-detects as a **Container Function**:

1. Push `Dockerfile.vercel` and `.dockerignore` to `srijit1605/orbital-pulse`.
2. In the **Vercel Dashboard**, click **Add New → Project** and import `srijit1605/orbital-pulse`.
3. Under **Settings → Environment Variables**, set:
   - `PORT` = `8080` *(required so the non-root container runs without binding port 80)*
   - `HOST` = `0.0.0.0`
   - *(Optional)* `FIRMS_MAP_KEY`, `COPERNICUS_CLIENT_ID`, `COPERNICUS_CLIENT_SECRET`, `MOSDAC_USER`, `MOSDAC_PASS`
4. Click **Deploy** (or run `npm i -g vercel && vercel login && vercel --prod` from the repo root).

> **Notes:** Vercel Container Functions are stateless and scale to zero after idle periods (5 min in prod / 30 s in preview). All satellite feeds re-warm on demand, and every proxied image stays under Vercel's 4.5 MB Function response cap. Blood `0.0.26` is pre-alpha.
