// Acceptance geometry and closed forms for PR-M1 (media brief §5).
// The strip is the periodicY line used by lineReflect. Times follow the
// brief: Gaussian-modulated sine, spread = 3/(π f0), t0 = 4 spread.

import { C0, courantDt } from "../src/fdtd.js";

export const MU0 = 4e-7 * Math.PI;
export const EPS0 = 1 / (MU0 * C0 * C0);
export const ETA0 = MU0 * C0;

export function squareCourant(dt, dx) {
  return (C0 * dt) / dx;
}

function csqrt(re, im) {
  const mag = Math.hypot(re, im);
  return [Math.sqrt((mag + re) / 2), Math.sign(im) * Math.sqrt(Math.max(0, (mag - re) / 2))];
}

function cmul(a, b) {
  return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
}

function cdiv(a, b) {
  const den = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / den, (a[1] * b[0] - a[0] * b[1]) / den];
}

function cabs(a) {
  return Math.hypot(a[0], a[1]);
}

function carg(a) {
  return Math.atan2(a[1], a[0]);
}

function cexp(re, im) {
  const m = Math.exp(re);
  return [m * Math.cos(im), m * Math.sin(im)];
}

export function pulseShape(f0) {
  const spread = 3 / (Math.PI * f0);
  return { spread, t0: 4 * spread };
}

// εr(Ωb) = εr + σ / (j Ωb ε0), fixed-ω convention from the brief.
function epsAtOmegaB(epsR, sigma, omega, dt) {
  const ob = (2 / dt) * Math.tan((omega * dt) / 2);
  const im = sigma === 0 ? 0 : -sigma / (ob * EPS0);
  return [epsR, im];
}

function sinHalf(epsR, sigma, omega, dt, dx) {
  const ot = (2 / dt) * Math.sin((omega * dt) / 2);
  const root = csqrt(...epsAtOmegaB(epsR, sigma, omega, dt));
  const scale = (dx / 2) * (ot / C0);
  return [scale * root[0], scale * root[1]];
}

function cosHalf(sinH) {
  const sin2 = cmul(sinH, sinH);
  return csqrt(1 - sin2[0], -sin2[1]);
}

// k̃ from [2 sin(k̃ dx/2) / dx]^2 = (Ωt/c)^2 εr(Ωb).
export function discreteK(epsR, sigma, omega, dt, dx) {
  const sinH = sinHalf(epsR, sigma, omega, dt, dx);
  const cosH = cosHalf(sinH);
  const iz = [-sinH[1], sinH[0]];
  const arg = [iz[0] + cosH[0], iz[1] + cosH[1]];
  const ln = Math.log(Math.hypot(arg[0], arg[1]));
  const ang = Math.atan2(arg[1], arg[0]);
  return [(2 * ang) / dx, (-2 * ln) / dx];
}

// η used by the staggered match: η̃ * cos(k̃ dx/2), with
// η̃ = μ0 Ωt dx / (2 sin(k̃ dx/2)). Lossless vacuum→εr reproduces Schneider 7.72.
function matchEta(epsR, sigma, omega, dt, dx) {
  const ot = (2 / dt) * Math.sin((omega * dt) / 2);
  const sinH = sinHalf(epsR, sigma, omega, dt, dx);
  const cosH = cosHalf(sinH);
  const num = (MU0 * ot * dx) / 2;
  const eta = cdiv([num, 0], sinH);
  return cmul(eta, cosH);
}

export function discreteInterface(eps1, sig1, eps2, sig2, omega, dt, dx) {
  const eta1 = matchEta(eps1, sig1, omega, dt, dx);
  const eta2 = matchEta(eps2, sig2, omega, dt, dx);
  const sum = [eta2[0] + eta1[0], eta2[1] + eta1[1]];
  const gamma = cdiv([eta2[0] - eta1[0], eta2[1] - eta1[1]], sum);
  const trans = cdiv([2 * eta2[0], 2 * eta2[1]], sum);
  return { gamma, trans };
}

