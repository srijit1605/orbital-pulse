# Test Plan: US-001 – US-007 — Orbital Pulse Mission-Control Dashboard

- **Stories:** [US-001 through US-007](../backlog.md) (US-008 deferred)
- **Primary Spec:** [US-001-orbital-pulse.md](../specs/US-001-orbital-pulse.md)
- **Architecture ADR:** [ADR-0001-blood-threejs-architecture.md](../adrs/ADR-0001-blood-threejs-architecture.md)
- **Project Rules:** [AGENTS.md](../../../AGENTS.md)
- **Owner:** `qa-tester`
- **Status:** Draft (Pending Developer Implementation & Test Execution)

## 1. Strategy, Targets & Scope

### Test Pyramid & Coverage Gates
Following `AGENTS.md` (overrides where stricter) and `testing-criteria`:
- **Unit (`tests/*.blood`):** 100% offline, deterministic pure Blood logic using injected `now_epoch_s: u64` clocks and local fixture strings/bytes—zero live network calls, zero arbitrary sleeps.
  - Target: **>= 80% line coverage** on pure Blood logic (`cache`, `parsers`, `catalog`, `router`, `sse`), **>= 90% on `security.blood`** (allowlist, traversal, redaction, magic bytes).
- **Integration / Contract (`tests/router_test.blood` + CLI gates):** Route dispatch, HTTP status codes, headers/CSP, error envelopes, SSE framing, and CI toolchain verification.
- **E2E / Browser Smoke:** Manual real-browser WebGL verification checklist for Three.js 3D Earth, `satellite.js` SGP4 propagation, 30-min refresh timer, texture disposal, and SSE-to-poll fallback (no Node/Playwright bundler in v1).
- **All tests must pass** with zero skipped, disabled, or weakened assertions.

### Test Case Distribution

| Layer | Count | Share |
| :--- | ---: | ---: |
| **Unit** | 44 | 55.0% |
| **Integration** | 22 | 27.5% |
| **E2E** | 11 | 13.75% |
| **Manual** | 3 | 3.75% |
| **Total** | **80** | **100%** |

> **Backlog ↔ Spec Reconciliation:** The approved spec ([US-001-orbital-pulse.md](../specs/US-001-orbital-pulse.md)) is the authoritative contract tested below. Note the renamed routes/status values from the earlier backlog draft:
> - `/api/orbits` → `GET /api/satellites?group=...&limit=...`
> - `/api/transmitters?norad_id=...` → `GET /api/satnogs/transmitters?norad_cat_id=...&alive=...&limit=...`
> - `/api/catalog/commercial` → `GET /api/catalog` (`access_tier: "paid_enterprise"`, `live_in_app: false`)
> - `/api/events` → `GET /api/stream`
> - `/api/adapters` → consolidated into `GET /api/feeds/status`, `GET /api/catalog`, and `GET /api/wildfires`
> - Status `"live"` / `"partial"` → `"ok"` / `"degraded"` (with `"stale"`, `"unconfigured"`, `"error"` unchanged)

---

## 2. Acceptance Criteria Verification Matrix

### US-001 — Blood HTTP Server, Static Assets & Allowlisted Proxy/Cache

