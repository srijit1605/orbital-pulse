# Sprint 02 Plan — Option A: Harden, Vendor & Verify v1.0

- **Dates:** 2026-12-30 to 2027-01-13
- **Sprint Goal:** Harden Orbital Pulse v1.0 for reliable offline and public container deployment: vendor `three` + `satellite.js` for strict `script-src 'self'`, add `ETag`/`304` + sanitized `/api/health` counters, pin GitHub Actions SHAs, add `Dockerfile.vercel` + live HTTP binary smoke checks in CI, and reconcile Sprint 01 agile artifacts.
- **Status:** In Progress

## Selected Items

| ID | Task | Owner | Status |
| :--- | :--- | :--- | :--- |
| OPT-A1 | Reconcile `backlog.md`, write `retros/sprint-01.md`, document `sprint-02.md` | `scrum-master` | Done |
| OPT-A2 | Vendor `three@0.172.0` + `OrbitControls` + `satellite.js@5.0.0` in `web/vendor/` with SHA-256 manifest; tighten CSP to `script-src 'self'` | `developer` + `code-security-reviewer` | Done |
| OPT-A3 | Add overflow-safe strong `ETag` / `If-None-Match` (`304`) + immutable vendor caching + `/api/health` request/304/error counters | `developer` + `qa-tester` | Done |
| OPT-A4 | Pin all GitHub Actions to 40-char commit SHAs, forbid `cdn.jsdelivr.net` in CI web checks, add `docker-smoke` job | `devops-cicd` | Done |
| OPT-A5 | Add `scripts/smoke-test.mjs` testing live compiled binary (CSP, ETag/304, 405, traversal, catalog, health counters) | `qa-tester` | Done |

## Explicitly Deferred to Future Sprints
- `US-008` ground-station pass predictions & saved watchlist (Option B)
- Live Copernicus Data Space & ISRO MOSDAC OAuth/STAC fetchers + persistent multi-frame timelapse cache (Option C)
- Replacing Blood's single-threaded accept loop with concurrent worker architecture