export function continuousInterface(eps1, sig1, eps2, sig2, omega) {
  const eta = (epsR, sigma) => {
    const eps = EPS0 * epsR;
    const den = sigma * sigma + (omega * eps) ** 2;
    const invRe = sigma / den;
    const invIm = -(omega * eps) / den;
    const scale = omega * MU0;
    return csqrt(-scale * invIm, scale * invRe);
  };
  const eta1 = eta(eps1, sig1);
  const eta2 = eta(eps2, sig2);
  const sum = [eta2[0] + eta1[0], eta2[1] + eta1[1]];
  const gamma = cdiv([eta2[0] - eta1[0], eta2[1] - eta1[1]], sum);
  const trans = cdiv([2 * eta2[0], 2 * eta2[1]], sum);
  return { gamma, trans, n1: Math.sqrt(eps1), n2: Math.sqrt(eps2) };
}

// Continuous Γ for a lossless contrast is (n1-n2)/(n1+n2). The impedance
// form above is the same number. T = 2 n1 / (n1 + n2) is Et/Ei for E.
function cosHalfK(k, dx) {
  const a = (k[0] * dx) / 2;
  const b = (k[1] * dx) / 2;
  return [Math.cos(a) * Math.cosh(b), -Math.sin(a) * Math.sinh(b)];
}

// E-node transmission. Γ̃ from the staggered match is an H-node coefficient;
// the sampled Ez amplitude picks up cos(k̃ dx/2) on each side.
export function discreteTransmission(gamma, k1, k2, dx) {
  const ratio = cdiv(cosHalfK(k1, dx), cosHalfK(k2, dx));
  return cmul([1 + gamma[0], gamma[1]], ratio);
}

export function continuousFresnel(n1, n2) {
  return {
    gamma: (n1 - n2) / (n1 + n2),
    trans: (2 * n1) / (n1 + n2),
  };
}

export function continuousK(epsR, sigma, omega) {
  const eps = EPS0 * epsR;
  const root = csqrt(MU0 * eps, MU0 * (-sigma / omega));
  return [omega * root[0], omega * root[1]];
}

export function alphaBeta(k) {
  return { alpha: -k[1], beta: k[0] };
}

function dft(samples, dt, freq, i0, i1) {
  let re = 0;
  let im = 0;
  const w = 2 * Math.PI * freq * dt;
  const end = Math.min(samples.length, i1);
  for (let n = Math.max(0, i0); n < end; n++) {
    const phase = w * (n + 1);
    const v = samples[n];
    re += v * Math.cos(phase);
    // Minus sine matches a forward wave e^{−jβx} so a round trip shifts by e^{−2jβΔ}.
    im -= v * Math.sin(phase);
  }
  return [re, im];
}

function indexAt(time, dt) {
  return Math.round(time / dt) - 1;
}

function lineSource(api, grid, i, f0, t0, spread) {
  for (let j = 0; j < grid.ny; j++) {
    api.addSource(grid, { i, j, kind: "gaussian", f0, t0, spread, amp: 1 });
  }
}

export function runHalfspace(api, spec) {
  const {
    nx,
    ny = 4,
    dx = 1,
    pml = 10,
    m0,
    source,
    probes,
    eps1,
    sig1 = 0,
    eps2,
    sig2 = 0,
    f0,
    nSteps,
    reference = true,
  } = spec;
  const { spread, t0 } = pulseShape(f0);
  const build = (split) => {
    const grid = api.createGrid({ nx, ny, dx, dy: dx, mode: "tmz", pml, periodicY: true });
    api.setMaterial(grid, { x0: 0, y0: 0, x1: nx - 1, y1: ny - 1, epsR: eps1, sigma: sig1 });
    if (split) {
      api.setMaterial(grid, { x0: m0 + 1, y0: 0, x1: nx - 1, y1: ny - 1, epsR: eps2, sigma: sig2 });
    }
    lineSource(api, grid, source, f0, t0, spread);
    for (const probe of probes) api.addProbe(grid, { i: probe, j: 0 });
    api.step(grid, nSteps);
    return grid;
  };
  const tot = build(true);
  const ref = reference ? build(false) : null;
  return { ref, tot, spread, t0, dt: tot.dt };
}

