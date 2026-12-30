// Safe DOM helpers for mission-control HUD (zero unsafe innerHTML).

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function statusPillClass(status) {
  if (status === 'ok' || status === 'live') return 'pill pill-ok';
  if (status === 'stale' || status === 'degraded' || status === 'unconfigured' || status === 'poll_fallback' || status === 'reconnecting') {
    return 'pill pill-warn';
  }
  if (status === 'error') return 'pill pill-err';
  return 'pill pill-muted';
}

export function renderWatchlist(watchlistIds, allRecords, onSelectSat, onRemoveId) {
  const container = document.getElementById('watchlist-container');
  const countEl = document.getElementById('watchlist-count');
  if (countEl) countEl.textContent = String(watchlistIds.length);
  if (!container) return;
  clear(container);

  if (!watchlistIds.length) {
    container.appendChild(el('p', 'meta-note muted', 'No bookmarked satellites yet. Click ★ Watch on any satellite to track its passes.'));
    return;
  }

  for (const noradId of watchlistIds) {
    const rec = allRecords.find((r) => r.norad_cat_id === noradId);
    const row = el('div', 'watchlist-row');
    const selectBtn = el('button', 'link-btn mono watchlist-pick', rec ? rec.object_name : `NORAD ${noradId}`);
    selectBtn.type = 'button';
    if (rec) {
      selectBtn.addEventListener('click', () => onSelectSat(rec));
    } else {
      selectBtn.disabled = true;
      selectBtn.title = 'Enable the matching satellite group to load this object';
    }
    const removeBtn = el('button', 'mini-btn mono', '×');
    removeBtn.type = 'button';
    removeBtn.setAttribute('aria-label', `Remove NORAD ${noradId} from watchlist`);
    removeBtn.addEventListener('click', () => onRemoveId(noradId));
    row.appendChild(selectBtn);
    row.appendChild(removeBtn);
    container.appendChild(row);
  }
}

export function renderPassesList(passes, observer, hasTargets, onSelectSatId, formatRelativeStart, azimuthToCompass) {
  const container = document.getElementById('passes-list');
  if (!container) return;
  clear(container);

  if (!observer) {
    container.appendChild(el('p', 'meta-note muted', 'Save an observer latitude & longitude above to predict upcoming passes.'));
    return;
  }
  if (!hasTargets) {
    container.appendChild(el('p', 'meta-note muted', 'Watchlist is empty and no satellite is selected. Select or watch a satellite first.'));
    return;
  }
  if (!passes.length) {
    container.appendChild(el('p', 'meta-note muted', `No passes above ${observer.minElevDeg}° in the next 24 hours.`));
    return;
  }

  for (const p of passes) {
    const card = el('button', 'pass-card');
    card.type = 'button';
    card.addEventListener('click', () => onSelectSatId(p.norad_cat_id));

    const head = el('div', 'pass-head');
    head.appendChild(el('span', 'pass-name mono', p.object_name));
    const elBadge = el('span', p.maxElDeg >= 40 ? 'pill pill-ok mono' : 'pill pill-outline mono', `${p.maxElDeg}° MAX`);
    head.appendChild(elBadge);

    const aosStr = new Date(p.aosMs).toISOString().slice(11, 16);
    const meta = el('div', 'pass-meta mono muted');
    const rel = formatRelativeStart(p.aosMs);
    const durMin = Math.max(1, Math.round(p.durationSec / 60));
    meta.textContent = `AOS ${aosStr}Z (${rel}) · ${durMin}m · ${azimuthToCompass(p.aosAzDeg)} → ${azimuthToCompass(p.losAzDeg)}`;

    card.appendChild(head);
    card.appendChild(meta);
    container.appendChild(card);
  }
}

export function updateWatchButtons(isWatched) {
  const label = isWatched ? '★ Watching' : '☆ Watch';
  for (const id of ['sat-watch-btn', 'pop-watch-btn']) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    btn.textContent = label;
    btn.setAttribute('aria-pressed', String(isWatched));
    btn.classList.toggle('active', isWatched);
  }
}

