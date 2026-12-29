# US-001 Technical Specification — Orbital Pulse Mission-Control Dashboard

- **Story ID:** US-001
- **Status:** Ready for Implementation
- **Related ADR:** [ADR-0001](../adrs/ADR-0001-blood-threejs-architecture.md)
- **Target Runtime:** Blood `0.0.26` (`127.0.0.1:8080` default) + Zero-Build ES Modules (Three.js + `satellite.js`)

## 1. Goal, Non-Goals & Acceptance Criteria Mapping

### Goal
Build `orbital-pulse`, a dark mission-control web dashboard backed by Blood `0.0.26` that displays a real-time WebGL 3D Earth with SGP4-propagated satellite constellations, live NOAA space weather, a 30-minute refreshed NASA GIBS global composite texture (with layer switcher and GOES-19/18 GeoColor full-disk previews), SatNOGS transmitter metadata, env-key-gated Earth-observation adapters, and a clearly labeled commercial imagery catalog.

### Non-Goals (v1)
- Public internet hosting, multi-tenant user accounts, or persistent database storage.
- Unrestricted HTTP/HTTPS proxy forwarding (arbitrary user-supplied URLs are forbidden).
- Fake/simulated live telemetry for unconfigured env-key providers or commercial enterprise providers.
- Full-resolution pan/zoom map slippy-tile viewer beyond equirectangular global textures (max zoom matrix `z=2`).
- Server-side image encoding/decoding/compositing (layer blending happens in Three.js WebGL shells).

### Acceptance Criteria Mapping
| AC | Requirement | Primary Component / Endpoint |
| :--- | :--- | :--- |
| AC-1 | Blood server starts on `HOST:PORT` (`127.0.0.1:8080` default) and reports health + transport | `src/main.blood`, `GET /api/health` |
| AC-2 | Zero-key live feeds fetch, normalize, cache, and degrade gracefully with `status`, `last_updated`, `error` | `GET /api/space-weather`, `/api/satellites?group=...`, `/api/satnogs/transmitters` |
| AC-3 | 3D Earth renders equirectangular global composite refreshed every `1800s` (30 min) with countdown, manual refresh, and layer switcher (`true_color`, `infrared`, `night_lights`, `fire_thermal`) + GOES-19/18 GeoColor previews | `GET /api/earth/config`, `GET /api/proxy/image?layer=...`, `web/globe.js` |
| AC-4 | Client animates CelesTrak GP/TLE objects smoothly between backend refreshes using SGP4 | `web/orbits.js` (`satellite.js`), `GET /api/satellites` |
| AC-5 | Env-key adapters (`FIRMS`, `Copernicus`, `MOSDAC`) report `status: "unconfigured"` when env vars are missing; never faked | `GET /api/wildfires`, `GET /api/feeds/status` |
| AC-6 | Commercial catalog (Planet, Maxar, Capella, Umbra, GHGSat, S-AIS) returns metadata/links tagged `paid_enterprise` | `GET /api/catalog` |
| AC-7 | Live SSE updates push heartbeat, refresh events, feed status, and space-weather alerts | `GET /api/stream`, `src/sse.blood` |
| AC-8 | Strict upstream host allowlist, static path-traversal confinement, bounded cache/timeouts, no hardcoded secrets | `src/security.blood`, `src/cache.blood`, `src/static_files.blood`, `src/upstream.blood` |

---

## 2. System Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser (Zero-Build ES Modules)"]
        UI["Mission-Control HUD\n(Top Bar, Left Rail, Right Drawer, Ticker)"]
        Globe["Three.js 3D Earth\n(Equirectangular Layers + Fire Overlay)"]
        SGP4["satellite.js SGP4 Loop\n(60 FPS Orbit Propagation)"]
        SSEClient["EventSource\n(/api/stream)"]
    end

    subgraph Backend["Blood 0.0.26 Server (127.0.0.1:8080)"]
        Static["Static File Handler\n(Confined to web/)"]
        Router["HTTP Router\n(/api/* Validation)"]
        Sec["Security & Allowlist\n(Fixed Host/URL Map)"]
        Cache["Bounded TTL Cache\n(Stale-While-Revalidate)"]
        SSEHub["SSE Event Hub\n(Periodic Refresh Events)"]
        Upstream["Upstream Fetcher\n(http.tls or Allowlisted curl)"]
    end

    subgraph Public["Zero-Key Public Upstreams (HTTPS)"]
        CT["celestrak.org\n(GP JSON)"]
        SWPC["services.swpc.noaa.gov\n(SWPC Space Weather)"]
        GIBS["gibs.earthdata.nasa.gov\n(WMS/WMTS Earth Layers)"]
        GOES["cdn.star.nesdis.noaa.gov\n(GOES-19/18 Full Disk)"]
        SatNOGS["db.satnogs.org\n(Transmitters)"]
    end

    subgraph Optional["Env-Key Optional Upstreams"]
        FIRMS["firms.modaps.eosdis.nasa.gov\n(FIRMS_MAP_KEY)"]
        CDSE["*.dataspace.copernicus.eu\n(COPERNICUS_CLIENT_*)"]
        MOSDAC["mosdac.gov.in\n(MOSDAC_USER/PASS)"]
    end

    UI --> Router
    Globe -->|"Same-origin textures"| Router
    SGP4 -->|"GP/TLE JSON"| Router
    SSEClient <--> SSEHub
    UI --> Static

    Router --> Cache
    Router --> Sec
    Cache --> Upstream
    SSEHub --> Cache
    Upstream --> Sec
    Sec --> CT
    Sec --> SWPC
    Sec --> GIBS
    Sec --> GOES
    Sec --> SatNOGS
    Sec -.->|"Only if key set"| FIRMS
    Sec -.->|"Only if configured"| CDSE
    Sec -.->|"Only if configured"| MOSDAC
