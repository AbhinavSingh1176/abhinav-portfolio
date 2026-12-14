# Vendored files

| File | Source | Licence |
|---|---|---|
| `model-viewer-4.4.0.min.js` | `@google/model-viewer@4.4.0`, `dist/model-viewer.min.js` (source-map comment removed) | Apache-2.0 (`model-viewer-LICENSE.txt`); bundled three.js (MIT) and Lit (BSD-3-Clause) keep their licence headers inside the file |

Loaded by `script.js` only when a visitor opens a 3D view, never on page load.
The GLBs in `models/` use `KHR_mesh_quantization` only, so the viewer makes no requests for Draco, Meshopt or Basis decoders.
