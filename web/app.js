import {
  getFeedsStatus,
  getEarthConfig,
  getSpaceWeather,
  getSatellites,
  getSatelliteProfile,
  getTransmitters,
  getWildfires,
  getCatalog,
  buildImageUrl,
  subscribeTelemetry,
} from './api.js';
import { initOrbitLibrary, buildSatRecord, propagateLatLonAlt } from './orbits.js';
import {
  validateObserver,
  safeLoadObserver,
  safeSaveObserver,
  safeLoadWatchlist,
  safeSaveWatchlist,
  predictPasses,
  formatRelativeStart,
  azimuthToCompass,
} from './passes.js';
import { createGlobe } from './globe.js';
import {
  formatMmSs,
  safeProxyImageUrl,
  setConnectionBadge,
  renderFeedsStatus,
  renderCatalog,
  renderSpaceWeather,
  renderGoesPreviews,
  renderWildfires,
  renderTransmitters,
  renderSatelliteDirectory,
  renderWatchlist,
  renderPassesList,
  updateWatchButtons,
  showSatellitePopover,
  hideSatellitePopover,
  hydrateSatelliteProfile,
  updateSelectedSatelliteTelemetry,
} from './ui.js';

const MANUAL_COOLDOWN_S = 60;

const state = {
  globe: null,
  orbitEngine: 'init',
  earthRefreshS: 1800,
  nextEarthRefreshMs: Date.now() + 1800 * 1000,
  lastManualRefreshMs: 0,
  activeBaseLayer: 'true_color',
  imageryDateMode: 'full_day',
  fireOverlayEnabled: false,
  enabledGroups: new Set(['stations', 'weather']),
  groupRecords: {
    stations: [],
    weather: [],
    visual: [],
    starlink: [],
  },
  selectedSat: null,
  satSearchQuery: '',
  satProfileSeq: 0,
  goesPreviews: null,
  goesPreviewsLoaded: false,
  observer: safeLoadObserver(),
  watchlist: safeLoadWatchlist(),
};

function updateBanner(msg) {
  const banner = document.getElementById('globe-banner');
  if (!banner) return;
  if (!msg) {
    banner.classList.add('hidden');
    banner.textContent = '';
  } else {
    banner.textContent = msg;
    banner.classList.remove('hidden');
  }
}

function combinedSatellites() {
  const all = [];
  for (const group of ['stations', 'weather', 'visual', 'starlink']) {
    if (state.enabledGroups.has(group)) {
      all.push(...state.groupRecords[group]);
    }
  }
  return all;
}

function refreshPassesPanel() {
  const all = allLoadedSatellites();
  renderWatchlist(
    state.watchlist,
    all,
    (rec) => selectSatellite(rec, null, false),
    (noradId) => toggleWatchlist(noradId),
  );

  const targets = state.watchlist.length > 0
    ? all.filter((r) => state.watchlist.includes(r.norad_cat_id))
    : state.selectedSat
      ? [state.selectedSat]
      : [];

  let upcoming = [];
  if (state.observer && targets.length > 0) {
    const now = new Date();
    const seenKeys = new Set();
    for (const rec of targets.slice(0, 12)) {
      if (seenKeys.has(rec.norad_cat_id)) continue;
      seenKeys.add(rec.norad_cat_id);
      upcoming.push(...predictPasses(rec, state.observer, now, 24, 30, 5));
    }
    upcoming.sort((a, b) => a.aosMs - b.aosMs);
    upcoming = upcoming.slice(0, 15);
  }

  renderPassesList(
    upcoming,
    state.observer,
    targets.length > 0,
    (noradId) => {
      const target = all.find((r) => r.norad_cat_id === noradId);
      if (target) selectSatellite(target, null, true);
    },
    formatRelativeStart,
    azimuthToCompass,
  );
}

function allLoadedSatellites() {
  const out = [];
  for (const group of ['stations', 'weather', 'visual', 'starlink']) {
    out.push(...state.groupRecords[group]);
  }
  return out;
}

function toggleWatchlist(noradId) {
  if (!Number.isInteger(noradId)) return;
  if (state.watchlist.includes(noradId)) {
    state.watchlist = state.watchlist.filter((id) => id !== noradId);
  } else {
    state.watchlist = [...state.watchlist, noradId].slice(0, 50);
  }
  safeSaveWatchlist(state.watchlist);
  if (state.selectedSat) {
    updateWatchButtons(state.watchlist.includes(state.selectedSat.norad_cat_id));
  }
  refreshPassesPanel();
}

