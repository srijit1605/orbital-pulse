// Client-side ground-station pass predictions, footprint swath geometry,
// and resilient localStorage persistence for observer coordinates & watchlist.
// Observer coordinates NEVER leave the browser.

import { propagateLatLonAlt } from './orbits.js';

const EARTH_RADIUS_KM = 6371.0;
const DEG2RAD = Math.PI / 180.0;
const RAD2DEG = 180.0 / Math.PI;

export const WATCHLIST_STORAGE_KEY = 'orbital_pulse_watchlist_v1';
export const OBSERVER_STORAGE_KEY = 'orbital_pulse_observer_v1';

export function validateObserver(latRaw, lonRaw, minElevRaw = 10) {
  const lat = Number(latRaw);
  const lon = Number(lonRaw);
  const minElevDeg = Number(minElevRaw);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { ok: false, error: 'Latitude must be a number between -90 and 90.' };
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    return { ok: false, error: 'Longitude must be a number between -180 and 180.' };
  }
  if (!Number.isFinite(minElevDeg) || minElevDeg < 0 || minElevDeg > 85) {
    return { ok: false, error: 'Minimum elevation must be between 0° and 85°.' };
  }
  return {
    ok: true,
    observer: {
      lat: Number(lat.toFixed(4)),
      lon: Number(lon.toFixed(4)),
      minElevDeg: Number(minElevDeg.toFixed(1)),
    },
  };
}

export function safeLoadObserver(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(OBSERVER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const check = validateObserver(parsed?.lat, parsed?.lon, parsed?.minElevDeg ?? 10);
    return check.ok ? check.observer : null;
  } catch {
    return null;
  }
}

export function safeSaveObserver(observer, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return false;
  const check = validateObserver(observer?.lat, observer?.lon, observer?.minElevDeg ?? 10);
  if (!check.ok) return false;
  try {
    storage.setItem(OBSERVER_STORAGE_KEY, JSON.stringify(check.observer));
    return true;
  } catch {
    return false;
  }
}

export function safeLoadWatchlist(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    for (const item of parsed) {
      const id = Number(item);
      if (Number.isInteger(id) && id >= 1 && id <= 999999 && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out.slice(0, 50);
  } catch {
    return [];
  }
}

export function safeSaveWatchlist(ids, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return false;
  try {
    const clean = Array.from(new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 999999))).slice(0, 50);
    storage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

function geodeticToEcef(latDeg, lonDeg, altKm) {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  const r = EARTH_RADIUS_KM + altKm;
  const cosLat = Math.cos(lat);
  return {
    x: r * cosLat * Math.cos(lon),
    y: r * cosLat * Math.sin(lon),
    z: r * Math.sin(lat),
  };
}

/**
 * Computes topocentric azimuth (0-360° clockwise from North), elevation (-90..90°),
 * and slant range (km) from a ground observer to a satellite geodetic position.
 */
export function computeLookAngles(observer, satGeo) {
  const obs = geodeticToEcef(observer.lat, observer.lon, 0);
  const sat = geodeticToEcef(satGeo.lat, satGeo.lon, satGeo.altKm);

  const rx = sat.x - obs.x;
  const ry = sat.y - obs.y;
  const rz = sat.z - obs.z;
  const rangeKm = Math.sqrt(rx * rx + ry * ry + rz * rz);

  const lat = observer.lat * DEG2RAD;
  const lon = observer.lon * DEG2RAD;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);

  // Rotate range vector into local East-North-Up (ENU) frame.
  const east = -sinLon * rx + cosLon * ry;
  const north = -sinLat * cosLon * rx - sinLat * sinLon * ry + cosLat * rz;
  const up = cosLat * cosLon * rx + cosLat * sinLon * ry + sinLat * rz;

  const elevDeg = Math.asin(Math.max(-1, Math.min(1, up / Math.max(1e-9, rangeKm)))) * RAD2DEG;
  let azDeg = Math.atan2(east, north) * RAD2DEG;
  if (azDeg < 0) azDeg += 360.0;

  return { azDeg, elevDeg, rangeKm };
}