export function reflectionRatio(refSamples, totSamples, dt, freq, echo0, echo1, inc0, inc1) {
  const echo = new Array(totSamples.length);
  for (let n = 0; n < totSamples.length; n++) echo[n] = totSamples[n] - refSamples[n];
  const echoBin = dft(echo, dt, freq, echo0, echo1);
  const incBin = dft(refSamples, dt, freq, inc0, inc1);
  return cdiv(echoBin, incBin);
}

export function recordSteps(nx, dt, dx, factor) {
  const s = squareCourant(dt, dx);
  return Math.round((factor * nx) / s);
}

// Propagate a reflection coefficient from the probe back to E node m0,
// then optionally on to a plane x = xOverDx * dx. k is the discrete
// wavenumber in the incident medium.
export function gammaOnPlane(gammaProbe, k, cellsToM0, xOverDx, dx) {
  // Echo/incident at the probe is Γ(m0) exp(−2 j k Δ). Shift back by exp(+2 j k Δ).
  const delta = cellsToM0 * dx;
  const phase = cexp(-2 * k[1] * delta, 2 * k[0] * delta);
  const at0 = cmul(gammaProbe, phase);
  const x = xOverDx * dx;
  const shift = cexp(-2 * k[1] * x, 2 * k[0] * x);
  return { at0, atPlane: cmul(at0, shift) };
}

export function deg(rad) {
  return (rad * 180) / Math.PI;
}

