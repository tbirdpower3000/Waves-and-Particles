import { gpuBufferGate } from './params.js';

export const PROBE_CAP = 4;
export const PROBE_COLORS = ['#2ee6c7', '#ffb020', '#8b7cff', '#ff5d6c'];
// 96 vacuum cells is enough for εr = 80 to reach 10 cells per in-medium wavelength
// (10 × √80 ≈ 89.4). The old cap of 64 left water stuck at about 7.2.
export const CELLS_PER_WAVE_MIN = 8;
export const CELLS_PER_WAVE_MAX = 96;

// Same SI constants as src/fdtd.js. The warning uses them only to turn a
// drawn conductivity into a skin depth in cells.
const C0 = 299792458;
const MU0 = 4e-7 * Math.PI;
const EPS0 = 1 / (MU0 * C0 * C0);

// Sensors & Software, Ground Penetrating Radar Survey Design (1992–1999),
// Table 1 "Properties of Common Geologic Materials" (K and σ quoted there).
// https://johnrleeman.com/documents/GPR_survey_design.pdf
// σ is the table value in S/m (mS/m ÷ 1000). A single quoted K is used as-is.
// A range uses the brief's representative K and the low end of the quoted σ.
export const GPR_MATERIALS = [
  { id: 'air', label: 'Air', epsR: 1, sigma: 0 }, // K = 1, σ = 0
  { id: 'distilled-water', label: 'Distilled water', epsR: 80, sigma: 0.01e-3 }, // K = 80, σ = 0.01 mS/m
  { id: 'fresh-water', label: 'Fresh water', epsR: 80, sigma: 0.5e-3 }, // K = 80, σ = 0.5 mS/m
  { id: 'sea-water', label: 'Sea water', epsR: 80, sigma: 3 }, // K = 80, σ = 3000 mS/m
  { id: 'dry-sand', label: 'Dry sand', epsR: 4, sigma: 0.01e-3 }, // range K = 3–5, representative 4; σ = 0.01 mS/m
  { id: 'saturated-sand', label: 'Saturated sand', epsR: 25, sigma: 0.1e-3 }, // range K = 20–30, representative 25; σ low end 0.1 mS/m
  { id: 'limestone', label: 'Limestone', epsR: 6, sigma: 0.5e-3 }, // range K = 4–8, representative 6; σ low end 0.5 mS/m
  { id: 'clay', label: 'Clay', epsR: 5, sigma: 2e-3 }, // range K = 5–40 and σ = 2–1000 mS/m; low end, illustrative
  { id: 'granite', label: 'Granite', epsR: 5, sigma: 0.01e-3 }, // range K = 4–6, representative 5; σ low end 0.01 mS/m
  { id: 'ice', label: 'Ice', epsR: 3.2, sigma: 0.01e-3 }, // range K = 3–4, representative 3.2; σ = 0.01 mS/m
];

// dx values from the media brief §3.4 (20 cells per in-medium wavelength at
// the named GPR frequency). The running tone is c / (cells per vacuum
// wavelength × dx), which at the default 24 cells is the frequency in the label.
// dt scales with dx, so the Courant number S = c dt/dx stays 0.99/sqrt(2).
export const CELL_SIZES = [
  { id: '1', label: '1 m (12.5 MHz at 24 cells)', dx: 1 },
  { id: '0.0375', label: '3.75 cm (333 MHz at 24 cells)', dx: 0.0375 },
  { id: '0.0075', label: '0.75 cm (1.67 GHz at 24 cells)', dx: 0.0075 },
  { id: '0.003', label: '0.30 cm (4.16 GHz at 24 cells)', dx: 0.003 },
  { id: '0.0017', label: '0.17 cm (7.35 GHz at 24 cells)', dx: 0.0017 },
];

export function cellSizeById(id) {
  return CELL_SIZES.find((item) => item.id === id) || null;
}

export function createScene(params = {}) {
  return {
    mode: params.mode === 'scalar' ? 'scalar' : 'tmz',
    nx: params.nx ?? 512,
    ny: params.ny ?? 512,
    dx: 1,
    dy: 1,
    pml: params.pml ?? 16,
    epsR: params.eps ?? 4,
    sigma: 0,
    materialLabel: '',
    cellsPerLambda: params.cellsPerLambda ?? 24,
    materials: [],
    source: null,
    probes: [],
  };
}

export function formatCellSize(dx) {
  if (!(dx > 0) || !Number.isFinite(dx)) return '—';
  if (dx >= 1) {
    const text = dx >= 10 ? String(Math.round(dx)) : String(Math.round(dx * 100) / 100);
    return `${text} m`;
  }
  return `${(dx * 100).toFixed(2)} cm`;
}

function skinDepthCells(epsR, sigma, omega, dx) {
  if (!(sigma > 0) || !(omega > 0) || !(dx > 0) || !(epsR > 0)) return Infinity;
  const re = MU0 * EPS0 * epsR;
  const im = MU0 * (-sigma / omega);
  const mag = Math.hypot(re, im);
  const imag = Math.sign(im) * Math.sqrt(Math.max(0, (mag - re) / 2));
  const alpha = -omega * imag;
  if (!(alpha > 0)) return Infinity;
  return 1 / (alpha * dx);
}