```

---

## 3. Repository & Exact File Layout

```text
orbital-pulse/
├── package.blood                           # Blood 0.0.26 manifest (caps, deps, Grants)
├── .env.example                            # Documented optional env vars (no real keys)
├── .gitignore
├── README.md                               # Setup, run, env vars, pre-alpha TLS disclaimer
├── src/
│   ├── main.blood                          # Entrypoint: load config, init cache/SSE, bind server
│   ├── config.blood                        # Env var parsing (HOST, PORT, optional API keys)
│   ├── models.blood                        # @derive(std.Json) structs for API responses
│   ├── security.blood                      # Host/layer/group allowlists, path confinement, redaction
│   ├── cache.blood                         # Bounded TTL cache + stale-while-revalidate state machine
│   ├── upstream.blood                      # HTTP/TLS transport (http.tls primary; allowlisted curl fallback)
│   ├── feeds.blood                         # Fetch + normalize CelesTrak, SWPC, SatNOGS, FIRMS, GIBS/GOES
│   ├── catalog.blood                       # Static commercial catalog (paid_enterprise) + EO adapter metadata
│   ├── sse.blood                           # SSE frame formatter, heartbeat & broadcast event types
│   ├── static_files.blood                  # Safe static asset loader & MIME map for web/
│   └── router.blood                        # Route dispatch, query validation, CORS/security headers
├── web/
│   ├── index.html                          # Mission-control shell & strict CSP meta/headers
│   ├── styles.css                          # Dark HUD design system (glass panels, mono readouts, responsive)
│   ├── app.js                              # Bootstrap, polling timers, 30-min countdown, SSE wiring
│   ├── api.js                              # Typed fetch wrappers for /api/* with error handling
│   ├── globe.js                            # Three.js Earth, atmosphere glow, layer shells, GOES preview
│   ├── orbits.js                           # satellite.js SGP4 propagator, instanced/points rendering, picking
│   ├── ui.js                               # Collapsible rails, telemetry drawer, ticker, stale/error badges
│   └── vendor/                             # Pinned ESM libs (or omit if using pinned CDN + CSP)
│       ├── three.module.min.js             # e.g., three@0.172.0
│       ├── OrbitControls.js
│       └── satellite.min.js                # e.g., satellite.js@5.0.0
├── tests/
│   ├── security_test.blood                 # Allowlist, traversal, URL/group/layer validation, redaction
│   ├── cache_test.blood                    # TTL expiry, stale-while-revalidate, byte cap eviction
│   ├── parsers_test.blood                  # CelesTrak, SWPC, SatNOGS, FIRMS CSV normalization & bad payloads
│   ├── catalog_test.blood                  # Commercial catalog labels & env-key unconfigured states
│   └── router_test.blood                   # Route status codes, error envelopes, SSE framing, MIME types
├── docs/agile/
│   ├── adrs/ADR-0001-blood-threejs-architecture.md
│   └── specs/US-001-orbital-pulse.md
└── .github/workflows/
    └── ci.yml                              # blood check, lint, test, build + web/static security checks