| Test ID | Story / AC | Layer | Scenario | Expected Result | Planned Test File | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC-001 | US-001 AC-1 | Unit | Config parsing with defaults (`HOST`/`PORT`/`EARTH_REFRESH_SECONDS` unset), clamps (`<300`→`300`, `>86400`→`86400`), and invalid `PORT` (`0`, `70000`, `"abc"`) | Defaults to `127.0.0.1:8080`, `1800s`; clamps out-of-range refresh; rejects invalid port cleanly | `tests/router_test.blood` | Pending |
| TC-002 | US-001 AC-1 | Unit | Static path sanitizer accepts valid `web/` assets (`index.html`, `styles.css`, `app.js`, `vendor/three.module.min.js`, `favicon.svg`, `manifest.json`) | Allowed with exact MIME types (`text/html`, `text/css`, `application/javascript`, `image/svg+xml`, `application/json`) | `tests/security_test.blood` | Pending |
| TC-003 | US-001 AC-1 | Integration | `GET /` and valid static asset requests | Returns `200`, accurate `Content-Type`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, and `Content-Security-Policy` | `tests/router_test.blood` | Pending |
| TC-004 | US-001 AC-1 | Integration | Unsupported HTTP methods (`POST /api/health`, `DELETE /api/satellites`) | Returns `405` with JSON error code `METHOD_NOT_ALLOWED` | `tests/router_test.blood` | Pending |
| TC-005 | US-001 AC-1 | Integration | Unknown API route (`GET /api/does-not-exist`) | Returns `404` with JSON error code `NOT_FOUND` and no stack trace or internal paths | `tests/router_test.blood` | Pending |
| TC-006 | US-001 AC-2 | Unit | Upstream allowlist lookup for every valid feed/layer ID | Maps strictly to immutable lowercase `https://` hosts (`celestrak.org`, `services.swpc.noaa.gov`, `gibs.earthdata.nasa.gov`, `cdn.star.nesdis.noaa.gov`, `db.satnogs.org`, `firms.modaps.eosdis.nasa.gov`, `identity.dataspace.copernicus.eu`, `catalogue.dataspace.copernicus.eu`, `mosdac.gov.in`) | `tests/security_test.blood` | Pending |
| TC-007 | US-001 AC-2 | Unit | Cache fresh hit (`now < expires_at`) | Returns cached entry without invoking upstream fetcher; cache state is `hit` | `tests/cache_test.blood` | Pending |
| TC-008 | US-001 AC-2 | Unit | Cache miss & exact TTL boundary (`now == expires_at`) | First request is `miss` and calls upstream; at `now == expires_at` entry expires and refetches, updating `last_updated` and returning `status: "ok"` | `tests/cache_test.blood` | Pending |
| TC-009 | US-001 AC-2 | Integration | Repeated `GET /api/proxy/image?layer=true_color` within TTL | First returns `X-Orbital-Cache: miss`, second returns `hit`, both include `X-Orbital-Date`, `X-Orbital-Last-Updated`, `X-Content-Type-Options: nosniff`, and `Cache-Control: public, max-age=<remaining_ttl>` | `tests/router_test.blood` | Pending |
| TC-010 | US-001 AC-3 | Unit | Stale-while-revalidate on upstream failure/timeout with valid cache | Serves prior cached payload with `status: "stale"`, sanitized `error` summary, and `Cache-Control: no-store` | `tests/cache_test.blood` | Pending |
| TC-011 | US-001 AC-3 | Unit | Cold-cache upstream failure (no prior entry) | Returns `status: "error"`, zero fake data, no raw stack trace | `tests/cache_test.blood` | Pending |
| TC-012 | US-001 AC-3 | Unit | Cache eviction bounds (`max_entries = 32`, `max_bytes = 64 MB`) | Oldest entries evicted (LRU/FIFO) before exceeding entry or byte cap; newest entry retained | `tests/cache_test.blood` | Pending |
| TC-013 | US-001 AC-3 | Unit | Response byte-size limits (JSON/CSV `5 MB`, imagery `10 MB`) | Oversized payload rejected with `PAYLOAD_TOO_LARGE` (`502`) or falls back to stale entry | `tests/cache_test.blood` | Pending |
| TC-014 | US-001 AC-3 | Unit | Upstream timeout handling (connect `5s`, total `15s`) | Cold cache maps to `UPSTREAM_TIMEOUT` (`504`); warm cache serves `stale` | `tests/cache_test.blood` | Pending |
| TC-015 | US-001 AC-4 | Unit | Open-proxy / SSRF bypass rejection on URLs & layer IDs | Rejects `https://evil.com/x.png`, `http://127.0.0.1:8080/api/health`, `https://169.254.169.254/latest/meta-data`, `https://user@celestrak.org/`, `https://celestrak.org.evil.com/`, `https://CELESTRAK.ORG/x`, `file:///etc/passwd`, `true_color&x=1` | `tests/security_test.blood` | Pending |
| TC-016 | US-001 AC-4 | Unit | Redirect SSRF hop validation | Rejects `301`/`302`/`307`/`308` `Location` targeting `http://`, loopback/private/link-local IPs (`127.0.0.1`, `10.0.0.1`, `172.16.0.1`, `192.168.1.1`, `169.254.169.254`, `::1`), non-allowlisted hosts, or `> 2` redirect hops | `tests/security_test.blood` | Pending |
| TC-017 | US-001 AC-4 | Unit | Static path traversal & prefix collision rejection | Rejects `../package.blood`, `../../etc/passwd`, `..%2fpackage.blood`, `%2e%2e/secret`, `%2E%2E%2Fsrc/main.blood`, double-encoded `%252e%252e/`, `web\\..\\src`, null byte `index.html\0.png`, and `web-other/index.html` | `tests/security_test.blood` | Pending |
| TC-018 | US-001 AC-4 | Unit | Disallowed static extensions & dotfiles | Rejects `.env`, `.env.local`, `.blood`, `package.blood`, `src/main.blood`, `.git/config`, `.DS_Store`, `.sh`, `.bin` | `tests/security_test.blood` | Pending |
| TC-019 | US-001 AC-4 | Unit | Image magic-byte spoofing check | Accepts JPEG (`FF D8 FF`) and PNG (`89 50 4E 47 0D 0A 1A 0A`); rejects HTML (`<!DOC`), JSON (`{"err`), empty/`<4`-byte payloads, and PNG bytes returned for a JPEG layer (or vice versa) | `tests/security_test.blood` | Pending |
| TC-020 | US-001 AC-5 | Unit | Non-loopback bind host detection | Recognizes `127.0.0.1`, `localhost`, `::1` as loopback; flags `0.0.0.0`, `::`, LAN IPs to trigger prominent pre-alpha TLS warning log | `tests/security_test.blood` | Pending |
| TC-021 | US-001 AC-5 | Unit | Secret redaction helper | Replaces `FIRMS_MAP_KEY`, `COPERNICUS_CLIENT_ID`, `COPERNICUS_CLIENT_SECRET`, `MOSDAC_USER`, `MOSDAC_PASS` (including repeated, URL-embedded, JSON-embedded forms) with `[REDACTED]`; safely skips empty/unset secrets | `tests/security_test.blood` | Pending |
| TC-022 | US-001 AC-4 | Integration | HTTP rejection of proxy SSRF & traversal requests | `GET /api/proxy/image?layer=https://evil.com/a.png`, `GET /api/proxy/image?url=http://127.0.0.1:8080`, `GET /../package.blood`, `GET /%2e%2e/.env` return `400`/`403`/`404` with zero outbound requests | `tests/router_test.blood` | Pending |
| TC-023 | US-001 AC-4 | Unit | Symlink confinement check | Simulated symlink inside `web/` resolving outside `<web_root>/` is rejected without leaking target path | `tests/security_test.blood` | Pending |