// Plain-language warning. Empty when the densest drawn insulator has at
// least 10 cells per wavelength and every lossy block's skin depth is at
// least 2 cells. N is cellsPerLambda / sqrt(εr): the wavelength control
// counts cells in vacuum.
export function mediaAdvisory(scene) {
  const materials = (scene.materials || []).filter((item) => item && !item.pec && item.epsR > 0);
  if (materials.length === 0) return '';
  const dx = scene.dx > 0 ? scene.dx : 1;
  const perVac = Number.isFinite(scene.cellsPerLambda) && scene.cellsPerLambda > 0
    ? scene.cellsPerLambda
    : 24;
  const parts = [];
  let densest = materials[0];
  for (const item of materials) {
    if (item.epsR > densest.epsR) densest = item;
  }
  const nIn = perVac / Math.sqrt(densest.epsR);
  if (nIn < 10) {
    const name = densest.label || 'the slowest material';
    let digits = 1;
    while (digits < 6 && Number(nIn.toFixed(digits)) >= 10) digits += 1;
    const shown = nIn.toFixed(digits);
    parts.push(
      `Coarse grid: ${name} is only ${shown} cells per wavelength. Use 10 or more so the wave keeps its shape.`,
    );
  }
  const omega = (2 * Math.PI * C0) / (perVac * dx);
  let worst = null;
  for (const item of materials) {
    const cells = skinDepthCells(item.epsR, item.sigma, omega, dx);
    if (cells < 2 && (!worst || cells < worst.cells)) {
      worst = { cells, label: item.label || 'this material' };
    }
  }
  if (worst) {
    parts.push(
      `Skin depth in ${worst.label} is ${worst.cells.toFixed(1)} cells, under 2. The wave fades before the grid can show it. Use a smaller cell, or draw it as metal.`,
    );
  }
  return parts.join(' ');
}

export function clampCell(i, j, nx, ny) {
  return {
    i: Math.min(nx - 1, Math.max(0, i)),
    j: Math.min(ny - 1, Math.max(0, j)),
  };
}

export function cellFromOffset(offsetX, offsetY, width, height, nx, ny) {
  if (!(width > 0) || !(height > 0)) return null;
  const u = offsetX / width;
  const v = offsetY / height;
  if (u < 0 || v < 0 || u > 1 || v > 1) return null;
  return {
    i: Math.min(nx - 1, Math.max(0, Math.floor(Math.min(u, 0.999999) * nx))),
    j: Math.min(ny - 1, Math.max(0, Math.floor(Math.min(v, 0.999999) * ny))),
  };
}

export function rectFromCells(a, b) {
  return {
    x0: Math.min(a.i, b.i),
    y0: Math.min(a.j, b.j),
    x1: Math.max(a.i, b.i),
    y1: Math.max(a.j, b.j),
  };
}

function clampNumber(value, lo, hi, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}

export function materialFromRect(rect, tool, epsR, sigma = 0, label = '') {
  if (tool === 'metal') {
    return { ...rect, epsR: 1, sigma: 0, pec: true, label: 'metal' };
  }
  return {
    ...rect,
    epsR: clampNumber(epsR, 1, 80, 4),
    sigma: clampNumber(sigma, 0, 1e8, 0),
    pec: false,
    label: label || '',
  };
}

export function addProbe(scene, i, j) {
  if (scene.probes.length >= PROBE_CAP) {
    return { ok: false, reason: '4 receiver probes maximum' };
  }
  if (scene.probes.some((probe) => probe.i === i && probe.j === j)) {
    return { ok: false, reason: 'a probe is already on that cell' };
  }
  scene.probes.push({ i, j });
  return { ok: true, reason: '' };
}

export function sourceTiming(grid, courantDt, c0, kind, cellsPerLambda = 24) {
  const dx = Number.isFinite(grid.dx) && grid.dx > 0 ? grid.dx : 1;
  const dy = Number.isFinite(grid.dy) && grid.dy > 0 ? grid.dy : dx;
  let dt = grid.dt;
  if (!(Number.isFinite(dt) && dt > 0)) {
    dt = typeof courantDt === 'function' ? courantDt(dx, dy) : 1;
  }
  if (!(Number.isFinite(dt) && dt > 0)) dt = 1;
  const speed = Number.isFinite(c0) && c0 > 0 ? c0 : 1;
  const perLambda = Number.isFinite(cellsPerLambda) && cellsPerLambda >= 4 ? cellsPerLambda : 24;
  const f0 = speed / (perLambda * dx);
  if (kind === 'gaussian') {
    const spread = 12 * dt;
    return { kind: 'gaussian', f0, spread, t0: 4 * spread, amp: 1 };
  }
  return { kind: 'sine', f0, spread: dt, t0: 0, amp: 1 };
}

export function rebuildGrid(scene, fdtd, sourceKind) {
  gpuBufferGate(scene.nx, scene.ny);
  if (!Number.isFinite(scene.dx) || !Number.isFinite(scene.dy) || scene.dx <= 0 || scene.dy <= 0) {
    throw new Error('dx and dy must be finite and positive');
  }
  const grid = fdtd.createGrid({
    nx: scene.nx,
    ny: scene.ny,
    dx: scene.dx,
    dy: scene.dy,
    mode: scene.mode,
    pml: scene.pml,
  });
  for (const material of scene.materials) {
    fdtd.setMaterial(grid, { ...material });
  }
  if (scene.source) {
    const kind = sourceKind || scene.source.kind || 'sine';
    const timing = sourceTiming(grid, fdtd.courantDt, fdtd.C0, kind, scene.cellsPerLambda);
    fdtd.addSource(grid, {
      i: scene.source.i,
      j: scene.source.j,
      kind: timing.kind,
      f0: timing.f0,
      t0: timing.t0,
      spread: timing.spread,
      amp: timing.amp,
    });
  }
  scene.probes.forEach((probe, index) => {
    const id = fdtd.addProbe(grid, { i: probe.i, j: probe.j });
    probe.id = typeof id === 'number' ? id : index;
  });
  return grid;
}