```

> **Blood `0.0.26` layering rule:** Pure logic (`security`, `cache`, `catalog`, `models`, parser functions in `feeds`, frame formatting in `sse`) MUST stay free of direct network/clock side effects (pass `now_epoch_s: u64` and injected fetcher closures/traits where practical) so `blood test` runs 100% offline and deterministically.

---

## 4. Configuration & Environment Variables

| Variable | Default | Required | Notes |
| :--- | :--- | :--- | :--- |
| `HOST` | `127.0.0.1` | No | Keep localhost by default (pre-alpha Blood HTTP/TLS). Warn in startup log if non-loopback. |
| `PORT` | `8080` | No | Valid integer `1024..65535` (or `1..65535` if privileged); reject invalid values cleanly. |
| `EARTH_REFRESH_SECONDS` | `1800` | No | Clamped to `300..86400` (default 30 min). |
| `FIRMS_MAP_KEY` | unset | No | Enables live `GET /api/wildfires` via NASA FIRMS. Never returned in responses or logged. |
| `COPERNICUS_CLIENT_ID` | unset | No | Paired with secret for Copernicus Data Space adapter status. |
| `COPERNICUS_CLIENT_SECRET` | unset | No | Never returned or logged. |
| `MOSDAC_USER` | unset | No | Paired with password for ISRO MOSDAC adapter status. |
| `MOSDAC_PASS` | unset | No | Never returned or logged. |

---

## 5. Complete HTTP API Contract

All JSON endpoints return `Content-Type: application/json; charset=utf-8` and `Cache-Control: no-store` (except `/api/proxy/image` which sets `Cache-Control: public, max-age=<remaining_ttl>`).

### Standard Feed Envelope & Status Values
Every live-feed payload includes top-level metadata:
- `status`: `"ok" | "stale" | "degraded" | "unconfigured" | "error"`
  - `"ok"` — fresh data fetched within TTL
  - `"stale"` — upstream failed; serving last known good cached payload
  - `"degraded"` — partial sub-feed failure (e.g., SWPC K-index ok, X-ray failed)
  - `"unconfigured"` — required env key(s) absent; `data` is empty/null, never faked
  - `"error"` — no cached data available and upstream failed
- `last_updated`: ISO-8601 UTC string (`"2026-12-29T16:30:00Z"`) or `null`
- `cache_ttl_seconds`: integer
- `source`: short attribution name (e.g., `"celestrak"`, `"noaa_swpc"`)
- `error`: `null` or sanitized human-readable message (no API keys, tokens, or raw upstream URLs containing secrets)

### Standard Error Envelope (`4xx` / `5xx`)
```json
{
  "error": {
    "code": "INVALID_PARAMETER",
    "message": "Unsupported satellite group. Allowed: stations, weather, visual, starlink."
  }
}
```
Common error codes: `INVALID_PARAMETER` (`400`), `NOT_FOUND` (`404`), `METHOD_NOT_ALLOWED` (`405`), `UNSUPPORTED_LAYER` (`400`), `PAYLOAD_TOO_LARGE` (`502`), `UPSTREAM_TIMEOUT` (`504`), `UPSTREAM_ERROR` (`502`), `INTERNAL_ERROR` (`500`).

---

### 5.1 `GET /api/health`
- **200 OK:**
```json
{
  "status": "ok",
  "service": "orbital-pulse",
  "version": "0.1.0",
  "runtime": "blood-0.0.26",
  "upstream_transport": "blood_http_tls",
  "bind": "127.0.0.1:8080",
  "uptime_seconds": 142,
  "now_utc": "2026-12-29T16:30:00Z",
  "earth_refresh_seconds": 1800,
  "cache_entries": 6,
  "cache_bytes": 2481920,
  "security_note": "Pre-alpha Blood runtime; intended for localhost/dev use behind a hardened proxy for public exposure."
}
```
`upstream_transport` is `"blood_http_tls"` or `"curl_allowlisted"`.

---

### 5.2 `GET /api/feeds/status`
Returns unified status across **all** zero-key feeds and env-key adapters.
- **200 OK:**
```json
{
  "now_utc": "2026-12-29T16:30:00Z",
  "feeds": [
    {
      "id": "celestrak_stations",
      "name": "CelesTrak Space Stations",
      "tier": "zero_key",
      "status": "ok",
      "configured": true,
      "last_updated": "2026-12-29T16:20:00Z",
      "next_refresh_utc": "2026-12-29T16:35:00Z",
      "ttl_seconds": 900,
      "item_count": 26,
      "error": null
    },
    {
      "id": "nasa_firms",
      "name": "NASA FIRMS Active Fires",
      "tier": "env_key",
      "required_env": ["FIRMS_MAP_KEY"],
      "status": "unconfigured",
      "configured": false,
      "last_updated": null,
      "next_refresh_utc": null,
      "ttl_seconds": 1800,
      "item_count": 0,
      "error": "Missing FIRMS_MAP_KEY environment variable."
    },
    {
      "id": "copernicus_cdse",
      "name": "Copernicus Data Space",
      "tier": "env_key",
      "required_env": ["COPERNICUS_CLIENT_ID", "COPERNICUS_CLIENT_SECRET"],
      "status": "unconfigured",
      "configured": false,
      "last_updated": null,
      "next_refresh_utc": null,
      "ttl_seconds": 3600,
      "item_count": 0,
      "error": "Missing COPERNICUS_CLIENT_ID / COPERNICUS_CLIENT_SECRET."
    },
    {
      "id": "isro_mosdac",
      "name": "ISRO MOSDAC",
      "tier": "env_key",
      "required_env": ["MOSDAC_USER", "MOSDAC_PASS"],
      "status": "unconfigured",
      "configured": false,
      "last_updated": null,
      "next_refresh_utc": null,
      "ttl_seconds": 3600,
      "item_count": 0,
      "error": "Missing MOSDAC_USER / MOSDAC_PASS."
    }
  ]
}
```
*(Includes entries for `celestrak_stations`, `celestrak_weather`, `celestrak_visual`, `celestrak_starlink`, `noaa_swpc`, `nasa_gibs`, `noaa_goes`, `satnogs_db`, `nasa_firms`, `copernicus_cdse`, `isro_mosdac`.)*

---

### 5.3 `GET /api/space-weather`
Aggregates NOAA SWPC zero-key feeds (TTL: `120s`, alerts `60s`).
- Upstream endpoints (all on `services.swpc.noaa.gov`):
  - Solar wind plasma: `/products/solar-wind/plasma-2-hour.json` (fallback check `/products/solar-wind/plasma-5-minute.json` if needed; normalize latest non-null row)
  - Planetary K-index: `/products/noaa-planetary-k-index.json`
  - GOES X-ray flux (6h): `/json/goes/primary/xrays-6-hour.json`
  - Alerts: `/products/alerts.json` (capped to newest 15 alerts)
- **200 OK:**
```json
{
  "status": "ok",
  "source": "noaa_swpc",
  "last_updated": "2026-12-29T16:29:00Z",
  "cache_ttl_seconds": 120,
  "error": null,
  "solar_wind": {
    "time_tag": "2026-12-29T16:28:00Z",
    "density_p_cm3": 4.2,
    "speed_km_s": 438.5,
    "temperature_k": 112000.0
  },
  "kp_index": {
    "time_tag": "2026-12-29T15:00:00Z",
    "kp": 2.67,
    "scale": "G0",
    "series": [
      { "time_tag": "2026-12-29T09:00:00Z", "kp": 2.0 }
    ]
  },
  "xray_flux": {
    "time_tag": "2026-12-29T16:27:00Z",
    "flux_wm2": 4.1e-7,
    "flare_class": "A4.1",
    "energy_band": "0.1-0.8nm"
  },
  "alerts": [
    {
      "product_id": "K04W",
      "issue_datetime": "2026-12-29T14:12:00Z",
      "severity": "warning",
      "summary": "Geomagnetic K-index of 4 expected"
    }
  ],
  "subfeed_errors": {}
}
```
- Note: On partial failure, return `200` with `status: "degraded"`, populate available fields, set missing object to `null`, and record sanitized error under `subfeed_errors.<name>`. Return `502` only if all sub-feeds fail with no cached data.

---

### 5.4 `GET /api/satellites?group=<group>&limit=<n>`
- **Query validation:**
  - `group` (required, default `stations` if omitted): allowlist `stations | weather | visual | starlink` (else `400 INVALID_PARAMETER`).
  - `limit` (optional): integer `1..500`. Default caps: `stations=100`, `weather=150`, `visual=150`, `starlink=300` (prevents overloading browser SGP4 loop and Blood memory).
- **Upstream:** `https://celestrak.org/NORAD/elements/gp.php?GROUP={group}&FORMAT=json` (TTL: `900s` / 15 min).
- **200 OK:**
```json
{
  "status": "ok",
  "source": "celestrak",
  "group": "stations",
  "last_updated": "2026-12-29T16:20:00Z",
  "cache_ttl_seconds": 900,
  "total_available": 26,
  "returned_count": 26,
  "truncated": false,
  "error": null,
  "satellites": [
    {
      "norad_cat_id": 25544,
      "object_name": "ISS (ZARYA)",
      "object_id": "1998-067A",
      "epoch": "2026-12-29T12:14:22.419200",
      "mean_motion": 15.49815,
      "eccentricity": 0.00067,
      "inclination": 51.6416,
      "ra_of_asc_node": 212.4012,
      "arg_of_pericenter": 130.112,
      "mean_anomaly": 312.501,
      "bstar": 0.00012,
      "mean_motion_dot": 0.00009,
      "mean_motion_ddot": 0.0,
      "rev_at_epoch": 48912,
      "element_set_no": 999,
      "ephemeris_type": 0,
      "classification_type": "U"
    }
  ]
}
```
*(Fields match CelesTrak GP JSON directly so `satellite.js` `json2satrec(sat)` can consume them without lossy TLE string reconstruction!)*

