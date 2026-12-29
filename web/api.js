// Same-origin API client with structured error handling and SSE -> poll fallback.

const POLL_FALLBACK_INTERVAL_MS = 60000;
const MAX_SSE_ERRORS = 3;

async function fetchJson(path) {
  const resp = await fetch(path, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  const text = await resp.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Invalid JSON from ${path} (HTTP ${resp.status})`);
  }
  if (!resp.ok) {
    const msg = data?.error?.message || data?.error || `HTTP ${resp.status}`;
    const err = new Error(typeof msg === 'string' ? msg : `HTTP ${resp.status}`);
    err.status = resp.status;
    err.payload = data;
    throw err;
  }
  return data;
}

export function getHealth() {
  return fetchJson('/api/health');
}

export function getFeedsStatus() {
  return fetchJson('/api/feeds/status');
}

export function getEarthConfig() {
  return fetchJson('/api/earth/config');
}

export function getSpaceWeather() {
  return fetchJson('/api/space-weather');
}

export function getSatellites(group, limit) {
  const q = new URLSearchParams({ group });
  if (limit) q.set('limit', String(limit));
  return fetchJson(`/api/satellites?${q.toString()}`);
}

export function getSatelliteProfile(noradCatId) {
  const q = new URLSearchParams({ norad_cat_id: String(noradCatId) });
  return fetchJson(`/api/satnogs/satellite?${q.toString()}`);
}

export function getTransmitters(noradCatId) {
  const q = new URLSearchParams({ norad_cat_id: String(noradCatId), alive: 'true', limit: '30' });
  return fetchJson(`/api/satnogs/transmitters?${q.toString()}`);
}

export function getWildfires(region = 'world') {
  const q = new URLSearchParams({ region, limit: '100' });
  return fetchJson(`/api/wildfires?${q.toString()}`);
}

export function getCatalog() {
  return fetchJson('/api/catalog');
}

export function buildImageUrl(layer, refresh = false, dateMode = 'full_day') {
  const q = new URLSearchParams({ layer });
  if (layer === 'true_color' || layer === 'infrared' || layer === 'fire_thermal') {
    q.set('date', dateMode === 'today' ? 'today' : 'full_day');
  }
  if (refresh) q.set('refresh', '1');
  return `/api/proxy/image?${q.toString()}`;
}

export function subscribeTelemetry({ onReady, onFeedsStatus, onSpaceWeather, onConnectionState }) {
  let source = null;
  let errorCount = 0;
  let fallbackTimer = null;
  let closed = false;

  const startFallback = () => {
    if (fallbackTimer || closed) return;
    onConnectionState?.('poll_fallback');
    fallbackTimer = setInterval(async () => {
      try {
        const [feeds, swpc] = await Promise.allSettled([getFeedsStatus(), getSpaceWeather()]);
        if (feeds.status === 'fulfilled') onFeedsStatus?.(feeds.value);
        if (swpc.status === 'fulfilled') onSpaceWeather?.(swpc.value);
      } catch {
        // Keep retrying cleanly
      }
    }, POLL_FALLBACK_INTERVAL_MS);
  };

  if (typeof EventSource === 'undefined') {
    startFallback();
    return () => {
      closed = true;
      if (fallbackTimer) clearInterval(fallbackTimer);
    };
  }

  try {
    let lastOkAt = 0;
    source = new EventSource('/api/stream');
    source.addEventListener('ready', (ev) => {
      errorCount = 0;
      lastOkAt = Date.now();
      onConnectionState?.('live');
      try {
        onReady?.(JSON.parse(ev.data));
      } catch {
        // Ignore malformed frame
      }
    });
    source.addEventListener('feeds_status', (ev) => {
      errorCount = 0;
      lastOkAt = Date.now();
      onConnectionState?.('live');
      try {
        onFeedsStatus?.(JSON.parse(ev.data));
      } catch {
        // Ignore malformed frame
      }
    });
    source.addEventListener('space_weather', (ev) => {
      errorCount = 0;
      lastOkAt = Date.now();
      onConnectionState?.('live');
      try {
        onSpaceWeather?.(JSON.parse(ev.data));
      } catch {
        // Ignore malformed frame
      }
    });
    source.onerror = () => {
      // Short-poll SSE endpoints intentionally close after each snapshot and
      // reconnect via `retry: 15000`; stay LIVE if we just got fresh data.
      if (lastOkAt && Date.now() - lastOkAt < 35000) {
        onConnectionState?.('live');
        return;
      }
      errorCount += 1;
      if (errorCount >= MAX_SSE_ERRORS) {
        source.close();
        source = null;
        startFallback();
      } else {
        onConnectionState?.('reconnecting');
      }
    };
  } catch {
    startFallback();
  }

  return () => {
    closed = true;
    if (source) source.close();
    if (fallbackTimer) clearInterval(fallbackTimer);
  };
}