### US-002 — CelesTrak GP/TLE Orbital Feed & 3D Earth Satellite Markers

| Test ID | Story / AC | Layer | Scenario | Expected Result | Planned Test File | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC-024 | US-002 AC-1 | Unit | CelesTrak GP JSON normalization | Parses all SGP4 fields (`norad_cat_id`, `object_name`, `object_id`, `epoch`, `mean_motion`, `eccentricity`, `inclination`, `ra_of_asc_node`, `arg_of_pericenter`, `mean_anomaly`, `bstar`, `mean_motion_dot`, `mean_motion_ddot`, `rev_at_epoch`, `element_set_no`, `ephemeris_type`, `classification_type`) | `tests/parsers_test.blood` | Pending |
| TC-025 | US-002 AC-1 | Unit | Satellite `group` allowlist | Accepts `stations`, `weather`, `visual`, `starlink` (default `stations`); rejects `debris`, `military`, `../etc`, `stations&x=1` | `tests/security_test.blood` | Pending |
| TC-026 | US-002 AC-1 | Integration | `GET /api/satellites?group=stations` contract | Returns `200`, `status: "ok"`, `source: "celestrak"`, `cache_ttl_seconds: 900`, `total_available`, `returned_count`, `truncated`, `satellites` | `tests/router_test.blood` | Pending |
| TC-027 | US-002 AC-2 | E2E | 3D Earth & continuous SGP4 propagation | Satellites animate smoothly across groups (`stations`/`weather`/`visual`/`starlink`) with OrbitControls drag/zoom/pan and dark mission-control HUD | Manual / Browser Smoke | Pending |
| TC-028 | US-002 AC-3 | E2E | Search, filter & click satellite (ISS `25544`) | Highlights marker, renders orbital track arc, opens right drawer with live lat/lon/alt/velocity, inclination, period, and SatNOGS tab | Manual / Browser Smoke | Pending |
| TC-029 | US-002 AC-4 | Unit | Malformed/partial/empty CelesTrak records | Skips bad entries (missing `mean_motion`, non-numeric eccentricity, empty `{}`), handles `[]` and truncated JSON without crashing valid records | `tests/parsers_test.blood` | Pending |
| TC-030 | US-002 AC-4 | Unit | CelesTrak upstream error with cold cache | Returns `status: "error"`, `satellites: []`, zero fabricated placeholder satellites | `tests/parsers_test.blood` | Pending |
| TC-031 | US-002 AC-5 | Unit | `starlink` cap & `limit` bounds | Default caps (`stations=100`, `weather=150`, `visual=150`, `starlink=300`); `limit=500` accepted; `0`/`-1`/`501`/`"abc"` rejected (`400`); oversized array sets `truncated: true` and preserves `total_available` | `tests/parsers_test.blood` | Pending |
| TC-032 | US-002 AC-5 | Manual | WebGL unavailable fallback | Disabling WebGL shows informative fallback toast/status while keeping HUD rails and tabular metadata usable | Manual / Browser Smoke | Pending |
| TC-033 | US-002 AC-3 | Manual | XSS escaping on untrusted satellite strings | Fixture containing `<img src=x onerror=alert(1)>` in `object_name`/`object_id` renders strictly as literal text (`textContent`), never executed HTML | Manual / Browser Smoke | Pending |

### US-003 — 30-Minute NASA GIBS & NOAA GOES-19/18 Imagery Refresh

