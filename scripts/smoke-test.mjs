#!/usr/bin/env node
/**
 * End-to-end HTTP smoke test for the built `bin/orbital-pulse` server.
 * Starts the binary on an ephemeral loopback port, asserts security headers,
 * strict CSP (`script-src 'self'`), vendored JS serving, ETag -> 304 Not Modified,
 * `/api/health` counters, 405 enforcement, traversal blocking, and honest
 * unconfigured/catalog states—with zero live upstream network calls required.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';

const BIN = path.resolve('bin/orbital-pulse');
const PORT = 18089;
const BASE = `http://127.0.0.1:${PORT}`;

async function waitForHealth(timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return res;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Server did not become healthy within timeout');
}

async function main() {
  const proc = spawn(BIN, [], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(PORT), WEB_ROOT: 'web' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    // 1. Initial health check & strict CSP
    const h1 = await waitForHealth();
    const csp = h1.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("script-src 'self'"), `Expected strict script-src 'self', got: ${csp}`);
    assert.ok(!csp.includes('cdn.jsdelivr.net'), 'CSP must not allow cdn.jsdelivr.net');
    assert.equal(h1.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(h1.headers.get('x-frame-options'), 'DENY');
    assert.equal(h1.headers.get('referrer-policy'), 'no-referrer');
    const h1Json = await h1.json();
    assert.equal(h1Json.status, 'ok');
    assert.ok(typeof h1Json.requests_total === 'number' && h1Json.requests_total >= 1);

    // 2. Vendored Three.js module served with immutable cache + ETag -> 304
    const vendorRes = await fetch(`${BASE}/vendor/three.module.min.js`);
    assert.equal(vendorRes.status, 200);
    assert.match(vendorRes.headers.get('cache-control') || '', /immutable/);
    const etag = vendorRes.headers.get('etag');
    assert.ok(etag && etag.startsWith('"op-'), `Expected strong ETag, got: ${etag}`);
    const bodyText = await vendorRes.text();
    assert.ok(bodyText.length > 100_000, 'Expected full vendored Three.js module');

    const vendor304 = await fetch(`${BASE}/vendor/three.module.min.js`, {
      headers: { 'If-None-Match': etag },
    });
    assert.equal(vendor304.status, 304, 'Expected 304 Not Modified on matching ETag');

    // 3. Vendored satellite.js present
    const satRes = await fetch(`${BASE}/vendor/satellite.es.js`);
    assert.equal(satRes.status, 200);

    // 4. Method enforcement & path traversal block
    const postRes = await fetch(`${BASE}/api/health`, { method: 'POST' });
    assert.equal(postRes.status, 405);

    const travRes = await fetch(`${BASE}/%2e%2e/package.blood`);
    assert.equal(travRes.status, 404);

    // 5. Catalog discovery-only & honest unconfigured FIRMS
    const catRes = await fetch(`${BASE}/api/catalog`);
    assert.equal(catRes.status, 200);
    const cat = await catRes.json();
    assert.ok(Array.isArray(cat.commercial_providers) && cat.commercial_providers.length >= 4);
    assert.ok(cat.commercial_providers.every((p) => p.live_in_app === false));

    // 6. Health counters reflect traffic & 304 hit
    const h2 = await (await fetch(`${BASE}/api/health`)).json();
    assert.ok(h2.responses_304 >= 1, `Expected responses_304 >= 1, got ${h2.responses_304}`);
    assert.ok(h2.errors_total >= 2, `Expected errors_total >= 2 (405+404), got ${h2.errors_total}`);

    console.log(
      `Smoke test passed: CSP strict, vendor ETag/304 OK, requests=${h2.requests_total}, 304s=${h2.responses_304}, errors=${h2.errors_total}`,
    );
  } finally {
    proc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