function syncGlobeSatellites() {
  const list = combinedSatellites();
  state.globe?.setSatellites(list);
  document.getElementById('sat-total-count').textContent = String(list.length);
  document.getElementById('tick-sats').textContent = String(list.length);
  renderSatelliteDirectory(list, state.satSearchQuery, state.selectedSat?.id, (rec) => selectSatellite(rec, null));
  refreshPassesPanel();
}

async function loadSatelliteGroup(group) {
  try {
    const data = await getSatellites(group);
    const records = (data.satellites || []).map((gp) => buildSatRecord(gp, group));
    state.groupRecords[group] = records;
    const countEl = document.getElementById(`count-${group}`);
    if (countEl) countEl.textContent = String(records.length);
    syncGlobeSatellites();
  } catch (err) {
    const countEl = document.getElementById(`count-${group}`);
    if (countEl) countEl.textContent = 'ERR';
    updateBanner(`Satellite group '${group}' failed: ${err.message}`);
  }
}

async function selectSatellite(rec, point = null, openDrawer = false) {
  state.selectedSat = rec;
  const seq = (state.satProfileSeq += 1);
  const now = new Date();
  const geo = propagateLatLonAlt(rec, now);
  state.globe?.setSelectedSatellite(rec.id, now);
  updateSelectedSatelliteTelemetry(rec, geo);
  updateWatchButtons(state.watchlist.includes(rec.norad_cat_id));
  showSatellitePopover(rec, geo, point);
  refreshPassesPanel();
  renderSatelliteDirectory(combinedSatellites(), state.satSearchQuery, rec.id, (r) => selectSatellite(r, null));
  if (openDrawer) {
    if (isMobileLayout()) {
      setRailState('left-rail', 'toggle-left-btn', false);
      hideSatellitePopover();
    }
    activateTab('sat');
    setRailState('right-drawer', 'toggle-right-btn', true);
  } else if (isMobileLayout()) {
    closeMobileDrawers();
  }

  const txList = document.getElementById('tx-list');
  txList.textContent = 'Loading SatNOGS transmitters...';
  const [profRes, txRes] = await Promise.allSettled([
    getSatelliteProfile(rec.norad_cat_id),
    getTransmitters(rec.norad_cat_id),
  ]);
  if (seq !== state.satProfileSeq) return;
  if (profRes.status === 'fulfilled') {
    hydrateSatelliteProfile(rec, profRes.value, null);
  } else {
    hydrateSatelliteProfile(rec, null, profRes.reason?.message || 'error');
  }
  if (txRes.status === 'fulfilled') {
    renderTransmitters(rec.norad_cat_id, txRes.value, null);
  } else {
    renderTransmitters(rec.norad_cat_id, null, txRes.reason?.message || 'error');
  }
}

function clearSelection() {
  state.selectedSat = null;
  state.satProfileSeq += 1;
  state.globe?.setSelectedSatellite(null);
  hideSatellitePopover();
  document.getElementById('selected-sat-chip').classList.add('hidden');
  document.getElementById('sat-detail').classList.add('hidden');
  document.getElementById('sat-empty-state').classList.remove('hidden');
  renderSatelliteDirectory(combinedSatellites(), state.satSearchQuery, null, (r) => selectSatellite(r, null));
}

function activateTab(name) {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === name;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `tab-${name}`);
  });
  if (name === 'goes' && !state.goesPreviewsLoaded && state.goesPreviews) {
    state.goesPreviewsLoaded = true;
    renderGoesPreviews(state.goesPreviews, openModal);
  }
  if (name === 'passes') {
    refreshPassesPanel();
  }
}

async function refreshEarthImagery(force = false) {
  const url = buildImageUrl(state.activeBaseLayer, force, state.imageryDateMode);
  const backfillUrl = state.activeBaseLayer === 'true_color' ? buildImageUrl('blue_marble', false) : null;
  const res = await state.globe?.loadBaseLayer(url, force, backfillUrl);
  if (state.fireOverlayEnabled) {
    await state.globe?.setFireOverlay(true, buildImageUrl('fire_thermal', force, state.imageryDateMode), force);
  }
  state.nextEarthRefreshMs = Date.now() + state.earthRefreshS * 1000;
  const syncEl = document.getElementById('earth-last-sync');
  if (syncEl) {
    const nowUtc = new Date().toISOString().slice(11, 19);
    const cacheTag = res?.cache ? ` · ${res.cache.toUpperCase()}` : '';
    syncEl.textContent = `Last poll: ${nowUtc} UTC${cacheTag}`;
  }
}