| Test ID | Story / AC | Layer | Scenario | Expected Result | Planned Test File | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC-034 | US-003 AC-1 | Unit | Layer allowlist & WMS 1.1.1 URL construction | Accepts `true_color`, `infrared`, `night_lights`, `fire_thermal`, `goes19_geocolor`, `goes18_geocolor`, `goes19_ir`; GIBS URLs strictly use `VERSION=1.1.1&SRS=EPSG:4326&BBOX=-180,-90,180,90` | `tests/security_test.blood` | Pending |
| TC-035 | US-003 AC-1 | Unit | GIBS date rollback on missing/tiny (`<15 KB`) today tile | Retries `today - 1 day` UTC automatically and sets `X-Orbital-Date` to the rolled-back date | `tests/parsers_test.blood` | Pending |
| TC-036 | US-003 AC-1 | Integration | `GET /api/earth/config` contract | Returns `refresh_interval_seconds: 1800`, `last_refresh_utc`, `next_refresh_utc`, `imagery_date_utc`, `vintage_note`, 4 globe layers (`fire_thermal.transparent == true`), 3 GOES previews with same-origin `/api/proxy/image?layer=...` URLs | `tests/router_test.blood` | Pending |
| TC-037 | US-003 AC-1 | E2E | Layer switch & WebGL texture disposal | Switching `true_color` → `infrared` → `night_lights` + toggling `fire_thermal` keeps WebGL scene & orbit animation uninterrupted and invokes `oldTexture.dispose()` (no GPU memory growth across repeated switches) | Manual / Browser Smoke | Pending |
| TC-038 | US-003 AC-2 | Integration | GOES-19/18 image proxy routes | `goes19_geocolor`, `goes18_geocolor`, `goes19_ir` enforce JPEG magic bytes and return `X-Orbital-Cache`, `X-Orbital-Last-Updated`, `X-Content-Type-Options: nosniff` | `tests/router_test.blood` | Pending |
| TC-039 | US-003 AC-2 | E2E | GOES Live Disk preview drawer & modal | Renders all 3 hemisphere images with attribution, timestamp, cache badge, and working click-to-enlarge modal | Manual / Browser Smoke | Pending |
| TC-040 | US-003 AC-3 | E2E | 30-min auto-refresh countdown & manual refresh | `NEXT SYNC 30:00` ticks smoothly in tabular mono; reaching `00:00` or clicking `Refresh Now` (outside cooldown) requests fresh imagery and resets timer | Manual / Browser Smoke | Pending |
| TC-041 | US-003 AC-4 | Unit | Stale image preservation on corrupted/failed refresh | Valid cached image retained with `X-Orbital-Cache: stale` and `Cache-Control: no-store` when upstream returns error or HTML error body | `tests/cache_test.blood` | Pending |
| TC-042 | US-003 AC-4 | E2E | Degraded/stale UI globe fallback | Cold `502` shows procedural dark-blue grid fallback sphere + `DEGRADED` badge; refresh error after load retains prior texture + `STALE` badge | Manual / Browser Smoke | Pending |
| TC-043 | US-003 AC-5 | Unit | Manual refresh 60s cooldown boundary | `?refresh=1` when entry age is `0s`, `1s`, `59s` skips upstream refetch and returns cached entry; at `60s` or `61s` refetches and returns `X-Orbital-Cache: refreshed` | `tests/cache_test.blood` | Pending |
| TC-044 | US-003 AC-5 | Integration | Duplicate manual refresh calls within 60s | Second `GET /api/proxy/image?layer=true_color&refresh=1` returns cached `hit` with zero duplicate upstream call | `tests/router_test.blood` | Pending |

### US-004 — NOAA SWPC Space Weather Mission-Control Panel

| Test ID | Story / AC | Layer | Scenario | Expected Result | Planned Test File | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC-045 | US-004 AC-1 | Unit | SWPC solar wind plasma parser (array-of-arrays) | Skips header row, selects latest non-null row for `density_p_cm3`, `speed_km_s`, `temperature_k`, and `time_tag` | `tests/parsers_test.blood` | Pending |
| TC-046 | US-004 AC-1 | Unit | SWPC Kp index parser & NOAA G-scale mapping | Extracts latest `kp`, maps `<5→G0`, `5→G1`, `6→G2`, `7→G3`, `8→G4`, `>=9→G5`, and emits ordered `series` | `tests/parsers_test.blood` | Pending |
| TC-047 | US-004 AC-1 | Unit | SWPC X-ray flux parser (`0.1-0.8nm`) | Computes flare class (`A`, `B`, `C`, `M`, `X`, e.g., `4.1e-7 → A4.1`); ignores other energy bands and null values | `tests/parsers_test.blood` | Pending |
| TC-048 | US-004 AC-1 | Unit | SWPC alerts parser & cap | Extracts `product_id`, `issue_datetime`, `severity`, sanitized `summary`; caps at newest `15` alerts | `tests/parsers_test.blood` | Pending |
| TC-049 | US-004 AC-1 | Integration | `GET /api/space-weather` healthy contract | Returns `200`, `status: "ok"`, `source: "noaa_swpc"`, `cache_ttl_seconds: 120`, all 4 fields populated, `subfeed_errors: {}` | `tests/router_test.blood` | Pending |
| TC-050 | US-004 AC-2 | E2E | Space Weather panel & bottom ticker display | Displays Kp gauge (`G0`–`G5`), solar wind speed/density, X-ray flare class, SVG Kp sparkline, alert chips, and timestamp | Manual / Browser Smoke | Pending |
| TC-051 | US-004 AC-3 | Unit | Partial SWPC sub-feed degradation | When alerts fails or returns malformed JSON while plasma/Kp/X-ray succeed, returns `status: "degraded"`, healthy sub-feeds intact, failed object `null` (never `0`), reason recorded in `subfeed_errors` | `tests/parsers_test.blood` | Pending |
| TC-052 | US-004 AC-3 | Integration | Total SWPC outage (all 4 sub-feeds fail, cold cache) | Returns `502` with `UPSTREAM_ERROR` envelope (never `200` with zeroed metrics) | `tests/router_test.blood` | Pending |
| TC-053 | US-004 AC-4 | Unit | Boundary payloads (empty alerts, header-only plasma, trailing nulls, `0.0` flux) | No panics, no `NaN`/`Inf`/log-of-zero errors; `alerts: []` preserved cleanly | `tests/parsers_test.blood` | Pending |
| TC-054 | US-004 AC-4 | E2E | Empty alerts state & alert summary XSS escape | Ticker displays `"No active geomagnetic/solar alerts"`; HTML characters in alert `summary` render as escaped plain text | Manual / Browser Smoke | Pending |