export function formatMmSs(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function setConnectionBadge(state) {
  const badge = document.getElementById('conn-badge');
  if (!badge) return;
  const labelMap = {
    live: 'LIVE',
    poll_fallback: 'POLL FALLBACK',
    reconnecting: 'RECONNECTING',
    degraded: 'DEGRADED',
    error: 'OFFLINE',
  };
  badge.textContent = labelMap[state] || String(state).toUpperCase();
  badge.className = statusPillClass(state);
}

export function renderFeedsStatus(payload) {
  const container = document.getElementById('feeds-list');
  if (!container) return;
  clear(container);

  const feeds = payload?.feeds || [];
  if (!feeds.length) {
    container.appendChild(el('p', 'meta-note muted', 'No feed status reported yet.'));
    return;
  }

  for (const f of feeds) {
    const row = el('div', 'feed-item');
    const meta = el('div', 'feed-meta');
    meta.appendChild(el('span', 'feed-name', f.name));
    let subText = f.tier === 'env_key' && !f.configured
      ? `Set: ${(f.required_env || []).join(', ')}`
      : f.last_updated
        ? `Updated ${f.last_updated.slice(11, 16)} UTC`
        : `${f.ttl_seconds}s TTL`;
    if (f.error && f.status !== 'unconfigured') {
      subText = f.error;
    }
    meta.appendChild(el('span', 'feed-sub mono', subText));

    const pill = el('span', statusPillClass(f.status), f.status);
    if (f.error) pill.title = f.error;
    row.appendChild(meta);
    row.appendChild(pill);
    container.appendChild(row);
  }
}

function safeHttpsUrl(url) {
  if (typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export function safeProxyImageUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('/api/proxy/image?')) return null;
  return url;
}

export function renderCatalog(payload) {
  const container = document.getElementById('catalog-list');
  if (!container) return;
  clear(container);

  const providers = payload?.commercial_providers || [];
  for (const p of providers) {
    const safeHref = safeHttpsUrl(p.docs_url);
    if (!safeHref) continue;
    const card = el('a', 'catalog-card');
    card.href = safeHttpsUrl(p.docs_url);
    card.target = '_blank';
    card.rel = 'noopener noreferrer';

    const head = el('div', 'catalog-card-head');
    head.appendChild(el('span', '', p.name));
    head.appendChild(el('span', 'pill pill-enterprise', 'PAID ENTERPRISE'));
    card.appendChild(head);
    card.appendChild(el('p', '', p.resolution_summary));
    container.appendChild(card);
  }
}

export function renderSpaceWeather(sw) {
  const pill = document.getElementById('swpc-status-pill');
  const updated = document.getElementById('swpc-updated');
  const kpEl = document.getElementById('swpc-kp');
  const scaleEl = document.getElementById('swpc-scale');
  const flareEl = document.getElementById('swpc-flare');
  const fluxEl = document.getElementById('swpc-flux');
  const speedEl = document.getElementById('swpc-speed');
  const densityEl = document.getElementById('swpc-density');
  const tempEl = document.getElementById('swpc-temp');
  const alertsList = document.getElementById('swpc-alerts-list');
  const spark = document.getElementById('kp-sparkline');

  if (!sw) return;
  if (pill) {
    pill.textContent = (sw.status || 'unknown').toUpperCase();
    pill.className = statusPillClass(sw.status);
  }
  if (updated) {
    updated.textContent = sw.last_updated ? `${sw.last_updated.slice(11, 16)} UTC` : '--';
  }
  if (sw.kp_index) {
    kpEl.textContent = Number(sw.kp_index.kp).toFixed(2);
    scaleEl.textContent = sw.kp_index.scale || 'G0';
    document.getElementById('tick-kp').textContent = `${Number(sw.kp_index.kp).toFixed(1)} (${sw.kp_index.scale})`;
  } else {
    kpEl.textContent = '--';
    scaleEl.textContent = '--';
  }
  if (sw.xray_flux) {
    flareEl.textContent = sw.xray_flux.flare_class || '--';
    fluxEl.textContent = `${Number(sw.xray_flux.flux_wm2).toExponential(1)} W/m²`;
    document.getElementById('tick-xray').textContent = sw.xray_flux.flare_class || '--';
  } else {
    flareEl.textContent = '--';
    fluxEl.textContent = '--';
  }
  if (sw.solar_wind) {
    const spd = sw.solar_wind.speed_km_s;
    const den = sw.solar_wind.density_p_cm3;
    const tmp = sw.solar_wind.temperature_k;
    speedEl.textContent = spd !== null && spd !== undefined ? `${Math.round(spd)} km/s` : '--';
    densityEl.textContent = den !== null && den !== undefined ? `${Number(den).toFixed(1)} p/cm³` : '--';
    tempEl.textContent = tmp !== null && tmp !== undefined ? Math.round(tmp).toLocaleString() : '--';
    document.getElementById('tick-wind').textContent = spd ? `${Math.round(spd)} km/s` : '--';
  } else {
    speedEl.textContent = '--';
    densityEl.textContent = '--';
    tempEl.textContent = '--';
  }

  // Kp sparkline SVG
  if (spark) {
    while (spark.firstChild) spark.removeChild(spark.firstChild);
    const series = sw.kp_index?.series || [];
    if (series.length >= 2) {
      const w = 260;
      const h = 64;
      const barW = Math.max(4, w / series.length - 3);
      series.forEach((pt, idx) => {
        const val = Math.max(0, Math.min(9, Number(pt.kp) || 0));
        const bh = Math.max(3, (val / 9) * (h - 10));
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', String(idx * (w / series.length) + 1));
        rect.setAttribute('y', String(h - bh - 2));
        rect.setAttribute('width', String(barW));
        rect.setAttribute('height', String(bh));
        rect.setAttribute('rx', '2');
        rect.setAttribute('fill', val >= 5 ? '#f87171' : val >= 4 ? '#fbbf24' : '#38d9f5');
        spark.appendChild(rect);
      });
    }
  }

  // Alerts list & bottom ticker
  if (alertsList) {
    clear(alertsList);
    const alerts = sw.alerts || [];
    if (!alerts.length) {
      alertsList.appendChild(el('p', 'meta-note muted', 'No active geomagnetic or solar alerts.'));
      document.getElementById('ticker-content').textContent = 'NOMINAL — No active NOAA SWPC geomagnetic or solar alerts.';
    } else {
      for (const a of alerts.slice(0, 12)) {
        const card = el('div', `alert-card alert-${a.severity || 'info'}`);
        const head = el('div', 'swpc-header');
        head.appendChild(el('strong', 'mono', a.product_id || 'SWPC'));
        head.appendChild(el('span', 'mono muted', (a.issue_datetime || '').slice(0, 16)));
        card.appendChild(head);
        card.appendChild(el('p', 'meta-note', a.summary || ''));
        alertsList.appendChild(card);
      }
      const joined = alerts.slice(0, 6).map((a) => `[${a.product_id}] ${a.summary}`).join('   •   ');
      document.getElementById('ticker-content').textContent = `${joined}   •   ${joined}`;
    }
  }
}

export function renderGoesPreviews(previews, onOpenModal) {
  const container = document.getElementById('goes-cards');
  if (!container) return;
  clear(container);

  for (const p of previews || []) {
    const safeSrc = safeProxyImageUrl(p.proxy_url);
    if (!safeSrc) continue;
    const safeHdSrc = safeProxyImageUrl(p.hd_proxy_url) || safeSrc;
    const card = el('div', 'goes-card');
    const img = el('img');
    img.src = safeSrc;
    img.alt = p.label;
    img.width = 678;
    img.height = 678;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => {
      if (img.dataset.retryShown === '1') return;
      img.dataset.retryShown = '1';
      img.alt = `${p.label} unavailable`;
      foot.appendChild(el('span', 'pill pill-warn', 'RETRY'));
    });

    const foot = el('div', 'goes-card-foot');
    foot.appendChild(el('span', 'mono', p.label));
    foot.appendChild(el('span', 'muted mono', p.update_cadence));

    card.appendChild(img);
    card.appendChild(foot);
    card.addEventListener('click', () => onOpenModal?.(p.label, safeHdSrc));
    container.appendChild(card);
  }
}

