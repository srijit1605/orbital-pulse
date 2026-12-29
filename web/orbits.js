// Client-side orbital propagation via pinned satellite.js@5.0.0 ESM
// with deterministic circular-Kepler fallback if the CDN module is offline.

const EARTH_RADIUS_KM = 6371.0;
const DEG2RAD = Math.PI / 180.0;
const RAD2DEG = 180.0 / Math.PI;
const MU_EARTH_KM3_S2 = 398600.4418;

let satLib = null;

export async function initOrbitLibrary() {
  try {
    satLib = await import('https://cdn.jsdelivr.net/npm/satellite.js@5.0.0/+esm');
    return 'sgp4';
  } catch {
    satLib = null;
    return 'kepler_fallback';
  }
}

export function buildSatRecord(gp, group) {
  let satrec = null;
  if (satLib && typeof satLib.json2satrec === 'function') {
    try {
      satrec = satLib.json2satrec({
        OBJECT_NAME: gp.object_name,
        OBJECT_ID: gp.object_id,
        EPOCH: gp.epoch,
        MEAN_MOTION: gp.mean_motion,
        ECCENTRICITY: gp.eccentricity,
        INCLINATION: gp.inclination,
        RA_OF_ASC_NODE: gp.ra_of_asc_node,
        ARG_OF_PERICENTER: gp.arg_of_pericenter,
        MEAN_ANOMALY: gp.mean_anomaly,
        EPHEMERIS_TYPE: gp.ephemeris_type,
        CLASSIFICATION_TYPE: gp.classification_type,
        NORAD_CAT_ID: gp.norad_cat_id,
        ELEMENT_SET_NO: gp.element_set_no,
        REV_AT_EPOCH: gp.rev_at_epoch,
        BSTAR: gp.bstar,
        MEAN_MOTION_DOT: gp.mean_motion_dot,
        MEAN_MOTION_DDOT: gp.mean_motion_ddot,
      });
    } catch {
      satrec = null;
    }
  }
  const periodMin = gp.mean_motion > 0 ? 1440.0 / gp.mean_motion : 92.0;
  return {
    id: `${group}:${gp.norad_cat_id}`,
    norad_cat_id: gp.norad_cat_id,
    object_id: gp.object_id || '',
    object_name: gp.object_name,
    group,
    inclination: gp.inclination || 0,
    raan: gp.ra_of_asc_node || 0,
    argp: gp.arg_of_pericenter || 0,
    mean_anomaly: gp.mean_anomaly || 0,
    mean_motion: gp.mean_motion || 15.0,
    epoch_ms: Date.parse(`${gp.epoch}Z`) || Date.now(),
    period_min: periodMin,
    satrec,
  };
}

function gmstRadians(date) {
  const jd = date.getTime() / 86400000.0 + 2440587.5;
  const d = jd - 2451545.0;
  const deg = (280.46061837 + 360.98564736629 * d) % 360.0;
  return (deg < 0 ? deg + 360.0 : deg) * DEG2RAD;
}

function keplerFallback(rec, date) {
  const nRadPerSec = (rec.mean_motion * 2.0 * Math.PI) / 86400.0;
  const aKm = Math.cbrt(MU_EARTH_KM3_S2 / Math.max(1e-12, nRadPerSec * nRadPerSec));
  const altKm = Math.max(150.0, aKm - EARTH_RADIUS_KM);
  const velKmS = Math.sqrt(MU_EARTH_KM3_S2 / aKm);

  const dtSec = (date.getTime() - rec.epoch_ms) / 1000.0;
  const u = (rec.argp + rec.mean_anomaly) * DEG2RAD + nRadPerSec * dtSec;
  const inc = rec.inclination * DEG2RAD;
  const raan = rec.raan * DEG2RAD;

  const cosO = Math.cos(raan);
  const sinO = Math.sin(raan);
  const cosU = Math.cos(u);
  const sinU = Math.sin(u);
  const cosI = Math.cos(inc);
  const sinI = Math.sin(inc);

  const xEci = aKm * (cosO * cosU - sinO * sinU * cosI);
  const yEci = aKm * (sinO * cosU + cosO * sinU * cosI);
  const zEci = aKm * (sinU * sinI);

  const lat = Math.asin(Math.max(-1, Math.min(1, zEci / aKm))) * RAD2DEG;
  let lon = (Math.atan2(yEci, xEci) - gmstRadians(date)) * RAD2DEG;
  lon = ((lon + 540.0) % 360.0) - 180.0;

  return { lat, lon, altKm, velKmS };
}

export function propagateLatLonAlt(rec, date) {
  if (satLib && rec.satrec) {
    try {
      const pv = satLib.propagate(rec.satrec, date);
      if (pv && pv.position && pv.velocity) {
        const gmst = satLib.gstime(date);
        const geo = satLib.eciToGeodetic(pv.position, gmst);
        const lat = satLib.degreesLat(geo.latitude);
        const lon = satLib.degreesLong(geo.longitude);
        const altKm = geo.height;
        const v = pv.velocity;
        const velKmS = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
        if (Number.isFinite(lat) && Number.isFinite(lon) && Number.isFinite(altKm)) {
          return { lat, lon, altKm, velKmS };
        }
      }
    } catch {
      // Fall back to Keplerian estimate
    }
  }
  return keplerFallback(rec, date);
}

// Convert geodetic (lat, lon, altKm) to Three.js right-handed Y-up sphere coordinates.
// Matches SphereGeometry UV mapping (prime meridian / equator aligned).
export function latLonAltToCartesian(latDeg, lonDeg, altKm, globeRadius = 1.0) {
  const scaledAlt = Math.min(0.65, Math.max(0.015, (altKm / EARTH_RADIUS_KM) * 0.65));
  const r = globeRadius + scaledAlt;
  const phi = (90.0 - latDeg) * DEG2RAD;
  const theta = (lonDeg + 180.0) * DEG2RAD;
  const x = -r * Math.sin(phi) * Math.cos(theta);
  const y = r * Math.cos(phi);
  const z = r * Math.sin(phi) * Math.sin(theta);
  return { x, y, z };
}

export function computeOrbitTrack(rec, startDate, segments = 96) {
  const pts = [];
  const periodMs = Math.max(20, Math.min(1800, rec.period_min)) * 60000.0;
  for (let i = 0; i <= segments; i += 1) {
    const t = new Date(startDate.getTime() + (i / segments) * periodMs);
    const geo = propagateLatLonAlt(rec, t);
    pts.push(latLonAltToCartesian(geo.lat, geo.lon, geo.altKm, 1.0));
  }
  return pts;
}