### US-005 — SatNOGS DB Transmitters, Env-Key Adapters & Commercial Catalog

| Test ID | Story / AC | Layer | Scenario | Expected Result | Planned Test File | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC-055 | US-005 AC-1 | Unit | SatNOGS transmitter parser & filters | Parses `uuid`, `norad_cat_id`, `description`, `alive`, `type`, `downlink_low_hz`, `downlink_high_hz`, `uplink_low_hz`, `mode`, `baud` (nullable), `status`; filters by `norad_cat_id`, `alive`, and `limit` (`1..100`, default `50`) | `tests/parsers_test.blood` | Pending |
| TC-056 | US-005 AC-1 | Integration | `GET /api/satnogs/transmitters?norad_cat_id=25544&alive=true&limit=50` | Returns `200` with filtered list (or `returned_count: 0`, `transmitters: []` when empty) | `tests/router_test.blood` | Pending |
| TC-057 | US-005 AC-2 | Unit | Env-key adapters unset / blank | `nasa_firms`, `copernicus_cdse`, `isro_mosdac` return `configured: false`, `status: "unconfigured"`, exact `required_env` var names (no values), empty items | `tests/catalog_test.blood` | Pending |
| TC-058 | US-005 AC-2 | Unit | Env-key adapters partially configured | Only `COPERNICUS_CLIENT_ID` set (no secret) or only `MOSDAC_USER` set (no pass) still returns `configured: false`, `status: "unconfigured"` | `tests/catalog_test.blood` | Pending |
| TC-059 | US-005 AC-2 | Integration | `GET /api/wildfires` with `FIRMS_MAP_KEY` unset | Returns `200` (not `500`) with `status: "unconfigured"`, `required_env: ["FIRMS_MAP_KEY"]`, `hotspots: []` | `tests/router_test.blood` | Pending |
| TC-060 | US-005 AC-3 | Unit | NASA FIRMS CSV parser | Parses valid `VIIRS_SNPP_NRT` rows; handles header-only empty CSV, malformed numeric cells, and `limit` (`1..500`, default `250`) without panicking | `tests/parsers_test.blood` | Pending |
| TC-061 | US-005 AC-3 | Unit | FIRMS auth/upstream error secret redaction | Strips `FIRMS_MAP_KEY` from every error message, URL, and log line; `curl` fallback passes URL via stdin (`-K -`), never CLI `argv` | `tests/security_test.blood` | Pending |
| TC-062 | US-005 AC-3 | Unit | Wildfires `region` allowlist | Accepts `world`, `north_america`, `europe`, `asia`, `south_america`, `africa`, `oceania` mapped to fixed bbox strings; rejects arbitrary bbox strings | `tests/security_test.blood` | Pending |
| TC-063 | US-005 AC-4 | Unit | Commercial catalog `paid_enterprise` non-mock invariant | All 6 providers (`planet`, `maxar`, `capella`, `umbra`, `ghgsat`, `s_ais`) strictly satisfy `access_tier == "paid_enterprise"`, `live_in_app == false`, and `https://` `docs_url` | `tests/catalog_test.blood` | Pending |
| TC-064 | US-005 AC-4 | Integration | `GET /api/catalog` contract | Returns `200` with 6 `commercial_providers` and 3 `env_key_adapters`, zero secrets, zero fake live telemetry | `tests/router_test.blood` | Pending |
| TC-065 | US-005 AC-5 | Unit | Query param validation (`norad_cat_id`, `alive`, `limit`) | Rejects `"abc"`, `0`, `-5`, `1000000`, `"25544;DROP"`, `"../1"`, `alive="yes"`, `limit=0`/`101` | `tests/security_test.blood` | Pending |
| TC-066 | US-005 AC-5 | Integration | Invalid `norad_cat_id` HTTP rejection | `GET /api/satnogs/transmitters?norad_cat_id=-1` returns `400 INVALID_PARAMETER` with zero upstream calls | `tests/router_test.blood` | Pending |