export function renderWildfires(payload) {
  const container = document.getElementById('firms-content');
  if (!container) return;
  clear(container);

  if (!payload) {
    container.appendChild(el('div', 'skeleton'));
    return;
  }

  if (payload.status === 'unconfigured') {
    const box = el('div', 'unconfigured-box');
    box.appendChild(el('span', 'pill pill-warn', 'UNCONFIGURED'));
    box.appendChild(el('p', 'meta-note', payload.error || 'Set FIRMS_MAP_KEY to enable live hotspot vectors.'));
    box.appendChild(el('p', 'meta-note mono', 'Env var: FIRMS_MAP_KEY'));
    container.appendChild(box);
    return;
  }

  if (payload.status === 'error') {
    const box = el('div', 'unconfigured-box');
    box.appendChild(el('span', 'pill pill-err', 'ERROR'));
    box.appendChild(el('p', 'meta-note', payload.error || 'Unable to load FIRMS data.'));
    container.appendChild(box);
    return;
  }

  const hotspots = payload.hotspots || [];
  if (!hotspots.length) {
    container.appendChild(el('p', 'meta-note muted', `No hotspots returned for ${payload.region}.`));
    return;
  }

  for (const h of hotspots.slice(0, 40)) {
    const lat = Number.isFinite(Number(h.lat)) ? Number(h.lat).toFixed(2) : '--';
    const lon = Number.isFinite(Number(h.lon)) ? Number(h.lon).toFixed(2) : '--';
    const frp = Number.isFinite(Number(h.frp)) ? Number(h.frp).toFixed(1) : '--';
    const card = el('div', 'hotspot-card mono');
    card.appendChild(el('div', '', `${lat}°, ${lon}°  ·  FRP ${frp}`));
    card.appendChild(el('div', 'muted', `${h.acq_date} ${h.acq_time} UTC  ·  ${(h.confidence || 'nominal').toUpperCase()}`));
    container.appendChild(card);
  }
}

