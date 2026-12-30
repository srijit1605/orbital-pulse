# Vendored Frontend Dependencies

These ES modules are vendored locally so Orbital Pulse runs offline and enforces strict `Content-Security-Policy: script-src 'self'` with zero external CDN runtime dependencies.

| File | Upstream Package | Version | SHA-256 | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `three.module.min.js` | `three` (`build/three.module.min.js`) | `0.172.0` | `7700815c10cddde77e717bc9186f3f9b0fa64034c76622efc5f895459d2c305e` | Imports `./three.core.min.js` |
| `three.core.min.js` | `three` (`build/three.core.min.js`) | `0.172.0` | `85c74c0fe8f35a348282bc1b2c099aa1e29a0ebf453c9df1c5ba68ea7d6d43f5` | Core runtime split of Three.js 0.172.0 |
| `OrbitControls.js` | `three` (`examples/jsm/controls/OrbitControls.js`) | `0.172.0` | `2c6ff038ea016f2bd321466cdb93e589deb01e203f4e97e89c7190f8afd077d6` | Line 12 bare import `'three'` rewritten to `'./three.module.min.js'` |
| `satellite.es.js` | `satellite.js` (`dist/satellite.es.js`) | `5.0.0` | `f437516d6b17621b805aa61c100894e9830349cce385327f71f62898c900bda3` | SGP4 orbit propagator |