---

### 5.5 `GET /api/satnogs/transmitters?norad_cat_id=<id>&alive=<bool>&limit=<n>`
- **Query validation:**
  - `norad_cat_id` (optional): positive integer `1..999999`.
  - `alive` (optional): `"true" | "false"` (default `"true"`).
  - `limit` (optional): integer `1..100` (default `50`).
- **Upstream:** `https://db.satnogs.org/api/transmitters/?format=json` (TTL: `3600s`; filtered in-memory from cached snapshot or allowlisted `satellite=<norad_cat_id>` param, keeping upstream traffic minimal).
- **200 OK:**
```json
{
  "status": "ok",
  "source": "satnogs_db",
  "last_updated": "2026-12-29T16:00:00Z",
  "cache_ttl_seconds": 3600,
  "returned_count": 2,
  "error": null,
  "transmitters": [
    {
      "uuid": "example-uuid",
      "norad_cat_id": 25544,
      "description": "Mode V/U FM Voice Repeater",
      "alive": true,
      "type": "Transceiver",
      "downlink_low_hz": 437800000,
      "downlink_high_hz": 437800000,
      "uplink_low_hz": 145990000,
      "mode": "FM",
      "baud": null,
      "status": "active"
    }
  ]
}
```

---

### 5.6 `GET /api/wildfires?region=<region>&limit=<n>`
- **Env-key gated:** Requires `FIRMS_MAP_KEY`.
- **When unset (`200 OK` — NOT `500`, clean unconfigured contract):**
```json
{
  "status": "unconfigured",
  "source": "nasa_firms",
  "last_updated": null,
  "cache_ttl_seconds": 1800,
  "required_env": ["FIRMS_MAP_KEY"],
  "error": "NASA FIRMS requires FIRMS_MAP_KEY. Set the env var and restart, or use the GIBS fire_thermal imagery overlay.",
  "hotspots": []
}
```
- **When configured:**
  - `region` allowlist: `world | north_america | europe | asia | south_america | africa | oceania` (mapped internally to fixed bbox strings).
  - `limit`: `1..500` (default `250`).
  - Fetches NASA FIRMS CSV (`VIIRS_SNPP_NRT`, last `1` day) via allowlisted `firms.modaps.eosdis.nasa.gov` (TTL: `1800s`).
  - Returns `status: "ok"` (or `"stale"`/`"error"`) with `hotspots: [{ "lat": ..., "lon": ..., "brightness": ..., "frp": ..., "confidence": "nominal", "acq_date": "2026-12-29", "acq_time": "1415", "satellite": "N" }]`.
  - Redacts `FIRMS_MAP_KEY` from every error message, header, and log line.

---

### 5.7 `GET /api/earth/config`
Provides layer metadata, 30-minute refresh schedule, GOES preview URLs (via same-origin proxy), and data-vintage disclosure.
- **200 OK:**
```json
{
  "refresh_interval_seconds": 1800,
  "last_refresh_utc": "2026-12-29T16:00:00Z",
  "next_refresh_utc": "2026-12-29T16:30:00Z",
  "imagery_date_utc": "2026-12-29",
  "vintage_note": "NASA GIBS global polar composites update rolling daily; GOES-19/18 Full Disk images update ~every 10 min. Backend refreshes cache every 30 min.",
  "layers": [
    {
      "id": "true_color",
      "label": "True Color",
      "kind": "base",
      "proxy_url": "/api/proxy/image?layer=true_color",
      "attribution": "NASA EOSDIS GIBS (VIIRS SNPP / MODIS Terra)",
      "update_cadence": "daily rolling",
      "transparent": false
    },
    {
      "id": "infrared",
      "label": "Infrared (Thermal)",
      "kind": "base",
      "proxy_url": "/api/proxy/image?layer=infrared",
      "attribution": "NASA EOSDIS GIBS (MODIS Brightness Temp)",
      "update_cadence": "daily rolling",
      "transparent": false
    },
    {
      "id": "night_lights",
      "label": "Night Lights",
      "kind": "base",
      "proxy_url": "/api/proxy/image?layer=night_lights",
      "attribution": "NASA EOSDIS GIBS (VIIRS Black Marble)",
      "update_cadence": "composite",
      "transparent": false
    },
    {
      "id": "fire_thermal",
      "label": "Fire Thermal Overlay",
      "kind": "overlay",
      "proxy_url": "/api/proxy/image?layer=fire_thermal",
      "attribution": "NASA EOSDIS GIBS (MODIS Thermal Anomalies)",
      "update_cadence": "daily rolling",
      "transparent": true
    }
  ],
  "goes_previews": [
    {
      "id": "goes19_geocolor",
      "label": "GOES-19 East GeoColor",
      "proxy_url": "/api/proxy/image?layer=goes19_geocolor",
      "attribution": "NOAA/NESDIS STAR",
      "update_cadence": "~10 min"
    },
    {
      "id": "goes18_geocolor",
      "label": "GOES-18 West GeoColor",
      "proxy_url": "/api/proxy/image?layer=goes18_geocolor",
      "attribution": "NOAA/NESDIS STAR",
      "update_cadence": "~10 min"
    },
    {
      "id": "goes19_ir",
      "label": "GOES-19 East IR Band 13",
      "proxy_url": "/api/proxy/image?layer=goes19_ir",
      "attribution": "NOAA/NESDIS STAR",
      "update_cadence": "~10 min"
    }
  ]
}
```

---