export function azimuthToCompass(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const norm = ((Number(deg) % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}

/**
 * Exact Earth central angle (degrees) for a satellite visibility/swath circle
 * at altitude `altKm` and minimum elevation `minElevDeg`.
 */
export function computeFootprintHalfAngleDeg(altKm, minElevDeg = 0) {
  const safeAlt = Math.max(1, Number(altKm) || 400);
  const elRad = Math.max(0, Math.min(85, Number(minElevDeg) || 0)) * DEG2RAD;
  const ratio = (EARTH_RADIUS_KM / (EARTH_RADIUS_KM + safeAlt)) * Math.cos(elRad);
  const rho = Math.acos(Math.max(-1, Math.min(1, ratio))) - elRad;
  return Math.max(0.5, Math.min(89, rho * RAD2DEG));
}

/**
 * Generates surface (lat, lon) points forming a great-circle visibility footprint
 * centered on the sub-satellite point.
 */
export function computeFootprintRingLatLon(latDeg, lonDeg, altKm, minElevDeg = 0, segments = 64) {
  const rho = computeFootprintHalfAngleDeg(altKm, minElevDeg) * DEG2RAD;
  const lat0 = latDeg * DEG2RAD;
  const lon0 = lonDeg * DEG2RAD;
  const sinLat0 = Math.sin(lat0);
  const cosLat0 = Math.cos(lat0);
  const sinRho = Math.sin(rho);
  const cosRho = Math.cos(rho);

  const ring = [];
  for (let i = 0; i < segments; i += 1) {
    const bearing = (i / segments) * 2.0 * Math.PI;
    const lat = Math.asin(Math.max(-1, Math.min(1, sinLat0 * cosRho + cosLat0 * sinRho * Math.cos(bearing))));
    const lon =
      lon0 +
      Math.atan2(
        Math.sin(bearing) * sinRho * cosLat0,
        cosRho - sinLat0 * Math.sin(lat),
      );
    ring.push({
      lat: lat * RAD2DEG,
      lon: (((lon * RAD2DEG) + 540) % 360) - 180,
    });
  }
  return ring;
}

/**
 * Scans ahead up to `hoursAhead` hours to predict upcoming passes above `observer.minElevDeg`.
 */
export function predictPasses(rec, observer, startDate = new Date(), hoursAhead = 24, stepSec = 30, maxPasses = 12) {
  const startMs = startDate.getTime();
  const endMs = startMs + hoursAhead * 3600 * 1000;
  const stepMs = Math.max(10, stepSec) * 1000;
  const minEl = observer.minElevDeg ?? 10;

  const passes = [];
  let inPass = false;
  let aosMs = 0;
  let aosAzDeg = 0;
  let maxMs = 0;
  let maxElDeg = -90;
  let lastLosAzDeg = 0;

  for (let tMs = startMs; tMs <= endMs; tMs += stepMs) {
    const geo = propagateLatLonAlt(rec, new Date(tMs));
    const look = computeLookAngles(observer, geo);

    if (look.elevDeg >= minEl) {
      if (!inPass) {
        inPass = true;
        aosMs = tMs;
        aosAzDeg = look.azDeg;
        maxMs = tMs;
        maxElDeg = look.elevDeg;
      } else if (look.elevDeg > maxElDeg) {
        maxElDeg = look.elevDeg;
        maxMs = tMs;
      }
      lastLosAzDeg = look.azDeg;
    } else if (inPass) {
      inPass = false;
      passes.push({
        norad_cat_id: rec.norad_cat_id,
        object_name: rec.object_name,
        aosMs,
        maxMs,
        losMs: tMs,
        durationSec: Math.max(stepSec, Math.round((tMs - aosMs) / 1000)),
        maxElDeg: Number(maxElDeg.toFixed(1)),
        aosAzDeg: Math.round(aosAzDeg),
        losAzDeg: Math.round(lastLosAzDeg),
      });
      if (passes.length >= maxPasses) break;
    }
  }

  return passes;
}

export function formatRelativeStart(aosMs, nowMs = Date.now()) {
  const diffSec = Math.round((aosMs - nowMs) / 1000);
  if (diffSec <= 0) return 'LIVE NOW';
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  if (h > 0) return `in ${h}h ${m}m`;
  return `in ${m}m`;
}