### US-006 — SSE Live Event Stream & Feed Health Diagnostics

| Test ID | Story / AC | Layer | Scenario | Expected Result | Planned Test File | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC-067 | US-006 AC-1 | Unit | SSE wire-format framing & multi-line safety | Emits `event: <name>\ndata: <single-line-json>\n\n` for `ready`, `space_weather`, `earth_refresh`, `feeds_status`, `alert` (strips/escapes embedded newlines) and `: ping\n\n` heartbeat | `tests/router_test.blood` | Pending |
| TC-068 | US-006 AC-1 | Integration | `GET /api/stream` headers & initial event | Returns `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache`, `Connection: keep-alive`, `X-Accel-Buffering: no`, and initial `event: ready` payload | `tests/router_test.blood` | Pending |
| TC-069 | US-006 AC-2 | Integration | `GET /api/health` contract & hygiene | Returns `200` with `runtime: "blood-0.0.26"`, `upstream_transport` (`"blood_http_tls"` or `"curl_allowlisted"`), `bind`, `uptime_seconds`, `cache_entries`, `cache_bytes`, `security_note`; zero secrets or filesystem paths | `tests/router_test.blood` | Pending |
| TC-070 | US-006 AC-2 | Integration | `GET /api/feeds/status` unified status matrix | Returns all 11 feed entries (`celestrak_*`, `noaa_swpc`, `nasa_gibs`, `noaa_goes`, `satnogs_db`, `nasa_firms`, `copernicus_cdse`, `isro_mosdac`) with accurate `tier`, `status`, `configured`, timestamps, `item_count`, and redacted `error` | `tests/router_test.blood` | Pending |
| TC-071 | US-006 AC-3 | E2E | SSE disconnect → reconnect → poll fallback | Stopping server transitions badge to reconnecting; after 3 `EventSource` errors switches to 60s polling (`/api/feeds/status`, `/api/space-weather`) and displays `SSE: POLL FALLBACK`; cleans up timers on recovery | Manual / Browser Smoke | Pending |
| TC-072 | US-006 AC-4 | Unit | SSE concurrent client cap (`max_clients = 16`) | Accepts 1..16; rejects 17th with `503` and `Retry-After: 10`; freeing 1 disconnected client allows the next connection | `tests/router_test.blood` | Pending |

### US-007 — Automated Test Suite & GitHub Actions CI Quality Gates

| Test ID | Story / AC | Layer | Scenario | Expected Result | Planned Test File | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC-073 | US-007 AC-1 | Unit | Offline Blood test suite execution | All 5 test files (`security_test`, `cache_test`, `parsers_test`, `catalog_test`, `router_test`) pass 100% offline with zero skipped tests, `>= 80%` pure logic (`>= 90%` security) coverage | `tests/*.blood` | Pending |
| TC-074 | US-007 AC-2 | Integration | Blood canonical build/check/lint/test commands | `blood check`, `blood lint`, `blood test --show-output`, `blood build orbital_pulse.main -o ./bin/orbital-pulse` all exit `0` | CI / CLI | Pending |
| TC-075 | US-007 AC-2 | Integration | Zero-build frontend ES module syntax check | `node --check web/*.js` exits `0` with zero syntax errors | CI / CLI | Pending |
| TC-076 | US-007 AC-2 | Integration | CI workflow security & gate enforcement | `.github/workflows/ci.yml` uses `permissions: contents: read`, pinned action versions/SHAs, and zero `continue-on-error: true` bypassing required gates | `.github/workflows/ci.yml` | Pending |
| TC-077 | US-007 AC-3 | Integration | Static security / secret-leak scan | Confirms no `.env` tracked, `.env.example` contains blank placeholders only, no hardcoded keys/tokens, no `eval(`, no unsanitized `innerHTML`, and no arbitrary `url=` proxy parameters | CI / CLI | Pending |
| TC-078 | US-007 AC-4 | Manual | Pre-alpha Blood `0.0.26` CI runner documentation | Workflow/README pins Blood `0.0.26` version/checksum or documents macOS Apple Silicon runner requirement without silently swapping compilers | CI Docs Review | Pending |

### WebGL 3D Earth Alignment & Console Hygiene

