// Interactive 3D Earth renderer using Three.js (pinned ESM) with Fresnel atmosphere,
// off-screen texture swapping + GPU disposal, transparent fire overlay shell, satellite
// picking, and graceful Canvas2D fallback when WebGL or CDN modules are unavailable.

import { latLonAltToCartesian, propagateLatLonAlt, computeOrbitTrack } from './orbits.js';
import { computeFootprintRingLatLon } from './passes.js';

const GROUP_COLORS = {
  stations: '#38d9f5',
  weather: '#34d399',
  visual: '#fbbf24',
  starlink: '#7aa2d9',
};

function createFallbackEarthCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#091b33');
  grad.addColorStop(0.5, '#07223f');
  grad.addColorStop(1, '#08172b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle lat/lon graticule
  ctx.strokeStyle = 'rgba(56, 217, 245, 0.22)';
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * 1024;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * 512;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }
  // Equator & prime meridian highlight
  ctx.strokeStyle = 'rgba(56, 217, 245, 0.45)';
  ctx.beginPath();
  ctx.moveTo(0, 256);
  ctx.lineTo(1024, 256);
  ctx.moveTo(512, 0);
  ctx.lineTo(512, 512);
  ctx.stroke();

  return canvas;
}

class Canvas2DFallbackGlobe {
  constructor(container, onPickSatellite, onNotice) {
    this.container = container;
    this.onPickSatellite = onPickSatellite;
    this.onNotice = onNotice;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.container.appendChild(this.canvas);
    this.rotLon = -20;
    this.autoRotate = true;
    this.records = [];
    this.selectedId = null;
    this.projected = [];
    this.stars = Array.from({ length: 160 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.6 + Math.random() * 1.4,
      a: 0.25 + Math.random() * 0.65,
    }));