export function renderTransmitters(noradId, payload, errorMsg) {
  const container = document.getElementById('tx-list');
  if (!container) return;
  clear(container);

  if (errorMsg) {
    container.appendChild(el('p', 'meta-note', `Transmitters unavailable: ${errorMsg}`));
    return;
  }
  const txs = payload?.transmitters || [];
  if (!txs.length) {
    container.appendChild(el('p', 'meta-note muted', `No active transmitters recorded in SatNOGS for NORAD ${noradId}.`));
    return;
  }
  for (const tx of txs.slice(0, 12)) {
    const card = el('div', 'tx-card');
    card.appendChild(el('div', '', tx.description || tx.tx_type));
    const dl = tx.downlink_low_hz ? `${(tx.downlink_low_hz / 1e6).toFixed(3)} MHz` : '—';
    const mode = tx.mode || '—';
    card.appendChild(el('div', 'meta-note mono', `DL ${dl}  ·  ${mode}  ·  ${tx.status}`));
    container.appendChild(card);
  }
}

const GROUP_COLORS = {
  stations: '#38d9f5',
  weather: '#4ade80',
  visual: '#fbbf24',
  starlink: '#818cf8',
};

const COUNTRY_NAMES = {
  US: 'United States',
  RU: 'Russia',
  CN: 'China',
  JP: 'Japan',
  IN: 'India',
  EU: 'Europe',
  ESA: 'ESA',
  FR: 'France',
  DE: 'Germany',
  GB: 'United Kingdom',
  CA: 'Canada',
  KR: 'South Korea',
  BR: 'Brazil',
  IL: 'Israel',
  IT: 'Italy',
  ES: 'Spain',
  AR: 'Argentina',
  TR: 'Turkey',
  UA: 'Ukraine',
  AU: 'Australia',
  TW: 'Taiwan',
  SA: 'Saudi Arabia',
  AE: 'UAE',
  SG: 'Singapore',
};

function formatCountries(raw) {
  if (!raw || raw === 'None') return 'Unknown';
  const parts = String(raw)
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  if (!parts.length) return 'Unknown';
  return parts.map((code) => (COUNTRY_NAMES[code] ? `${COUNTRY_NAMES[code]} (${code})` : code)).join(', ');
}