### 5.8 `GET /api/proxy/image?layer=<layer_id>&refresh=<0|1>`
Strict allowlisted image proxy + 30-min cache (`TTL = EARTH_REFRESH_SECONDS`, default `1800s`). **Never accepts a `url` parameter.**
- **Allowlisted `layer` IDs:**
  - `true_color`
  - `infrared`
  - `night_lights`
  - `fire_thermal`
  - `goes19_geocolor`
  - `goes18_geocolor`
  - `goes19_ir`
  - Any other value -> `400 UNSUPPORTED_LAYER`.
- **Manual refresh:** `?refresh=1` forces re-fetch **only** if cached entry age >= `60s` (cooldown guard against hammering upstream).
- **Response headers:**
  - `Content-Type`: strictly `image/jpeg` or `image/png` (verified against expected layer format + magic bytes `FF D8 FF` / `89 50 4E 47`)
  - `X-Orbital-Cache`: `hit | miss | stale | refreshed`
  - `X-Orbital-Date`: `YYYY-MM-DD` (for GIBS daily layers)
  - `X-Orbital-Last-Updated`: ISO-8601 UTC timestamp
  - `X-Content-Type-Options`: `nosniff`
  - `Cache-Control`: `public, max-age=<remaining_ttl>` (or `no-store` when `stale`)
- **Upstream failure:** Serve cached image with `X-Orbital-Cache: stale` if present; otherwise return `502 UPSTREAM_ERROR` JSON error envelope (frontend falls back to procedural dark-blue bathymetry canvas texture and displays an honest `DEGRADED` badge).

---

### 5.9 `GET /api/catalog`
Static metadata & official documentation links only. Never mocked as live telemetry.
- **200 OK:**
```json
{
  "commercial_providers": [
    {
      "id": "planet",
      "name": "Planet Labs",
      "access_tier": "paid_enterprise",
      "category": "optical_imagery",
      "resolution_summary": "3m daily PlanetScope / 50cm SkySat",
      "live_in_app": false,
      "docs_url": "https://developers.planet.com/"
    },
    {
      "id": "maxar",
      "name": "Maxar Intelligence",
      "access_tier": "paid_enterprise",
      "category": "optical_imagery",
      "resolution_summary": "30cm WorldView Legion tasking & archive",
      "live_in_app": false,
      "docs_url": "https://developers.maxar.com/"
    },
    {
      "id": "capella",
      "name": "Capella Space",
      "access_tier": "paid_enterprise",
      "category": "sar_radar",
      "resolution_summary": "All-weather X-band SAR (<0.5m spotlight)",
      "live_in_app": false,
      "docs_url": "https://docs.capellaspace.com/"
    },
    {
      "id": "umbra",
      "name": "Umbra Space",
      "access_tier": "paid_enterprise",
      "category": "sar_radar",
      "resolution_summary": "Sub-25cm commercial X-band SAR & Open Data STAC",
      "live_in_app": false,
      "docs_url": "https://docs.canopy.umbra.space/"
    },
    {
      "id": "ghgsat",
      "name": "GHGSat",
      "access_tier": "paid_enterprise",
      "category": "emissions_monitoring",
      "resolution_summary": "High-resolution methane & CO2 plume monitoring",
      "live_in_app": false,
      "docs_url": "https://www.ghgsat.com/"
    },
    {
      "id": "s_ais",
      "name": "S-AIS Maritime",
      "access_tier": "paid_enterprise",
      "category": "maritime_ais",
      "resolution_summary": "Satellite AIS global vessel tracking feeds",
      "live_in_app": false,
      "docs_url": "https://www.spire.com/maritime/"
    }
  ],
  "env_key_adapters": [
    {
      "id": "nasa_firms",
      "name": "NASA FIRMS",
      "access_tier": "free_api_key",
      "required_env": ["FIRMS_MAP_KEY"],
      "configured": false,
      "docs_url": "https://firms.modaps.eosdis.nasa.gov/api/"
    },
    {
      "id": "copernicus_cdse",
      "name": "Copernicus Data Space Ecosystem",
      "access_tier": "free_account_oauth",
      "required_env": ["COPERNICUS_CLIENT_ID", "COPERNICUS_CLIENT_SECRET"],
      "configured": false,
      "docs_url": "https://dataspace.copernicus.eu/"
    },
    {
      "id": "isro_mosdac",
      "name": "ISRO MOSDAC",
      "access_tier": "free_account",
      "required_env": ["MOSDAC_USER", "MOSDAC_PASS"],
      "configured": false,
      "docs_url": "https://www.mosdac.gov.in/"
    }
  ]
}
```

---

### 5.10 `GET /api/stream` (Server-Sent Events)
- Response headers: `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache`, `Connection: keep-alive`, `X-Accel-Buffering: no`.
- Keepalive heartbeat every `25s`: `: ping\n\n`.
- Event types (JSON `data:` payloads):
  - `event: ready` — sent immediately on connect (`{ "now_utc", "earth_next_refresh_utc", "refresh_interval_seconds" }`).
  - `event: space_weather` — emitted when SWPC cache refreshes (`{ "kp", "speed_km_s", "flare_class", "status", "last_updated" }`).
  - `event: earth_refresh` — emitted every `1800s` (or on manual refresh) (`{ "imagery_date_utc", "next_refresh_utc", "layers_updated": [...] }`).
  - `event: feeds_status` — emitted when any feed transitions status (`ok <-> stale <-> error`).
  - `event: alert` — emitted when a new NOAA SWPC alert `product_id` appears.
- Bounded connections: cap concurrent SSE clients (e.g., `max_clients = 16`) returning `503` if exceeded, preventing resource exhaustion.
- **Note for Blood `0.0.26`:** If Blood's HTTP server does not support long-lived chunked streaming concurrently, document and support clean short-lived poll fallback in `web/api.js` (when `EventSource` errors 3 times, fall back to polling `/api/feeds/status` & `/api/space-weather` every 60s and display `SSE: POLL FALLBACK` in HUD).

---

## 6. 30-Minute Earth Texture Strategy (Crisp Sphere Rendering, Zero CORS)