| Test ID | Story / AC | Layer | Scenario | Expected Result | Planned Test File | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC-079 | US-002 AC-2, US-003 AC-1 | E2E | Equirectangular UV coordinate alignment | Known sub-satellite points (e.g., ISS live lat/lon) and landmarks (`lat=0, lon=0` Gulf of Guinea, Americas, Europe, India) align accurately with texture pixels (no 180° flip or WMS 1.3.0 lat/lon swap) | Manual / Browser Smoke | Pending |
| TC-080 | US-001 AC-1, US-003 AC-1 | E2E | Zero browser CORS/CSP/tainted-canvas errors | Loading app, all 4 Earth layers, and all 3 GOES previews emits zero CORS errors, zero CSP violations, and zero WebGL tainted-canvas warnings in DevTools Console | Manual / Browser Smoke | Pending |

---

## 3. Security & Negative Test Deep-Dive

1. **Open-Proxy & SSRF Bypasses (`TC-015`, `TC-016`, `TC-022`):**
   - Arbitrary query params: `?url=https://evil.com`, `?target=http://127.0.0.1:8080`, `?layer=https://evil.com/img.png`
   - Scheme downgrade / exotic schemes: `http://`, `file://`, `gopher://`, `ftp://`, `javascript:`
   - Host confusion: `https://user@celestrak.org/`, `https://celestrak.org.evil.com/`, `https://evil.com#celestrak.org`, uppercase `CELESTRAK.ORG`
   - Private/link-local/loopback IP literals: `127.0.0.1`, `10.0.0.1`, `172.16.0.1`, `192.168.1.1`, `169.254.169.254`, `::1`
   - Redirect chains: `302` to non-allowlisted host, `302` to `http://`, redirect loop `> 2` hops
2. **Static File Path Traversal & Sensitive File Leaks (`TC-017`, `TC-018`, `TC-022`, `TC-023`):**
   - Dot-segments: `../package.blood`, `../../etc/passwd`, `web/../src/main.blood`
   - Encoded traversal: `%2e%2e/secret`, `..%2fpackage.blood`, `%2E%2E%2F`, double-encoded `%252e%252e%252f`
   - Platform/separator edge cases: `web\\..\\src`, null byte `index.html\0.png`
   - Prefix collision: `web-other/index.html` must NOT satisfy `<web_root>` prefix check
   - Symlinks inside `web/` pointing outside `web/`
   - Disallowed extensions & dotfiles: `.env`, `.env.local`, `.blood`, `package.blood`, `.git/config`, `.DS_Store`, `.sh`, `.bin`
3. **Magic-Byte Spoofing (`TC-019`):**
   - Upstream returns `200 OK` with `Content-Type: image/jpeg` containing HTML (`<!DOCTYPE html>`), JSON (`{"error":...}`), empty body, or `<4` bytes → rejected
   - Cross-type mismatch: PNG magic bytes (`89 50 4E 47`) on a JPEG layer (`true_color`) or JPEG bytes on PNG layer (`fire_thermal`) → rejected
4. **Secret Redaction & Process Hygiene (`TC-021`, `TC-061`, `TC-069`, `TC-077`):**
   - Substring redaction of `FIRMS_MAP_KEY`, `COPERNICUS_CLIENT_ID`, `COPERNICUS_CLIENT_SECRET`, `MOSDAC_USER`, `MOSDAC_PASS` across HTTP responses, error envelopes, and logs
   - Blank/unset env vars must never trigger vacuous `"" → "[REDACTED]"` corruption
   - If `curl` fallback is active, secret-bearing URLs (FIRMS) must be supplied via stdin (`-K -`), never CLI `argv` (invisible to `ps`)
5. **Untrusted String XSS Escaping (`TC-033`, `TC-054`, `TC-077`):**
   - Satellite `object_name`/`object_id`, NOAA alert `summary`, SatNOGS `description`, and backend `error` messages containing `<script>`, `<img onerror=...>`, quotes, or `&` must be rendered via DOM `textContent` (never unescaped `innerHTML`)
   - Verify CSP blocks inline script execution (`script-src 'self'`, `frame-ancestors 'none'`)

---

## 4. Cache, Refresh & Cooldown Edge Cases

- **Fresh hit:** `now = 1000`, `expires_at = 2800` → returns cached entry (`hit`), zero upstream calls.
- **Exact expiry:** `now = 2800`, `expires_at = 2800` → treated as expired, triggers upstream refetch.
- **Stale-while-revalidate:** Expired entry + upstream `500`/`timeout`/bad magic bytes → serves prior valid payload with `status: "stale"` (or `X-Orbital-Cache: stale`), `Cache-Control: no-store`, and sanitized `error`.
- **Cold-cache failure:** No prior entry + upstream error → returns `status: "error"` (HTTP `502`/`504`), zero fabricated data.
- **30-min Earth refresh:** `EARTH_REFRESH_SECONDS` defaults to `1800`, clamped to `[300, 86400]`.
- **60s manual refresh cooldown:** `?refresh=1` at entry age `0s`, `1s`, `59s` → returns cached entry (skips upstream); at `60s`, `61s` → forces refetch and responds with `X-Orbital-Cache: refreshed`.
- **Bounded eviction:** Inserting entry #33 exceeds `max_entries = 32` → evicts oldest entry. Inserting imagery pushing total `> 64 MB` → evicts oldest entries until within cap.