function launchYearFromCospar(objectId) {
  if (typeof objectId !== 'string' || !/^\d{4}-/.test(objectId)) return null;
  return objectId.slice(0, 4);
}

export function renderSatelliteDirectory(records, query, selectedId, onSelect) {
  const listEl = document.getElementById('sat-list');
  const countEl = document.getElementById('sat-dir-count');
  if (!listEl) return;
  clear(listEl);

  const q = String(query || '').trim().toLowerCase();
  const filtered = (records || []).filter((r) => {
    if (!q) return true;
    return (
      String(r.object_name || '').toLowerCase().includes(q) ||
      String(r.norad_cat_id || '').includes(q) ||
      String(r.group || '').toLowerCase().includes(q)
    );
  });

  if (countEl) {
    countEl.textContent = q
      ? `${filtered.length} / ${records.length} match`
      : `${records.length} loaded`;
  }

  if (!filtered.length) {
    listEl.appendChild(el('p', 'meta-note muted', q ? 'No satellites match your search.' : 'Enable a satellite group on the left rail.'));
    return;
  }

  const sorted = [...filtered].sort((a, b) => {
    if (a.norad_cat_id === 25544) return -1;
    if (b.norad_cat_id === 25544) return 1;
    return String(a.object_name || '').localeCompare(String(b.object_name || ''));
  });

  for (const rec of sorted.slice(0, 150)) {
    const row = el('button', `sat-row${rec.id === selectedId ? ' active' : ''}`);
    row.type = 'button';
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(rec.id === selectedId));

    const left = el('div', 'sat-row-left');
    const dot = el('span', 'group-dot');
    dot.style.background = GROUP_COLORS[rec.group] || '#38d9f5';
    left.appendChild(dot);
    left.appendChild(el('span', 'sat-row-name', rec.object_name));

    const right = el('span', 'sat-row-id mono muted', String(rec.norad_cat_id));
    row.appendChild(left);
    row.appendChild(right);
    row.addEventListener('click', () => onSelect?.(rec));
    listEl.appendChild(row);
  }
  if (sorted.length > 150) {
    listEl.appendChild(el('p', 'meta-note muted', `Showing first 150 of ${sorted.length} — use search to filter.`));
  }
}

export function showSatellitePopover(rec, geo, point) {
  const pop = document.getElementById('sat-popover');
  if (!pop || !rec) return;

  const dot = document.getElementById('pop-group-dot');
  if (dot) dot.style.background = GROUP_COLORS[rec.group] || '#38d9f5';
  document.getElementById('pop-sat-name').textContent = rec.object_name;
  document.getElementById('pop-group-badge').textContent = String(rec.group || 'SAT').toUpperCase();
  document.getElementById('pop-norad').textContent = `NORAD ${rec.norad_cat_id}`;
  document.getElementById('pop-status').textContent = 'IN ORBIT';
  document.getElementById('pop-status').className = 'pill pill-ok mono';
  document.getElementById('pop-country').textContent = 'Loading...';
  const yearFallback = launchYearFromCospar(rec.object_id);
  document.getElementById('pop-launched').textContent = yearFallback ? `${yearFallback} (COSPAR)` : '--';
  document.getElementById('pop-cospar').textContent = rec.object_id || '--';
  document.getElementById('pop-operator').textContent = '--';
  document.getElementById('pop-inc').textContent = `${rec.inclination.toFixed(2)}°`;
  document.getElementById('pop-period').textContent = `${rec.period_min.toFixed(1)} min`;
  document.getElementById('pop-alt-names').classList.add('hidden');
  document.getElementById('pop-alt-names').textContent = '';
  const link = document.getElementById('pop-website');
  link.classList.add('hidden');
  link.removeAttribute('href');

  updatePopoverTelemetry(rec, geo);
  pop.classList.remove('hidden');

  // Position near clicked dot when coordinates are provided, clamped inside viewport.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pw = pop.offsetWidth || 310;
  const ph = pop.offsetHeight || 260;
  if (point && Number.isFinite(point.clientX) && Number.isFinite(point.clientY)) {
    const left = Math.max(16, Math.min(vw - pw - 16, point.clientX + 18));
    const top = Math.max(60, Math.min(vh - ph - 48, point.clientY - 24));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    pop.style.transform = 'none';
  } else {
    pop.style.left = '50%';
    pop.style.top = '50%';
    pop.style.transform = 'translate(-50%, -50%)';
  }
}