### Equirectangular Projection Options Evaluated
| Approach | Pros | Cons | Decision |
| :--- | :--- | :--- | :--- |
| **A. NASA GIBS WMS 1.1.1 Single Equirectangular Image** (`2048×1024`) | 1 upstream HTTP call per layer per 30 min; exact `2:1` EPSG:4326 UV match for Three.js `SphereGeometry`; zero stitching needed in Blood; zero browser CORS issues when proxied via `/api/proxy/image` | Slightly lower max zoom than multi-level tiles; WMS axis-order trap on v1.3.0 | **Primary (v1)** |
| **B. NASA GIBS WMTS `EPSG:4326` `z=1` Tile Grid (`4×2` tiles × `512px` = `2048×1024`)** | Pure CDN-cached static tiles (fast edge hit); higher zoom (`z=2` = `8×4` = `4096×2048`) available | 8 (or 32) requests per layer per 30 min; requires offscreen `<canvas>` stitching in `web/globe.js` | **Documented Fallback / Enhancement** (if WMS throttles or fails for a layer) |
| **C. Direct Browser Fetch to GIBS/GOES** | Zero backend bandwidth | Risks CORS taint on WebGL `CanvasTexture`, exposes client IP rate limits, inconsistent error handling | **Rejected** |

### Exact Upstream Layer URLs (Primary WMS 1.1.1 + Date Rollback)
> **Critical Axis-Order Trap:** Always use **WMS `VERSION=1.1.1`** with `SRS=EPSG:4326&BBOX=-180,-90,180,90` (`minLon,minLat,maxLon,maxLat`). WMS 1.3.0 swaps `EPSG:4326` to `lat,lon` and will silently rotate or blank the globe.

| `layer` ID | Upstream URL Template | Format | Notes |
| :--- | :--- | :--- | :--- |
| `true_color` | `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=VIIRS_SNPP_CorrectedReflectance_TrueColor&STYLES=&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=2048&HEIGHT=1024&FORMAT=image/jpeg&TIME={YYYY-MM-DD}` | `image/jpeg` | Try today UTC; if empty/black/error/too small (`<15 KB`), auto-retry `today - 1 day` UTC (`yesterday`). Fallback layer: `MODIS_Terra_CorrectedReflectance_TrueColor`. |
| `infrared` | Same WMS base with `LAYERS=MODIS_Terra_Brightness_Temp_Band31_Day&FORMAT=image/jpeg&TIME={YYYY-MM-DD}` | `image/jpeg` | Auto-retry `today - 1 day` UTC on missing/empty tile. |
| `night_lights` | Same WMS base with `LAYERS=VIIRS_Black_Marble&FORMAT=image/jpeg` (omit `TIME` or pin default date supported by GIBS `GetCapabilities`) | `image/jpeg` | Verify exact layer ID against GIBS `GetCapabilities` during implementation (alt: `VIIRS_CityLights_2012`). |
| `fire_thermal` | Same WMS base with `LAYERS=MODIS_Terra_Thermal_Anomalies_All&FORMAT=image/png&TRANSPARENT=true&TIME={YYYY-MM-DD}` | `image/png` | Transparent shell at radius `1.004 * R` (`transparent: true`, `depthWrite: false`) over active base layer. |
| `goes19_geocolor` | `https://cdn.star.nesdis.noaa.gov/GOES19/ABI/FD/GEOCOLOR/1808x1808.jpg` | `image/jpeg` | Full-disk hemisphere preview (drawer widget, not wrapped onto global sphere). |
| `goes18_geocolor` | `https://cdn.star.nesdis.noaa.gov/GOES18/ABI/FD/GEOCOLOR/1808x1808.jpg` | `image/jpeg` | Full-disk hemisphere preview (drawer widget). |
| `goes19_ir` | `https://cdn.star.nesdis.noaa.gov/GOES19/ABI/FD/Band13/1808x1808.jpg` | `image/jpeg` | Full-disk IR Band 13 preview (drawer widget). |

### Optional WMTS Tile-Stitch Fallback Formula
If a GIBS WMS call fails persistently, `/api/proxy/tile?layer=<id>&z=<0|1>&y=<row>&x=<col>` maps strictly to:
`https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/{wmts_layer}/default/{YYYY-MM-DD}/{tileMatrixSet}/{z}/{y}/{x}.{ext}`
with strict bounds validation (`z=0`: `x in 0..1, y=0`; `z=1`: `x in 0..3, y in 0..1`; `z=2`: `x in 0..7, y in 0..3`). `web/globe.js` draws tiles into a `2048×1024` `<canvas>` and uploads via `THREE.CanvasTexture`.
*(Implement Option A first; Option B is only added if WMS shows reliability issues.)*

### Three.js Rendering Quality Details
- `SphereGeometry(1, 96, 64)` with `texture.colorSpace = THREE.SRGBColorSpace` and `anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())`.
- Subtle Fresnel atmospheric limb halo shader (`radius = 1.035`, `BackSide`, additive cyan-blue glow) + starfield particle background (`radius = 45..60`).
- Coordinate alignment check: verify `lat=0, lon=0` (Prime Meridian / Equator) and Americas/Europe/India landmarks line up with SGP4 sub-satellite points (Three.js `SphereGeometry` UV seam aligns at `lon = ±180°` with standard `phi = (90 - lat) * DEG2RAD`, `theta = (lon + 180) * DEG2RAD`, negated `x` to match right-handed Y-up globe). Document/test against ISS known position!
- On refresh (`1800s` timer or manual click): preload the new `Texture` off-screen, swap `material.map` only after `onLoad`, then call `oldTexture.dispose()` to prevent GPU memory leaks.

---

## 7. Security Boundary Table