    this.dragging = false;
    this.lastX = 0;

    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.rotLon -= (e.clientX - this.lastX) * 0.35;
      this.lastX = e.clientX;
    });
    window.addEventListener('pointerup', () => {
      this.dragging = false;
    });
    this.canvas.addEventListener('click', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      let best = null;
      let bestDist = 14;
      for (const p of this.projected) {
        const d = Math.hypot(p.x - mx, p.y - my);
        if (d < bestDist) {
          bestDist = d;
          best = p.rec;
        }
      }
      if (best) this.onPickSatellite?.(best);
    });

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.onNotice?.('Canvas 2D fallback active (WebGL / Three.js CDN offline).');
  }

  get mode() {
    return 'canvas2d';
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setAutoRotate(on) {
    this.autoRotate = Boolean(on);
  }

  setSatellites(records) {
    this.records = records || [];
  }

  setSelectedSatellite(id) {
    this.selectedId = id;
  }

  async loadBaseLayer() {
    return { ok: true, cache: 'fallback', date: '' };
  }

  async setFireOverlay() {
    return { ok: true };
  }

  setFireOpacity() {}

  setObserver() {}

  render(nowDate) {
    const ctx = this.ctx;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    // Starfield
    for (const s of this.stars) {
      ctx.fillStyle = `rgba(210, 232, 255, ${s.a})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.autoRotate && !this.dragging) {
      this.rotLon += 0.08;
    }

    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) * 0.34;

    // Atmosphere halo
    const halo = ctx.createRadialGradient(cx, cy, r * 0.92, cx, cy, r * 1.18);
    halo.addColorStop(0, 'rgba(56, 217, 245, 0.32)');
    halo.addColorStop(1, 'rgba(56, 217, 245, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.18, 0, Math.PI * 2);
    ctx.fill();

    // Globe disk
    const sphere = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
    sphere.addColorStop(0, '#103b66');
    sphere.addColorStop(1, '#040d1c');
    ctx.fillStyle = sphere;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 217, 245, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Graticule meridians
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(110, 175, 255, 0.18)';
    for (let lon = -180; lon < 180; lon += 30) {
      const a = ((lon - this.rotLon) * Math.PI) / 180;
      const rx = Math.abs(Math.sin(a)) * r;
      if (Math.cos(a) > -0.1) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(1, rx), r, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    for (const lat of [-60, -30, 0, 30, 60]) {
      const y = cy - Math.sin((lat * Math.PI) / 180) * r;
      ctx.beginPath();
      ctx.moveTo(cx - r, y);
      ctx.lineTo(cx + r, y);
      ctx.stroke();
    }
    ctx.restore();

    // Satellites
    this.projected = [];
    for (const rec of this.records) {
      const geo = propagateLatLonAlt(rec, nowDate);
      const latR = (geo.lat * Math.PI) / 180;
      const dLon = ((geo.lon - this.rotLon) * Math.PI) / 180;
      const z = Math.cos(latR) * Math.cos(dLon);
      if (z < -0.1) continue;
      const scale = 1.07 + Math.min(0.25, geo.altKm / 4000);
      const px = cx + r * scale * Math.cos(latR) * Math.sin(dLon);
      const py = cy - r * scale * Math.sin(latR);
      const isSelected = rec.id === this.selectedId;
      ctx.fillStyle = isSelected ? '#ffffff' : GROUP_COLORS[rec.group] || '#38d9f5';
      ctx.beginPath();
      ctx.arc(px, py, isSelected ? 5 : 2.8, 0, Math.PI * 2);
      ctx.fill();
      this.projected.push({ x: px, y: py, rec });
    }
  }
}

export async function createGlobe(container, callbacks) {
  const { onPickSatellite, onNotice, onLayerMeta } = callbacks;

  let THREE = null;
  let OrbitControls = null;
  try {
    THREE = await import('/vendor/three.module.min.js');
    const controlsMod = await import('/vendor/OrbitControls.js');
    OrbitControls = controlsMod.OrbitControls;
  } catch {
    return new Canvas2DFallbackGlobe(container, onPickSatellite, onNotice);
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return new Canvas2DFallbackGlobe(container, onPickSatellite, onNotice);
  }

  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    onNotice?.('WebGL context lost — pausing 3D rendering until restored.');
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    onNotice?.('');
  });

  const scene = new THREE.Scene();
  const initialAspect = width / Math.max(1, height);
  const camera = new THREE.PerspectiveCamera(42, initialAspect, 0.1, 200);
  const baseZ = initialAspect < 1 ? Math.min(5.4, 3.1 / Math.max(0.55, initialAspect)) : 3.1;
  camera.position.set(0, 0.75, baseZ);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 1.45;
  controls.maxDistance = 6.5;
  controls.autoRotate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  controls.autoRotateSpeed = 0.4;

  // Lighting
  scene.add(new THREE.AmbientLight(0xd9e9ff, 1.35));
  const sunLight = new THREE.DirectionalLight(0xffffff, 1.0);
  sunLight.position.set(5, 2.5, 4);
  scene.add(sunLight);

  // Starfield background
  const starCount = 1200;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    const rad = 45 + Math.random() * 20;
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    starPositions[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = rad * Math.cos(phi);
    starPositions[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xcbe4ff, size: 0.12, transparent: true, opacity: 0.75 });
  scene.add(new THREE.Points(starGeo, starMat));

  // Base Earth Sphere with fallback texture + GPU Blue Marble gap-backfill shader
  const fallbackTex = new THREE.CanvasTexture(createFallbackEarthCanvas());
  fallbackTex.colorSpace = THREE.SRGBColorSpace;
  const earthGeo = new THREE.SphereGeometry(1, 96, 64);
  const earthMat = new THREE.ShaderMaterial({
    uniforms: {
      uPrimaryMap: { value: fallbackTex },
      uBackfillMap: { value: fallbackTex },
      uUseBackfill: { value: 0.0 },
      uLightDir: { value: new THREE.Vector3(6, 3, 5).normalize() },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uPrimaryMap;
      uniform sampler2D uBackfillMap;
      uniform float uUseBackfill;
      uniform vec3 uLightDir;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      void main() {
        vec3 primary = texture2D(uPrimaryMap, vUv).rgb;
        vec3 backfill = texture2D(uBackfillMap, vUv).rgb * 0.88;
        float lum = max(primary.r, max(primary.g, primary.b));
        float fillMask = uUseBackfill * (1.0 - smoothstep(0.008, 0.032, lum));
        vec3 albedo = mix(primary, backfill, fillMask);
        float ndl = max(dot(normalize(vWorldNormal), uLightDir), 0.0);
        vec3 lit = albedo * (0.78 + 0.28 * ndl);
        gl_FragColor = vec4(lit, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  scene.add(earthMesh);

  // Fire Thermal Overlay shell
  const fireGeo = new THREE.SphereGeometry(1.004, 72, 48);
  const fireMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    visible: false,
  });
  const fireMesh = new THREE.Mesh(fireGeo, fireMat);
  scene.add(fireMesh);

  // Fresnel Atmospheric Limb Glow
  const atmoGeo = new THREE.SphereGeometry(1.04, 64, 48);
  const atmoMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      void main() {
        float intensity = pow(0.66 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
        gl_FragColor = vec4(0.22, 0.78, 0.98, 1.0) * intensity * 0.85;
      }
    `,
  });
  scene.add(new THREE.Mesh(atmoGeo, atmoMat));

  // Satellite markers (Points) + Selected Orbit Track
  let records = [];
  let selectedId = null;
  let activeBaseTex = fallbackTex;
  let activeBackfillTex = null;
  let activeFireTex = null;
  let baseLoadSeq = 0;
  let lastPropagateMs = 0;

  const maxSats = 900;
  const satPositions = new Float32Array(maxSats * 3);
  const satColors = new Float32Array(maxSats * 3);
  const satGeo = new THREE.BufferGeometry();
  satGeo.setAttribute('position', new THREE.BufferAttribute(satPositions, 3));
  satGeo.setAttribute('color', new THREE.BufferAttribute(satColors, 3));
  satGeo.setDrawRange(0, 0);

  const satMat = new THREE.PointsMaterial({
    size: 0.036,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    sizeAttenuation: true,
  });
  const satPoints = new THREE.Points(satGeo, satMat);
  scene.add(satPoints);

  const orbitGeo = new THREE.BufferGeometry();
  const orbitMat = new THREE.LineBasicMaterial({ color: 0x38d9f5, transparent: true, opacity: 0.75 });
  const orbitLine = new THREE.Line(orbitGeo, orbitMat);
  orbitLine.visible = false;
  scene.add(orbitLine);

  const selectedMarkerGeo = new THREE.SphereGeometry(0.022, 16, 12);
  const selectedMarkerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const selectedMarker = new THREE.Mesh(selectedMarkerGeo, selectedMarkerMat);
  selectedMarker.visible = false;
  scene.add(selectedMarker);

  // Selected satellite ground visibility footprint ring (pre-allocated buffer, zero GC churn)
  const FOOTPRINT_SEGS = 64;
  const footprintPositions = new Float32Array(FOOTPRINT_SEGS * 3);
  const footprintGeo = new THREE.BufferGeometry();
  footprintGeo.setAttribute('position', new THREE.BufferAttribute(footprintPositions, 3));
  const footprintMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
  });
  const footprintRing = new THREE.LineLoop(footprintGeo, footprintMat);
  footprintRing.visible = false;
  scene.add(footprintRing);

  // Observer ground-station beacon pin (strictly client-side coordinates)
  const observerGeo = new THREE.SphereGeometry(0.018, 12, 10);
  const observerMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const observerMarker = new THREE.Mesh(observerGeo, observerMat);
  observerMarker.visible = false;
  scene.add(observerMarker);

  function updateFootprintRing(geo) {
    const ring = computeFootprintRingLatLon(geo.lat, geo.lon, geo.altKm, 0, FOOTPRINT_SEGS);
    const phiOffset = 1.008;
    for (let i = 0; i < FOOTPRINT_SEGS; i += 1) {
      const pt = ring[i];
      const phi = (90.0 - pt.lat) * (Math.PI / 180.0);
      const theta = (pt.lon + 180.0) * (Math.PI / 180.0);
      footprintPositions[i * 3] = -phiOffset * Math.sin(phi) * Math.cos(theta);
      footprintPositions[i * 3 + 1] = phiOffset * Math.cos(phi);
      footprintPositions[i * 3 + 2] = phiOffset * Math.sin(phi) * Math.sin(theta);
    }
    footprintGeo.attributes.position.needsUpdate = true;
    footprintRing.visible = true;
  }

  // Raycast clicking on satellites
  const raycaster = new THREE.Raycaster();
  raycaster.params.Points.threshold = window.matchMedia('(pointer: coarse)').matches ? 0.075 : 0.045;
  const pointer = new THREE.Vector2();
  let downPos = { x: 0, y: 0 };

  renderer.domElement.addEventListener('pointerdown', (e) => {
    downPos = { x: e.clientX, y: e.clientY };
  });
  renderer.domElement.addEventListener('click', (e) => {
    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return;
    if (!records.length) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(satPoints, false);
    if (hits.length > 0) {
      const idx = hits[0].index;
      if (idx !== undefined && records[idx]) {
        onPickSatellite?.(records[idx], { clientX: e.clientX, clientY: e.clientY });
      }
    }
  });

  const resize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const nextAspect = w / Math.max(1, h);
    camera.aspect = nextAspect;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    const curDist = camera.position.length();
    const minFitDist = nextAspect < 1 ? Math.min(5.4, 3.1 / Math.max(0.55, nextAspect)) : 3.1;
    if (nextAspect < 1 && curDist < minFitDist) {
      camera.position.setLength(minFitDist);
    }
  };
  window.addEventListener('resize', resize);

  async function loadTextureViaFetch(url, forceRefresh = false) {
    const resp = await fetch(url, { cache: forceRefresh ? 'no-store' : 'default' });
    if (!resp.ok) {
      throw new Error(`Image proxy HTTP ${resp.status}`);
    }
    const cacheHeader = resp.headers.get('X-Orbital-Cache') || 'miss';
    const dateHeader = resp.headers.get('X-Orbital-Date') || '';
    const updatedHeader = resp.headers.get('X-Orbital-Last-Updated') || '';
    const blob = await resp.blob();
    let tex;
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
      tex = new THREE.Texture(bitmap);
      tex.flipY = false;
      tex.needsUpdate = true;
    } else {
      const objUrl = URL.createObjectURL(blob);
      try {
        tex = await new Promise((resolve, reject) => {
          const loader = new THREE.TextureLoader();
          loader.load(objUrl, resolve, undefined, reject);
        });
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    }
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return { tex, cacheHeader, dateHeader, updatedHeader };
  }

  return {
    mode: 'webgl',
    setAutoRotate(on) {
      controls.autoRotate = Boolean(on);
    },
    setSatellites(list) {
      records = (list || []).slice(0, maxSats);
      const col = new THREE.Color();
      for (let i = 0; i < records.length; i += 1) {
        const rec = records[i];
        col.set(GROUP_COLORS[rec.group] || '#38d9f5');
        satColors[i * 3] = col.r;
        satColors[i * 3 + 1] = col.g;
        satColors[i * 3 + 2] = col.b;
      }
      satGeo.attributes.color.needsUpdate = true;
      satGeo.setDrawRange(0, records.length);
    },
    setSelectedSatellite(id, nowDate = new Date()) {
      selectedId = id;
      const rec = records.find((r) => r.id === id);
      if (!rec) {
        orbitLine.visible = false;
        selectedMarker.visible = false;
        footprintRing.visible = false;
        return;
      }
      const track = computeOrbitTrack(rec, nowDate, 96);
      const verts = new Float32Array(track.length * 3);
      for (let i = 0; i < track.length; i += 1) {
        verts[i * 3] = track[i].x;
        verts[i * 3 + 1] = track[i].y;
        verts[i * 3 + 2] = track[i].z;
      }
      orbitGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      orbitLine.visible = true;
      selectedMarker.visible = true;
      updateFootprintRing(propagateLatLonAlt(rec, nowDate));
    },
    setObserver(observer) {
      if (!observer || !Number.isFinite(observer.lat) || !Number.isFinite(observer.lon)) {
        observerMarker.visible = false;
        return;
      }
      const r = 1.012;
      const phi = (90.0 - observer.lat) * (Math.PI / 180.0);
      const theta = (observer.lon + 180.0) * (Math.PI / 180.0);
      observerMarker.position.set(
        -r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta),
      );
      observerMarker.visible = true;
    },
    async loadBaseLayer(url, forceRefresh = false, backfillUrl = null) {
      const seq = (baseLoadSeq += 1);
      try {
        const promises = [loadTextureViaFetch(url, forceRefresh)];
        const needBackfill = Boolean(backfillUrl) && !activeBackfillTex;
        if (needBackfill) {
          promises.push(loadTextureViaFetch(backfillUrl, false).catch(() => null));
        }
        const [loaded, loadedBackfill] = await Promise.all(promises);
        if (loadedBackfill?.tex) {
          if (activeBackfillTex) {
            loadedBackfill.tex.dispose();
            if (typeof ImageBitmap !== 'undefined' && loadedBackfill.tex.image instanceof ImageBitmap) {
              loadedBackfill.tex.image.close();
            }
          } else {
            activeBackfillTex = loadedBackfill.tex;
            earthMat.uniforms.uBackfillMap.value = activeBackfillTex;
          }
        }
        if (seq !== baseLoadSeq) {
          loaded.tex.dispose();
          if (typeof ImageBitmap !== 'undefined' && loaded.tex.image instanceof ImageBitmap) {
            loaded.tex.image.close();
          }
          return { ok: true, cache: 'superseded', date: loaded.dateHeader };
        }
        const old = activeBaseTex;
        earthMat.uniforms.uPrimaryMap.value = loaded.tex;
        earthMat.uniforms.uUseBackfill.value = backfillUrl && activeBackfillTex ? 1.0 : 0.0;
        activeBaseTex = loaded.tex;
        if (old && old !== fallbackTex) {
          old.dispose();
          if (typeof ImageBitmap !== 'undefined' && old.image instanceof ImageBitmap) {
            old.image.close();
          }
        }
        onNotice?.('');
        onLayerMeta?.({
          cache: loaded.cacheHeader,
          date: loaded.dateHeader,
          updated: loaded.updatedHeader,
        });
        return { ok: true, cache: loaded.cacheHeader, date: loaded.dateHeader };
      } catch (err) {
        if (seq === baseLoadSeq) {
          onNotice?.(`Earth imagery unavailable (${err.message}). Showing procedural graticule sphere.`);
        }
        return { ok: false, error: err.message };
      }
    },
    async setFireOverlay(enabled, url, forceRefresh = false) {
      if (!enabled) {
        fireMat.visible = false;
        if (activeFireTex) {
          activeFireTex.dispose();
          activeFireTex = null;
          fireMat.map = null;
          fireMat.needsUpdate = true;
        }
        return { ok: true };
      }
      try {
        const loaded = await loadTextureViaFetch(url, forceRefresh);
        const old = activeFireTex;
        fireMat.map = loaded.tex;
        fireMat.visible = true;
        fireMat.needsUpdate = true;
        activeFireTex = loaded.tex;
        if (old) {
          old.dispose();
          if (typeof ImageBitmap !== 'undefined' && old.image instanceof ImageBitmap) {
            old.image.close();
          }
        }
        return { ok: true };
      } catch {
        fireMat.visible = false;
        onNotice?.('Fire thermal overlay currently unavailable.');
        return { ok: false };
      }
    },
    setFireOpacity(fraction) {
      fireMat.opacity = Math.max(0.1, Math.min(1.0, fraction));
    },
    render(nowDate) {
      // Throttle SGP4 propagation to ~4 Hz (250ms) while keeping camera damping at 60 FPS.
      const nowMs = nowDate.getTime();
      if (records.length > 0 && nowMs - lastPropagateMs >= 250) {
        lastPropagateMs = nowMs;
        for (let i = 0; i < records.length; i += 1) {
          const rec = records[i];
          const geo = propagateLatLonAlt(rec, nowDate);
          const pos = latLonAltToCartesian(geo.lat, geo.lon, geo.altKm, 1.0);
          satPositions[i * 3] = pos.x;
          satPositions[i * 3 + 1] = pos.y;
          satPositions[i * 3 + 2] = pos.z;
          if (rec.id === selectedId) {
            selectedMarker.position.set(pos.x, pos.y, pos.z);
            updateFootprintRing(geo);
          }
        }
        satGeo.attributes.position.needsUpdate = true;
      }
      controls.update();
      renderer.render(scene, camera);
    },
  };
}
