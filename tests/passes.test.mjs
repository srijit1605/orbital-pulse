import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateObserver,
  safeLoadObserver,
  safeSaveObserver,
  safeLoadWatchlist,
  safeSaveWatchlist,
  computeLookAngles,
  azimuthToCompass,
  computeFootprintHalfAngleDeg,
  computeFootprintRingLatLon,
  predictPasses,
} from '../web/passes.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('validateObserver enforces coordinate and elevation bounds', () => {
  const ok = validateObserver(28.6139, 77.209, 15);
  assert.equal(ok.ok, true);
  assert.equal(ok.observer.lat, 28.6139);
  assert.equal(ok.observer.lon, 77.209);
  assert.equal(ok.observer.minElevDeg, 15);

  assert.equal(validateObserver(91, 0, 10).ok, false);
  assert.equal(validateObserver(-90.1, 0, 10).ok, false);
  assert.equal(validateObserver(0, 181, 10).ok, false);
  assert.equal(validateObserver(0, -181, 10).ok, false);
  assert.equal(validateObserver(0, 0, 90).ok, false);
  assert.equal(validateObserver('bad', 0, 10).ok, false);
});

test('localStorage helpers handle persistence, disabled storage, and corrupt JSON', () => {
  const store = memoryStorage();
  assert.equal(safeSaveObserver({ lat: 19.076, lon: 72.8777, minElevDeg: 10 }, store), true);
  assert.deepEqual(safeLoadObserver(store), { lat: 19.076, lon: 72.8777, minElevDeg: 10 });

  assert.equal(safeSaveWatchlist([25544, 25544, -5, 43013, 'abc'], store), true);
  assert.deepEqual(safeLoadWatchlist(store), [25544, 43013]);

  // Corrupted JSON and missing storage should never throw
  store.setItem('orbital_pulse_observer_v1', '{broken');
  store.setItem('orbital_pulse_watchlist_v1', 'not-an-array');
  assert.equal(safeLoadObserver(store), null);
  assert.deepEqual(safeLoadWatchlist(store), []);
  assert.equal(safeLoadObserver(null), null);
  assert.deepEqual(safeLoadWatchlist(null), []);
});

test('computeLookAngles computes zenith, antipodal, and cardinal directions', () => {
  const obs = { lat: 0, lon: 0 };
  const zenith = computeLookAngles(obs, { lat: 0, lon: 0, altKm: 420 });
  assert.ok(zenith.elevDeg > 89.9, `expected ~90° elevation, got ${zenith.elevDeg}`);
  assert.ok(Math.abs(zenith.rangeKm - 420) < 0.1);

  const antipode = computeLookAngles(obs, { lat: 0, lon: 180, altKm: 420 });
  assert.ok(antipode.elevDeg < -80);

  const north = computeLookAngles(obs, { lat: 5, lon: 0, altKm: 420 });
  assert.equal(azimuthToCompass(north.azDeg), 'N');

  const east = computeLookAngles(obs, { lat: 0, lon: 5, altKm: 420 });
  assert.equal(azimuthToCompass(east.azDeg), 'E');
});

test('footprint geometry returns finite ring around sub-satellite point', () => {
  const halfAngle = computeFootprintHalfAngleDeg(420, 0);
  assert.ok(halfAngle > 18 && halfAngle < 22, `expected ~20° ISS horizon half-angle, got ${halfAngle}`);

  const ring = computeFootprintRingLatLon(28.6, 77.2, 420, 0, 48);
  assert.equal(ring.length, 48);
  for (const pt of ring) {
    assert.ok(Number.isFinite(pt.lat) && pt.lat >= -90 && pt.lat <= 90);
    assert.ok(Number.isFinite(pt.lon) && pt.lon >= -180 && pt.lon <= 180);
  }
});

test('predictPasses finds upcoming ISS-like passes within 24 hours', () => {
  const start = new Date('2026-12-30T12:00:00Z');
  const issLike = {
    norad_cat_id: 25544,
    object_name: 'ISS (ZARYA)',
    inclination: 51.64,
    raan: 45,
    argp: 10,
    mean_anomaly: 0,
    mean_motion: 15.5,
    epoch_ms: start.getTime(),
    period_min: 92.9,
    satrec: null, // exercise deterministic Kepler fallback
  };
  const observer = { lat: 28.6139, lon: 77.209, minElevDeg: 10 };
  const passes = predictPasses(issLike, observer, start, 24, 30, 12);
  assert.ok(passes.length >= 1, 'expected at least 1 pass over Delhi in 24h');
  for (const p of passes) {
    assert.ok(p.maxElDeg >= 10 && p.maxElDeg <= 90);
    assert.ok(p.losMs > p.aosMs);
    assert.ok(p.durationSec > 0);
  }
});