| Boundary | Rule / Enforcement | Limit / Failure Behavior |
| :--- | :--- | :--- |
| **Server Bind Address** | Default `127.0.0.1:8080`. Log prominent warning if `HOST` is not loopback. | Pre-alpha Blood `http`/`http.tls` is unaudited. |
| **Outbound Host Allowlist** | Fixed map keyed by internal feed/layer ID. Exact lowercase HTTPS hosts only: `celestrak.org`, `services.swpc.noaa.gov`, `gibs.earthdata.nasa.gov`, `cdn.star.nesdis.noaa.gov`, `db.satnogs.org`, `firms.modaps.eosdis.nasa.gov`, `identity.dataspace.copernicus.eu`, `catalogue.dataspace.copernicus.eu`, `mosdac.gov.in`. | Reject unknown IDs (`400`). Never accept arbitrary `url=` query parameters. |
| **Redirects** | Disable automatic redirect following in upstream client (prevent SSRF via 302 to `169.254.169.254` / `localhost`). | If followed manually, max `2` hops, re-validate host + `https://` scheme against allowlist on every hop. |
| **Process Exec (`curl` fallback)** | Argument array only (`std.sys.Process.run`), zero shell string interpolation. Pin `--proto =https --tlsv1.2`. Pass secret-bearing URLs (FIRMS) via stdin config (`-K -`). | Hard failure on non-zero exit; never leak stderr/URLs with secrets. |
| **Static File Confinement** | Root pinned to resolved `web/` path. Reject `..`, `\`, `\0`, percent-encoded traversal (`%2e`, `%2f`, `%5c`), and paths not strictly prefixed by `<web_root>/`. Allowlist safe MIME extensions only. | Return `404` or `400` without leaking filesystem paths. |
| **Input Validation** | `group`, `layer`, `region` checked against fixed enums; `limit` clamped/validated; `norad_cat_id` positive int `1..999999`; `alive` `"true"|"false"`. | `400 INVALID_PARAMETER` JSON error envelope. |
| **Upstream Timeouts & Size Caps** | Connect timeout `5s`, total timeout `15s`. Max response bytes: JSON feeds `5 MB`, imagery `10 MB`, FIRMS CSV `5 MB`. Verify magic bytes on images (`JPEG`/`PNG`). | `504 UPSTREAM_TIMEOUT` / `502 PAYLOAD_TOO_LARGE` / stale fallback. |
| **Cache Bounds** | Per-entry TTL (`60s`–`3600s`, Earth `1800s`), max entries `32`, max total memory `64 MB`, manual refresh cooldown `60s`. | Evict oldest entry (LRU/FIFO) before exceeding cap. |
| **Secrets & Logging** | Env-only keys (`FIRMS_MAP_KEY`, `COPERNICUS_CLIENT_*`, `MOSDAC_*`). Redact key substrings in all logs/errors. Never commit `.env`. | `.env.example` contains placeholders only. |
| **HTTP Response Headers** | `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'` (if CDN ESM is used instead of `web/vendor/`, narrow `script-src` to exact pinned CDN origin). | Applied to HTML and API responses. |
| **SSE DoS Protection** | Max `16` concurrent `/api/stream` connections. | `503` with `Retry-After: 10`. |
| **JSON/Map Safety** | Use `@derive(std.Json)` typed structs; `std.SecureMap` if indexing untrusted dynamic keys. | Bounded list lengths (`satellites <= 500`, `alerts <= 15`, `transmitters <= 100`). |

---

## 8. UI / UX Layout Specification (Mission-Control Dark HUD)

- **Aesthetic:** Deep orbital dark (`#050811` backdrop, translucent obsidian panels `rgba(10,16,28,0.78)` with `1px solid rgba(110,175,255,0.18)` hairline borders, crisp cyan/amber/red status accents, tabular monospace readouts for telemetry & countdowns).
- **Layout Zones (Full Viewport `100vw × 100vh`, zero page scroll):**
  1. **Top Status Bar (48px):**
     - Left: `ORBITAL PULSE` wordmark + overall connection badge (`LIVE` / `STALE` / `DEGRADED` / `POLL FALLBACK`).
     - Center: **Earth Texture 30-Min Refresh Countdown** (`NEXT SYNC 29:41` tabular mono + subtle progress bar) + `Refresh Now` button (disabled during 60s cooldown) + imagery vintage badge (e.g., `GIBS 2026-12-29`).
     - Right: **Live UTC Clock** (`2026-12-29 16:30:12 UTC`) + left/right drawer toggles.
  2. **Central 3D Earth Stage (full bleed behind HUD rails):**
     - Interactive Three.js WebGL globe (`OrbitControls`: drag rotate, scroll zoom, smooth damping, gentle auto-rotate toggle).
     - Live satellite dots/icons color-coded by group (`stations`=cyan, `weather`=emerald, `visual`=amber, `starlink`=slate-blue) + orbital track arc for selected satellite.
     - Click/raycast satellite to select it and open its telemetry in the right drawer.
     - Floating HUD empty/error toast if WebGL is unavailable or base texture fails (procedural grid fallback sphere ensures globe is always legible).
  3. **Collapsible Left Rail — Feeds & Layers (280px desktop, drawer on `<960px`):**
     - **Earth Layer Switcher:** radio buttons (`True Color`, `Infrared`, `Night Lights`) + toggle (`Fire Thermal Overlay` + opacity slider).
     - **Satellite Groups:** checkboxes/toggles (`Stations`, `Weather`, `Visual`, `Starlink [300 cap]`) with live count & status dot.
     - **Data Feed Health Matrix:** compact list showing zero-key feeds (`ok`/`stale`/`error`), env-key adapters (`unconfigured` badge with required env var tooltip, never fake live dots!), and expandable **Commercial Catalog (`PAID ENTERPRISE`)** section linking to official docs only.
  4. **Collapsible Right Drawer — Telemetry & Previews (320px desktop, drawer on `<960px`):**
     - **Selected Satellite Tab:** name, NORAD ID, live SGP4 lat/lon/alt (km)/velocity (km/s), orbital inclination/period, SatNOGS transmitter table (`loading` / `empty` / `error` / list).
     - **GOES Live Disk Tab:** live `GOES-19 East GeoColor`, `GOES-18 West GeoColor`, `GOES-19 IR Band 13` preview cards loaded via `/api/proxy/image?layer=...` with click-to-enlarge modal.
     - **Space Weather Tab:** Kp gauge (`G0`–`G5`), solar wind speed/density, X-ray flare class, miniature SVG sparkline for Kp series.
     - **Wildfires (FIRMS) Tab:** live hotspot list when configured, or clean amber-bordered `Unconfigured — set FIRMS_MAP_KEY` guidance panel (plus link to enable GIBS Fire Thermal overlay).
  5. **Bottom Ticker Bar (36px):**
     - Fixed metrics: `KP 2.67 (G0)` · `WIND 438 km/s` · `XRAY A4.1` · `SATS 476`
     - Scrolling/cycling NOAA SWPC alerts (`info`/`warning`/`watch` colored chips); graceful `"No active geomagnetic/solar alerts"` when empty.