---

## 5. Browser / WebGL 3D Earth Smoke-Test Checklist

Execute against a running local server (`./bin/orbital-pulse` on `http://127.0.0.1:8080`) with DevTools open (**Console** + **Network** + **Memory** tabs):

- [ ] **Equirectangular UV Alignment (`TC-079`):** Prime Meridian / Equator (`0°, 0°`) sits in the Gulf of Guinea; Americas, Europe, Africa, and India match known ISS (`25544`) ground-track coordinates (confirms WMS `1.1.1` `lon,lat` order).
- [ ] **Zero CORS / CSP / Tainted-Canvas Errors (`TC-080`):** DevTools Console reports 0 CORS rejections, 0 CSP violations, 0 uncaught JS errors, and 0 WebGL warnings while loading base textures, `fire_thermal` overlay, and all 3 GOES previews.
- [ ] **Texture Disposal on Layer Switch (`TC-037`):** Cycle `True Color` → `Infrared` → `Night Lights` → `True Color` 10 times; WebGL texture count stays flat (previous `THREE.Texture` disposed after new texture `onLoad`), and satellite orbit animation does not reset or stall.
- [ ] **30-Min Countdown & Cooldown UX (`TC-040`):** `NEXT SYNC` counts down accurately in tabular mono; `Refresh Now` disables during the 60s cooldown window and resets countdown upon completion.
- [ ] **Satellite Picking & SatNOGS (`TC-028`, `TC-033`):** Click ISS (`25544`), verify orbital track renders, live alt (~400–430 km) & velocity (~7.66 km/s) update continuously, and SatNOGS tab displays real transmitters or honest empty state.
- [ ] **Space Weather & Alerts (`TC-050`, `TC-054`):** Verify Kp gauge (`G0`–`G5`), wind speed/density, X-ray class, SVG sparkline, and explicit empty-alerts copy when no alerts are active.
- [ ] **Honest Unconfigured & Commercial Labels:** Verify FIRMS/Copernicus/MOSDAC show `UNCONFIGURED` (never fake fires/rows) when keys are unset, and all 6 commercial providers show `PAID ENTERPRISE` doc links only.
- [ ] **SSE → Poll Fallback (`TC-071`):** Stop backend, observe badge transition to reconnecting then `SSE: POLL FALLBACK` after 3 errors; restart backend and confirm telemetry resumes cleanly with zero runaway timers.
- [ ] **WebGL Fallback (`TC-032`):** Disable hardware/WebGL context and confirm fallback message renders cleanly without breaking left/right HUD panels.
- [ ] **Reduced Motion & Responsive `<960px`:** Enable `prefers-reduced-motion` (ticker marquee & auto-rotate pause); resize viewport `<960px` (side rails collapse cleanly into drawers with focusable `aria-label` toggles).

---

## 6. Exact Verification Commands (Blood `0.0.26` & Frontend)

```bash
export PATH="$HOME/.blood/bin:$PATH"

# 1. Blood typecheck, lint, offline unit/integration tests, and binary build
blood check
blood lint
blood test --show-output
blood build orbital_pulse.main -o ./bin/orbital-pulse

# 2. Zero-build ES module syntax check
node --check web/*.js

# 3. Lightweight static security checks (run in CI & locally)
git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$' && echo "FAIL: .env committed" || echo "OK: no .env committed"
grep -rnE '\beval\s*\(|new\s+Function\b' web/ && echo "FAIL: dynamic eval in web/" || echo "OK: no eval"
grep -rnE 'innerHTML\s*=' web/ || echo "OK: no innerHTML assignments (manually audit any hit)"
grep -rnE '(FIRMS_MAP_KEY|COPERNICUS_CLIENT_SECRET|MOSDAC_PASS)=[^[:space:]]+' . --exclude='.env.example' && echo "FAIL: hardcoded secret" || echo "OK: no hardcoded secrets"
```

---

## 7. Execution Summary *(Updated by `qa-tester` After Implementation)*

- **Commands Run:** Pending
- **Result:** Pending (`0 executed / 80 planned`)
- **Coverage:** Pending (Targets: `>= 80%` pure Blood logic, `>= 90%` `security.blood`)
- **Defects Found:** None yet
- **Flaky-Test Risks:**
  - Time-dependent cache/cooldown tests must inject `now_epoch_s: u64` rather than reading wall clock or sleeping.
  - GIBS daily-composite availability varies near `00:00 UTC`; backend date-rollback (`TC-035`) must be unit-tested with deterministic mocked fetcher responses, never live network calls in CI.
  - Pre-alpha Blood `0.0.26` `http.tls` handshake or SSE streaming limits may necessitate the documented `curl` fallback (`ADR-0001`) or short-poll fallback (`US-006`).