async function loadWildfiresForSelectedRegion() {
  const region = document.getElementById('firms-region-select').value;
  try {
    const data = await getWildfires(region);
    renderWildfires(data);
  } catch (err) {
    renderWildfires({ status: 'error', error: err.message });
  }
}

function openModal(title, src) {
  const safeSrc = safeProxyImageUrl(src);
  if (!safeSrc) return;
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-img').src = safeSrc;
  document.getElementById('img-modal').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('img-modal').classList.add('hidden');
  document.getElementById('modal-img').src = '';
}

function isMobileLayout() {
  return window.matchMedia('(max-width: 960px)').matches;
}

function syncMobileBackdrop() {
  const backdrop = document.getElementById('mobile-backdrop');
  if (!backdrop) return;
  const leftOpen = !document.getElementById('left-rail').classList.contains('collapsed');
  const rightOpen = !document.getElementById('right-drawer').classList.contains('collapsed');
  backdrop.classList.toggle('hidden', !(isMobileLayout() && (leftOpen || rightOpen)));
}

function setRailState(railId, btnId, open) {
  const rail = document.getElementById(railId);
  const btn = document.getElementById(btnId);
  if (!rail) return;
  rail.classList.toggle('collapsed', !open);
  if (btn) btn.setAttribute('aria-expanded', String(open));
  syncMobileBackdrop();
}

function closeMobileDrawers() {
  if (!isMobileLayout()) return;
  setRailState('left-rail', 'toggle-left-btn', false);
  setRailState('right-drawer', 'toggle-right-btn', false);
}