- **Explicit UX States:**
  - *Loading:* subtle translucent skeleton bars / spinner badge per panel without blocking globe drag.
  - *Empty:* clear copy (e.g., `"No active transmitters recorded in SatNOGS for NORAD 25544."`).
  - *Error / Stale:* amber `STALE · last updated HH:MM UTC` or red `ERROR · Retry` button with sanitized message; never leave spinners hanging indefinitely.
  - *Unconfigured:* muted slate-amber `UNCONFIGURED` pill naming the required env variable; never display mock coordinates/fires.
  - *Accessibility:* `aria-label` on icon toggles, keyboard focus outlines, `prefers-reduced-motion` pauses ticker marquee & auto-rotate.

---

## 9. Test Invariants (`qa-tester`)

All Blood unit tests MUST run offline and deterministically via `blood test` (target **>= 80% coverage** on pure logic):

1. **Allowlist & Security (`tests/security_test.blood`):**
   - Reject unknown `layer` IDs (`https://evil.com/x.png`, `../../etc/passwd`, `true_color&x=1`).
   - Reject unknown `group` IDs and out-of-range `limit` (`0`, `-1`, `501`, `"abc"`).
   - Static path sanitizer rejects `../package.blood`, `..%2fpackage.blood`, `%2e%2e/secret`, `web\\..\\src`, null bytes `\0`, prefix bypass `web-other/index.html`, and unknown extensions `.blood`/`.env`.
   - Allows valid paths (`index.html`, `styles.css`, `vendor/three.module.min.js`) with accurate MIME types.
   - Secret redaction replaces `FIRMS_MAP_KEY` / `COPERNICUS_CLIENT_SECRET` / `MOSDAC_PASS` with `[REDACTED]` in arbitrary error messages.
   - Image magic-byte check accepts valid JPEG (`FF D8 FF`) and PNG (`89 50 4E 47`), rejects HTML/JSON error pages disguised as `image/jpeg`.
2. **Cache & Degradation (`tests/cache_test.blood`):**
   - Fresh hit returned when `now < expires_at`.
   - Expired entry triggers refetch; on upstream success updates `last_updated` and returns `status: "ok"`.
   - On upstream failure with prior cached value, returns cached bytes/JSON with `status: "stale"` and populated `error`.
   - On upstream failure with empty cache, returns `status: "error"` (no crash, no fake data).
   - Evicts oldest entries cleanly when exceeding `max_entries` (`32`) or `max_bytes` (`64 MB`).
   - Manual refresh cooldown rejects forced re-fetch when entry age `< 60s`.
3. **Parsers & Normalization (`tests/parsers_test.blood`):**
   - CelesTrak GP JSON parses required SGP4 fields and enforces `limit` truncation flag (`starlink` capped at `300` by default, `<= 500` max).
   - SWPC solar wind / Kp / X-ray / alerts handle valid rows, null entries, malformed JSON, and partial sub-feed failures (`status: "degraded"`).
   - SatNOGS transmitter filtering by `norad_cat_id`, `alive`, and `limit` works cleanly on empty and full arrays.
   - FIRMS CSV parser handles valid rows, empty CSV (header only), and corrupted numeric cells without panicking.
4. **Catalog & Unconfigured Adapters (`tests/catalog_test.blood`):**
   - All 6 commercial providers (`planet`, `maxar`, `capella`, `umbra`, `ghgsat`, `s_ais`) have `access_tier == "paid_enterprise"` and `live_in_app == false`.
   - When env vars are unset, `nasa_firms`, `copernicus_cdse`, and `isro_mosdac` return `configured == false` and `status == "unconfigured"`.
5. **Router & SSE (`tests/router_test.blood`):**
   - Every documented route returns expected status code, `Content-Type`, and security headers (`nosniff`, `CSP`, `X-Frame-Options`).
   - Unsupported HTTP methods (`POST /api/health`) return `405`.
   - SSE formatter emits spec-compliant `event: <name>\ndata: <json>\n\n` and `: ping\n\n` frames.
6. **Manual / Browser Smoke Checks (E2E):**
   - Globe renders crisp equirectangular Earth texture with zero browser console CORS/CSP errors.
   - 30-min countdown ticks down; manual refresh updates timestamp after cooldown.
   - Layer switching (`true_color`, `infrared`, `night_lights`) + `fire_thermal` overlay renders cleanly without GPU texture leak warnings.
   - Satellite positions animate smoothly and clicking ISS opens right drawer with live alt/velocity + SatNOGS transmitters.

---

## 10. CI/CD & Config Impacts (`devops-cicd`)

- **`.github/workflows/ci.yml`:**
  - Minimal `permissions: { contents: read }`, pinned action SHAs/versions.
  - Install Clang 16+ and Blood `0.0.26` (cached if available).
  - Run canonical gates:
    1. `blood check`
    2. `blood lint`
    3. `blood test --show-output`
    4. `blood build orbital_pulse.main -o ./bin/orbital-pulse`
  - Lightweight web checks (no heavy bundler install): verify `web/*.js` syntax (`node --check web/*.js`), verify zero occurrences of `eval(`, `innerHTML` with unsanitized strings (audit), or hardcoded secrets/API keys.
  - Security scan: grep/gitleaks check ensuring no `.env`, `FIRMS_MAP_KEY=...`, or arbitrary proxy URL params exist.
- **No external DB/Docker required for v1**; optional smoke artifact upload of `./bin/orbital-pulse` on release tags.
- **`.gitignore`:** ignore `.env`, `bin/`, build artifacts, OS junk (`.DS_Store`).
