# Waves-and-Particles module contract (WAP-001 r1.2)

No build step. Browser loads ES modules from `src/` via `<script type="module">`; Node (>=20) imports the same files in tests. No runtime npm deps. Playwright is a dev-only test dependency for the headless Chromium smoke; the other tests use `node:test` and `node:assert`.

## File ownership (one writer per file during r1)
| Path | Owner |
|---|---|
| `src/fdtd.js`, `src/gpu/*`, `tests/fdtd.test.js`, `tests/fdtd-gpu.test.js` | Field-core agent |
| `src/signal.js`, `src/rng.js`, `src/gpu-signal/*`, `tests/signal*.test.js`, `tests/rng*.test.js`, `tests/gpu-signal-harness.js`, `rust/fdtd-wasm/*`, `src/wasm/*`, `tests/fdtd-wasm.test.js` | Signal agent |
| `index.html`, `src/ui/*`, `.github/workflows/ci.yml`, `README.md`, `package.json`, `package-lock.json`, `tests/smoke*.test.js`, `tests/dev-mocks.js` | UI/CI agent |
| `docs/fdtd-perf.md`, `docs/gpu-probe-stream.md` | Field-core agent |
| `docs/*` | scaffold only, except `docs/fdtd-perf.md`, `docs/gpu-probe-stream.md`, and amendments Code Lab names in this file |

## src/fdtd.js (pure JS, CPU reference; float64)
```js
export const C0 = 299792458;
export function courantDt(dx, dy, c = C0, safety = 0.99)            // returns dt
export function createGrid({ nx, ny, dx, dy, mode /* 'tmz' | 'scalar' */, pml /* cells */ })
  // -> { nx, ny, dx, dy, dt, mode, Ez|u, Hx, Hy, epsR: Float64Array, sigma: Float64Array, pec: Uint8Array, ... }
export function setMaterial(grid, { x0, y0, x1, y1, epsR, sigma, pec })   // axis-aligned rect, cell units
export function addSource(grid, { i, j, kind /* 'gaussian'|'sine' */, f0, t0, spread, amp })
export function addProbe(grid, { i, j }) // -> probe id; grid.probes[id].samples: number[]
export function step(grid, n = 1)
export function snapshot(grid) // -> Float32Array of main field, length nx*ny
```
## src/gpu/ (Field-core)
`export async function createGpuStepper(grid, { backend /* 'webgpu'|'webgl2'|'auto' */ })` -> `{ backend, step(n), readField(): Promise<Float32Array>, readProbes(), destroy() }`. Same semantics as CPU `step`.

## src/signal.js (float64)
```js
export function bitsRandom(n, rng)
export function modulate(bits, { scheme /* 'bpsk'|'qpsk' */, sps }) // -> { i: Float64Array, q: Float64Array }
export function chirp({ f0, f1, T, fs })                            // -> { i, q }
export function convolveChannel(sig, h /* Float64Array real impulse response */) // -> { i, q }
export function awgn(sig, { ebn0dB, bitsPerSymbol, sps, rng, pRef }) // -> { i, q }
export function demodulate(sig, { scheme, sps, offset, nSymbols })   // -> bits
export function ber(txBits, rxBits)
export function berTheory(scheme, ebn0dB)
export function fftMag(sig)                                         // -> Float64Array
```
## src/gpu-signal/ (Signal agent, WebGPU compute)
`export async function createGpuSignal(device)` compiles the shaders and returns the chain. Samples are f32 values in `Float64Array`. Stochastic methods take a uint32 `seed` (counter hash plus Box–Muller), not the CPU `rng`. `countErrors({ nBits, scheme, sps, ebn0dB, seed, h, offset, nSymbols, pRef, bitsPerSymbol })` keeps a BPSK/QPSK trial on the device and returns `{ errors, nBits, sigma }`. Omitted `pRef` is the mean power of the demodulated samples after `h`. `offset` and `nSymbols` follow r1.1 and throw when the window reaches the convolution tail. The first limit that fires is the dispatch cap of 4,194,240 elements (65535 workgroups of 64). A buffer of that many f32 values is 16 MiB, so the 128 MiB storage-binding cap is not the one a normal call hits. `chirp` stays on the CPU. `ber` counts host arrays and throws on a length mismatch. `bufferCount()` is the number of buffers still held; `destroy()` destroys those buffers. Not imported by `index.html`.

## rust/fdtd-wasm and src/wasm (Signal agent)
`createFDTD()` in `src/wasm/index.js` loads the committed `src/wasm/pkg` module and falls back to `src/fdtd.js` if that fails. `loadWasmFDTD()` throws instead of falling back. `createGrid` requires integer `nx` and `ny` and rejects a side above 2048, with a JS error (the wasm trap is not the API). The page does not import this module.

Build with Rust 1.83.0 and the wasm-bindgen 0.2.100 musl binary (commit 2405ec2b4). `bash rust/fdtd-wasm/ci.sh` checks that binary's sha256, rebuilds with `--locked` and remapped paths, and fails if `src/wasm/pkg` differs. `bash rust/fdtd-wasm/build.sh` is the same compile once that binary is on `PATH`. See `rust/fdtd-wasm/README.md`.

## src/rng.js
`export function makeRng(seed)` -> `{ uniform(), normal() }`, deterministic in Node and browser.

## UI
`index.html` imports the three modules only through the exports above. If an export is missing at runtime (parallel build), UI shows a clear "module not ready" state instead of crashing.

## Amendment r1.1 (2026-11-21, Code Lab, after QC on PR #1/#2)
- `demodulate(sig, { scheme, sps, offset, nSymbols })`. `offset` is the sample index of symbol 0. `nSymbols` is how many symbols to decode. Callers using any non-identity channel MUST pass both.
- `awgn(sig, { ebn0dB, bitsPerSymbol, sps, rng, pRef })`. `pRef` is the mean power of the symbol region and overrides the mean of the whole buffer. Callers MUST pass it when the buffer contains padding or tails.
- `ber(txBits, rxBits)` throws on length mismatch.
- `src/rng.js` additionally exports `splitmix32`, `sfc32` (non-cryptographic; never for tokens/IDs).
- UI (owner C) MUST always pass offset, nSymbols and pRef through the channel path.
- Test command: `node --test` from repo root (Node 20+); `package.json` has `"type":"module"`.

## Amendment r1.3 (2026-11-28, Code Lab, PR-M1 repair)
- `sigma` on a cell is conductivity in S/m in both modes. Scalar mode stores ε = εr/c², so the loss factor uses σ·μ0 and matches the electromagnetic decay per cell. εr = 1 with σ = 0 is unchanged.
- CPML σ_max is divided by √εr of the smallest εr in that PML slab. A uniform host is scaled. A slab that still contains air keeps the vacuum profile. εr = 1 is the unscaled profile, bit for bit.
- The material tool accepts conductivity, ground-material presets, and a listed cell size. Cell size changes dx and dy only. The Courant number is unchanged. A warning is shown when the densest drawn material has under 10 cells per wavelength, or a lossy block's skin depth is under 2 cells.
- `setMaterial` may rebuild the PML profiles. GPU `syncMaterials` re-uploads those profiles into the existing PML buffer or textures. No new buffer and no shader change.

## Amendment r1.2 (2026-11-22, Code Lab)
- Owner C also owns `package-lock.json` and `tests/dev-mocks.js`.
- Owner C may edit `docs/CONTRACT.md` only for amendments Code Lab names.
- Field-core agent (A) owns `docs/fdtd-perf.md` and `docs/gpu-probe-stream.md`. The other files under `docs/` stay scaffold-only, except amendments Code Lab names in this file.