function wireControls() {
  // Collapse both drawers on initial mobile/narrow load so the 3D globe is unobstructed.
  if (isMobileLayout()) {
    setRailState('left-rail', 'toggle-left-btn', false);
    setRailState('right-drawer', 'toggle-right-btn', false);
  }

  // Rail toggles (mutually exclusive on mobile viewports)
  document.getElementById('toggle-left-btn').addEventListener('click', () => {
    const opening = document.getElementById('left-rail').classList.contains('collapsed');
    if (opening && isMobileLayout()) {
      setRailState('right-drawer', 'toggle-right-btn', false);
      hideSatellitePopover();
    }
    setRailState('left-rail', 'toggle-left-btn', opening);
  });
  document.getElementById('toggle-right-btn').addEventListener('click', () => {
    const opening = document.getElementById('right-drawer').classList.contains('collapsed');
    if (opening && isMobileLayout()) {
      setRailState('left-rail', 'toggle-left-btn', false);
      hideSatellitePopover();
    }
    setRailState('right-drawer', 'toggle-right-btn', opening);
  });
  document.getElementById('mobile-backdrop')?.addEventListener('click', closeMobileDrawers);
  window.addEventListener('resize', syncMobileBackdrop);

  // Auto-rotate toggle
  document.getElementById('autorotate-btn').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const next = !btn.classList.contains('active');
    btn.classList.toggle('active', next);
    btn.setAttribute('aria-pressed', String(next));
    state.globe?.setAutoRotate(next);
  });

  // Manual Earth refresh (60s cooldown)
  document.getElementById('refresh-now-btn').addEventListener('click', async () => {
    const now = Date.now();
    if (now - state.lastManualRefreshMs < MANUAL_COOLDOWN_S * 1000) return;
    state.lastManualRefreshMs = now;
    await refreshEarthImagery(true);
  });

  // Imagery date window toggle (Latest Full Day vs Today In-Progress Swaths)
  document.querySelectorAll('.seg-btn[data-date-mode]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const mode = btn.dataset.dateMode === 'today' ? 'today' : 'full_day';
      if (state.imageryDateMode === mode) return;
      state.imageryDateMode = mode;
      document.querySelectorAll('.seg-btn[data-date-mode]').forEach((b) => {
        const active = b.dataset.dateMode === mode;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      await refreshEarthImagery(false);
    });
  });

  // Layer switcher
  document.querySelectorAll('input[name="base-layer"]').forEach((radio) => {
    radio.addEventListener('change', async (e) => {
      if (!e.target.checked) return;
      state.activeBaseLayer = e.target.value;
      await refreshEarthImagery(false);
    });
  });

  // Fire overlay toggle + opacity
  document.getElementById('toggle-fire-overlay').addEventListener('change', async (e) => {
    state.fireOverlayEnabled = e.target.checked;
    await state.globe?.setFireOverlay(state.fireOverlayEnabled, buildImageUrl('fire_thermal', false, state.imageryDateMode));
  });
  document.getElementById('fire-opacity').addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    document.getElementById('fire-opacity-val').textContent = `${pct}%`;
    state.globe?.setFireOpacity(pct / 100);
  });

  // Satellite group toggles
  document.querySelectorAll('.sat-group-toggle').forEach((cb) => {
    cb.addEventListener('change', async (e) => {
      const group = e.target.value;
      if (e.target.checked) {
        state.enabledGroups.add(group);
        if (!state.groupRecords[group].length) {
          await loadSatelliteGroup(group);
        } else {
          syncGlobeSatellites();
        }
      } else {
        state.enabledGroups.delete(group);
        syncGlobeSatellites();
      }
    });
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => activateTab(btn.dataset.tab));
  });

  // Searchable satellite directory, quick ISS jump, back button & popover actions
  document.getElementById('sat-search').addEventListener('input', (e) => {
    state.satSearchQuery = e.target.value;
    renderSatelliteDirectory(combinedSatellites(), state.satSearchQuery, state.selectedSat?.id, (r) => selectSatellite(r, null));
  });
  document.getElementById('select-iss-btn').addEventListener('click', () => {
    const iss = state.groupRecords.stations.find((r) => r.norad_cat_id === 25544)
      || state.groupRecords.stations[0];
    if (iss) selectSatellite(iss, null, true);
  });
  document.getElementById('sat-back-btn').addEventListener('click', () => {
    document.getElementById('sat-detail').classList.add('hidden');
    document.getElementById('sat-empty-state').classList.remove('hidden');
  });
  document.getElementById('pop-close').addEventListener('click', hideSatellitePopover);
  document.getElementById('pop-open-drawer').addEventListener('click', () => {
    if (isMobileLayout()) {
      setRailState('left-rail', 'toggle-left-btn', false);
      hideSatellitePopover();
    }
    activateTab('sat');
    setRailState('right-drawer', 'toggle-right-btn', true);
    document.getElementById('sat-empty-state').classList.add('hidden');
    document.getElementById('sat-detail').classList.remove('hidden');
  });
  document.getElementById('sat-chip-clear').addEventListener('click', clearSelection);

  // Watchlist toggle buttons
  document.getElementById('sat-watch-btn')?.addEventListener('click', () => {
    if (state.selectedSat) toggleWatchlist(state.selectedSat.norad_cat_id);
  });
  document.getElementById('pop-watch-btn')?.addEventListener('click', () => {
    if (state.selectedSat) toggleWatchlist(state.selectedSat.norad_cat_id);
  });

  // Observer form (strictly client-side localStorage)
  const latInput = document.getElementById('obs-lat');
  const lonInput = document.getElementById('obs-lon');
  const minElInput = document.getElementById('obs-min-el');
  const obsErr = document.getElementById('obs-error');
  if (state.observer && latInput && lonInput && minElInput) {
    latInput.value = String(state.observer.lat);
    lonInput.value = String(state.observer.lon);
    minElInput.value = String(state.observer.minElevDeg);
  }
  document.getElementById('observer-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const res = validateObserver(latInput.value, lonInput.value, minElInput.value);
    if (!res.ok) {
      obsErr.textContent = res.error;
      obsErr.classList.remove('hidden');
      return;
    }
    obsErr.classList.add('hidden');
    obsErr.textContent = '';
    state.observer = res.observer;
    safeSaveObserver(res.observer);
    state.globe?.setObserver(res.observer);
    refreshPassesPanel();
  });
  document.getElementById('obs-gps-btn')?.addEventListener('click', () => {
    if (!navigator.geolocation) {
      obsErr.textContent = 'Geolocation is not supported in this browser.';
      obsErr.classList.remove('hidden');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const res = validateObserver(pos.coords.latitude, pos.coords.longitude, minElInput.value || 10);
        if (!res.ok) return;
        latInput.value = String(res.observer.lat);
        lonInput.value = String(res.observer.lon);
        obsErr.classList.add('hidden');
        obsErr.textContent = '';
        state.observer = res.observer;
        safeSaveObserver(res.observer);
        state.globe?.setObserver(res.observer);
        refreshPassesPanel();
      },
      () => {
        obsErr.textContent = 'Could not access GPS location. Enter coordinates manually.';
        obsErr.classList.remove('hidden');
      },
      { timeout: 8000 },
    );
  });

  // Manual feeds sync & FIRMS reload
  document.getElementById('reload-feeds-btn').addEventListener('click', async () => {
    try {
      renderFeedsStatus(await getFeedsStatus());
    } catch {
      // ignore
    }
  });
  document.getElementById('firms-reload-btn').addEventListener('click', loadWildfiresForSelectedRegion);
  document.getElementById('firms-region-select').addEventListener('change', loadWildfiresForSelectedRegion);

  // Modal & popover close
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.querySelector('.modal-backdrop').addEventListener('click', closeModal);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      hideSatellitePopover();
    }
  });
}