export function wrapDeg(delta) {
  let d = delta;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

export function cpmlSetup({ nx, epsR, nIn, dx = 1, pml = 10, source = 700, probe = 1100, dt }) {
  const f0 = C0 / (nIn * Math.sqrt(epsR) * dx);
  const { spread, t0 } = pulseShape(f0);
  const edge = nx - pml;
  const distance = (edge - source) + (edge - probe);
  const centre = t0 + (distance * Math.sqrt(epsR) * dx) / C0;
  const end = centre + 20 * spread;
  const nSteps = Math.ceil(end / dt) + 2;
  const incident = t0 + ((probe - source) * Math.sqrt(epsR) * dx) / C0;
  return { f0, spread, t0, centre, incident, nSteps };
}

export function uniformStrip(api, { nx, ny = 4, dx = 1, pml = 10, epsR, sigma = 0, source, probe, f0, t0, spread, nSteps }) {
  const grid = api.createGrid({ nx, ny, dx, dy: dx, mode: "tmz", pml, periodicY: true });
  api.setMaterial(grid, { x0: 0, y0: 0, x1: nx - 1, y1: ny - 1, epsR, sigma });
  lineSource(api, grid, source, f0, t0, spread);
  api.addProbe(grid, { i: probe, j: 0 });
  api.step(grid, nSteps);
  return grid;
}

export function db20(mag) {
  return 20 * Math.log10(Math.max(mag, 1e-300));
}

function travelGate(tCentre, spread, dt) {
  const half = 6 * spread;
  return [indexAt(tCentre - half, dt), indexAt(tCentre + half, dt)];
}

/**
 * Fresnel strip. Default geometry is the brief's T1/T3 strip: nx = 6000,
 * interface between nodes m0 and m0+1, source 2000 cells before m0,
 * reflection probe 1000 cells before m0, record 3.2 nx/S.
 * Discrete Γ̃ is compared at the material edge (H node, half a cell past m0),
 * which is where the staggered match is real and negative for a lossless step.
 */
export function interfaceCase(api, {
  nx = 6000,
  m0 = 3000,
  source = 1000,
  lead = 1000,
  depth = 200,
  eps1,
  sig1 = 0,
  eps2,
  sig2 = 0,
  nIn,
  dx = 1,
  pml = 10,
  ny = 4,
  factor = 3.2,
  freqs = [0.8, 1, 1.2],
  contPlane = 0.5,
  reference = true,
}) {
  const dense = Math.max(eps1, eps2);
  const f0 = C0 / (nIn * Math.sqrt(dense) * dx);
  const dt = courantDt(dx, dx);
  const nSteps = recordSteps(nx, dt, dx, factor);
  const iR = m0 - lead;
  const iT = depth == null ? null : m0 + depth;
  const probes = iT == null ? [iR] : [iR, iT];
  const run = runHalfspace(api, {
    nx, ny, dx, pml, m0, source, probes, eps1, sig1, eps2, sig2, f0, nSteps, reference,
  });
  const { spread, t0 } = run;
  const c1 = C0 / Math.sqrt(eps1);
  const c2 = C0 / Math.sqrt(Math.max(eps2, 1e-30));
  const tInc = t0 + ((iR - source) * dx) / c1;
  const tEcho = t0 + (((m0 - source) + (m0 - iR)) * dx) / c1;
  const [inc0, inc1] = travelGate(tInc, spread, run.dt);
  const [echo0, echo1] = travelGate(tEcho, spread, run.dt);
  const rows = [];
  for (const scale of freqs) {
    const freq = f0 * scale;
    const omega = 2 * Math.PI * freq;
    const ratio = reflectionRatio(
      run.ref.probes[0].samples,
      run.tot.probes[0].samples,
      run.dt,
      freq,
      echo0,
      echo1,
      inc0,
      inc1,
    );
    const k1 = discreteK(eps1, sig1, omega, run.dt, dx);
    const disc = discreteInterface(eps1, sig1, eps2, sig2, omega, run.dt, dx);
    const cont = continuousInterface(eps1, sig1, eps2, sig2, omega);
    const atEdge = gammaOnPlane(ratio, k1, lead, 0.5, dx).atPlane;
    const atCont = gammaOnPlane(ratio, k1, lead, contPlane, dx).atPlane;
    let trans = null;
    if (iT != null && sig1 === 0 && sig2 === 0) {
      const tArr = t0 + ((m0 - source) * dx) / c1 + ((iT - m0) * dx) / c2;
      const [t0i, t1i] = travelGate(tArr, spread, run.dt);
      const binT = dft(run.tot.probes[1].samples, run.dt, freq, t0i, t1i);
      const binI = dft(run.ref.probes[0].samples, run.dt, freq, inc0, inc1);
      const k2 = discreteK(eps2, sig2, omega, run.dt, dx);
      const tDisc = discreteTransmission(disc.gamma, k1, k2, dx);
      const n1 = Math.sqrt(eps1);
      const n2 = Math.sqrt(eps2);
      trans = {
        mag: cabs(binT) / cabs(binI),
        disc: cabs(tDisc),
        cont: (2 * n1) / (n1 + n2),
      };
    }
    rows.push({
      scale,
      nDense: nIn / scale,
      mag: cabs(ratio),
      magDisc: cabs(disc.gamma),
      magCont: cabs(cont.gamma),
      phaseDiscDeg: wrapDeg(deg(carg(atEdge) - carg(disc.gamma))),
      phaseContDeg: wrapDeg(deg(carg(atCont) - carg(cont.gamma))),
      trans,
    });
  }
  return { rows, nSteps, dt: run.dt, f0 };
}

/**
 * Lossy half-space. Far probe is floor(3/α) cells inside so α L2 ≤ 3.
 * β uses the 2π branch nearest the discrete value; a wrong branch misses 1e-3.
 */
export function lossCase(api, {
  nx,
  m0,
  source,
  tanDelta,
  nIn = 20,
  epsR = 4,
  dx = 1,
  pml = 10,
  ny = 4,
  factor = 3,
  freqs = [0.8, 1, 1.2],
}) {
  const f0 = C0 / (nIn * Math.sqrt(epsR) * dx);
  const omega0 = 2 * Math.PI * f0;
  const dt = courantDt(dx, dx);
  const sigma = tanDelta * omega0 * EPS0 * epsR;
  const k0 = discreteK(epsR, sigma, omega0, dt, dx);
  const aCell = alphaBeta(k0).alpha * dx;
  let L2 = Math.floor(3 / aCell);
  while (L2 > 1 && aCell * L2 > 3) L2 -= 1;
  const L1 = Math.max(1, Math.floor(L2 / 4));
  const nSteps = recordSteps(nx, dt, dx, factor);
  const run = runHalfspace(api, {
    nx, ny, dx, pml, m0, source,
    probes: [m0 + L1, m0 + L2],
    eps1: 1,
    sig1: 0,
    eps2: epsR,
    sig2: sigma,
    f0,
    nSteps,
    reference: false,
  });
  const { spread, t0 } = run;
  const rows = [];
  for (const scale of freqs) {
    const freq = f0 * scale;
    const omega = 2 * Math.PI * freq;
    const k = discreteK(epsR, sigma, omega, run.dt, dx);
    const disc = alphaBeta(k);
    const cont = alphaBeta(continuousK(epsR, sigma, omega));
    const speed = omega / Math.max(disc.beta, 1e-30);
    const bins = [m0 + L1, m0 + L2].map((probe, index) => {
      const tArr = t0 + ((m0 - source) * dx) / C0 + ((probe - m0) * dx) / speed;
      const half = 8 * spread;
      return dft(
        run.tot.probes[index].samples,
        run.dt,
        freq,
        indexAt(tArr - half, run.dt),
        indexAt(tArr + half, run.dt),
      );
    });
    const ratio = cdiv(bins[1], bins[0]);
    const dist = (L2 - L1) * dx;
    const alpha = -Math.log(cabs(ratio)) / dist;
    let phase = Math.atan2(ratio[1], ratio[0]);
    const target = -disc.beta * dist;
    phase += Math.round((target - phase) / (2 * Math.PI)) * 2 * Math.PI;
    const beta = -phase / dist;
    rows.push({
      scale,
      nDense: nIn / scale,
      alpha,
      beta,
      alphaDisc: disc.alpha,
      betaDisc: disc.beta,
      alphaCont: cont.alpha,
      betaCont: cont.beta,
      alphaRel: Math.abs(alpha - disc.alpha) / Math.abs(disc.alpha),
      betaRel: Math.abs(beta - disc.beta) / Math.abs(disc.beta),
      alphaContRel: Math.abs(alpha - cont.alpha) / Math.abs(cont.alpha),
      betaContRel: Math.abs(beta - cont.beta) / Math.abs(cont.beta),
    });
  }
  return { rows, L1, L2, aL2: aCell * L2, sigma, nSteps, dt: run.dt };
}

export function cpmlCase(api, { epsR, nIn = 10, nxRef = 6000, dx = 1, pml = 10, ny = 4 }) {
  const dt = courantDt(dx, dx);
  const source = 700;
  const probe = 1100;
  const spec = cpmlSetup({ nx: 1500, epsR, nIn, dx, pml, source, probe, dt });
  const small = uniformStrip(api, { nx: 1500, ny, dx, pml, epsR, source, probe, ...spec });
  const big = uniformStrip(api, {
    nx: nxRef, ny, dx, pml, epsR, source, probe, ...spec,
  });
  const echo = small.probes[0].samples.map((value, index) => value - big.probes[0].samples[index]);
  const half = 6 * spec.spread;
  const echoBin = dft(echo, small.dt, spec.f0, indexAt(spec.centre - half, small.dt), spec.nSteps);
  const incBin = dft(
    big.probes[0].samples,
    small.dt,
    spec.f0,
    indexAt(spec.incident - half, small.dt),
    indexAt(spec.incident + half, small.dt),
  );
  const mag = cabs(echoBin) / cabs(incBin);
  return { db: db20(mag), mag, nSteps: spec.nSteps, f0: spec.f0 };
}

export { cabs, carg, cdiv, dft, indexAt };