export function hideSatellitePopover() {
  document.getElementById('sat-popover')?.classList.add('hidden');
}

export function updatePopoverTelemetry(rec, geo) {
  if (!rec || !geo) return;
  document.getElementById('pop-pos').textContent = `${geo.lat.toFixed(2)}°, ${geo.lon.toFixed(2)}°`;
  document.getElementById('pop-alt-vel').textContent = `${Math.round(geo.altKm)} km · ${geo.velKmS.toFixed(2)} km/s`;
}

export function hydrateSatelliteProfile(rec, profile, errMsg) {
  const countryEl = document.getElementById('sat-country');
  const popCountry = document.getElementById('pop-country');
  if (errMsg || !profile || profile.status === 'error') {
    if (countryEl) countryEl.textContent = 'Unavailable';
    if (popCountry) popCountry.textContent = 'Unavailable';
    return;
  }

  const countryText = formatCountries(profile.countries);
  if (countryEl) countryEl.textContent = countryText;
  if (popCountry) popCountry.textContent = countryText;

  const launchedText = profile.launched
    ? String(profile.launched).slice(0, 10)
    : (launchYearFromCospar(rec?.object_id) ? `${launchYearFromCospar(rec.object_id)} (COSPAR)` : 'Unknown');
  document.getElementById('pop-launched').textContent = launchedText;
  document.getElementById('pop-operator').textContent = profile.operator || 'Unknown';

  const statusEl = document.getElementById('pop-status');
  if (profile.sat_status) {
    const label = String(profile.sat_status).toUpperCase();
    statusEl.textContent = label;
    statusEl.className = label.includes('ORBIT') ? 'pill pill-ok mono' : 'pill pill-warn mono';
  }

  const altNamesEl = document.getElementById('pop-alt-names');
  if (profile.alt_names && String(profile.alt_names).trim()) {
    altNamesEl.textContent = `AKA: ${profile.alt_names}`;
    altNamesEl.classList.remove('hidden');
  }

  const link = document.getElementById('pop-website');
  const safeSite = safeHttpsUrl(profile.website);
  if (safeSite) {
    link.href = safeHttpsUrl(profile.website);
    link.classList.remove('hidden');
  } else {
    link.classList.add('hidden');
    link.removeAttribute('href');
  }
}

export function updateSelectedSatelliteTelemetry(rec, geo) {
  if (!rec || !geo) return;
  document.getElementById('sat-empty-state').classList.add('hidden');
  document.getElementById('sat-detail').classList.remove('hidden');
  document.getElementById('sat-name').textContent = rec.object_name;
  document.getElementById('sat-norad').textContent = `NORAD ${rec.norad_cat_id}`;
  document.getElementById('sat-cospar').textContent = rec.object_id || '--';
  document.getElementById('sat-lat').textContent = `${geo.lat.toFixed(2)}°`;
  document.getElementById('sat-lon').textContent = `${geo.lon.toFixed(2)}°`;
  document.getElementById('sat-alt').textContent = `${Math.round(geo.altKm)} km`;
  document.getElementById('sat-vel').textContent = `${geo.velKmS.toFixed(2)} km/s`;
  document.getElementById('sat-inc').textContent = `${rec.inclination.toFixed(2)}°`;
  document.getElementById('sat-period').textContent = `${rec.period_min.toFixed(1)} min`;

  document.getElementById('selected-sat-chip').classList.remove('hidden');
  document.getElementById('sat-chip-name').textContent = rec.object_name;
  document.getElementById('sat-chip-alt').textContent = `${Math.round(geo.altKm)} km`;
  updatePopoverTelemetry(rec, geo);
}