function startTimers() {
  // 1-second clock, 30-min countdown, cooldown button & selected satellite readout
  setInterval(async () => {
    const now = new Date();
    document.getElementById('utc-clock').textContent = `${now.toISOString().slice(0, 19).replace('T', ' ')} UTC`;

    const remSec = Math.max(0, (state.nextEarthRefreshMs - now.getTime()) / 1000);
    document.getElementById('earth-countdown').textContent = formatMmSs(remSec);
    const pct = Math.max(0, Math.min(100, (remSec / state.earthRefreshS) * 100));
    document.getElementById('earth-progress').style.width = `${pct}%`;

    const btn = document.getElementById('refresh-now-btn');
    const cdRem = Math.ceil(MANUAL_COOLDOWN_S - (now.getTime() - state.lastManualRefreshMs) / 1000);
    if (state.lastManualRefreshMs > 0 && cdRem > 0) {
      btn.disabled = true;
      btn.textContent = `Wait ${cdRem}s`;
    } else {
      btn.disabled = false;
      btn.textContent = 'Refresh Now';
    }

    if (state.selectedSat) {
      updateSelectedSatelliteTelemetry(state.selectedSat, propagateLatLonAlt(state.selectedSat, now));
    }

    if (remSec <= 0) {
      state.nextEarthRefreshMs = Date.now() + state.earthRefreshS * 1000;
      await refreshEarthImagery(false);
    }
  }, 1000);

  // Smooth animation loop
  const animate = () => {
    state.globe?.render(new Date());
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
}

async function bootstrap() {
  wireControls();
  state.orbitEngine = await initOrbitLibrary();

  const container = document.getElementById('globe-container');
  state.globe = await createGlobe(container, {
    onPickSatellite: selectSatellite,
    onNotice: updateBanner,
    onLayerMeta: (meta) => {
      if (meta.date) {
        document.getElementById('imagery-vintage').textContent = `GIBS ${meta.date}`;
      }
    },
  });
  document.getElementById('renderer-badge').textContent = `${state.globe.mode.toUpperCase()} · ${state.orbitEngine.toUpperCase()}`;
  if (state.observer) {
    state.globe.setObserver(state.observer);
  }
  refreshPassesPanel();

  startTimers();

  // Initial parallel data fetches (non-blocking)
  const [earthCfg, catalog, swpc, feeds, fires] = await Promise.allSettled([
    getEarthConfig(),
    getCatalog(),
    getSpaceWeather(),
    getFeedsStatus(),
    getWildfires('world'),
  ]);

  if (earthCfg.status === 'fulfilled') {
    state.earthRefreshS = earthCfg.value.refresh_interval_seconds || 1800;
    state.nextEarthRefreshMs = Date.now() + state.earthRefreshS * 1000;
    document.getElementById('imagery-vintage').textContent = `GIBS ${earthCfg.value.imagery_date_utc}`;
    state.goesPreviews = earthCfg.value.goes_previews;
    // Defer downloading GOES full-disk thumbnails until the GOES tab is opened.
    const goesPanel = document.getElementById('tab-goes');
    if (goesPanel?.classList.contains('active')) {
      state.goesPreviewsLoaded = true;
      renderGoesPreviews(state.goesPreviews, openModal);
    }
  }
  if (catalog.status === 'fulfilled') renderCatalog(catalog.value);
  if (swpc.status === 'fulfilled') renderSpaceWeather(swpc.value);
  if (feeds.status === 'fulfilled') renderFeedsStatus(feeds.value);
  if (fires.status === 'fulfilled') renderWildfires(fires.value);

  await Promise.all([
    refreshEarthImagery(false),
    loadSatelliteGroup('stations'),
    loadSatelliteGroup('weather'),
  ]);

  // Live SSE updates with automatic 60s poll fallback
  subscribeTelemetry({
    onConnectionState: setConnectionBadge,
    onFeedsStatus: renderFeedsStatus,
    onSpaceWeather: renderSpaceWeather,
  });
}

bootstrap();
