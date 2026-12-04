import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  C0,
  courantDt,
  createGrid,
  setMaterial,
  addSource,
  addProbe,
  step,
} from "../src/fdtd.js";
import { EPS0, cpmlCase, interfaceCase, lossCase } from "./media-accept.js";
import { GPR_MATERIALS } from "../src/ui/scene.js";

const api = { createGrid, setMaterial, addSource, addProbe, step };

function sha256(array) {
  return createHash("sha256")
    .update(Buffer.from(array.buffer, array.byteOffset, array.byteLength))
    .digest("hex");
}

function log(line) {
  console.log(line);
}

function relMetrics(ref, other) {
  let num = 0;
  let den = 0;
  let peak = 0;
  let maxAbs = 0;
  for (let i = 0; i < ref.length; i++) {
    const d = other[i] - ref[i];
    num += d * d;
    den += ref[i] * ref[i];
    peak = Math.max(peak, Math.abs(ref[i]));
    maxAbs = Math.max(maxAbs, Math.abs(d));
  }
  return {
    relL2: Math.sqrt(num / Math.max(den, 1e-300)),
    maxOverPeak: maxAbs / Math.max(peak, 1e-300),
  };
}

function dftMag(samples, dt, f0, i1) {
  let re = 0;
  let im = 0;
  const w = 2 * Math.PI * f0 * dt;
  for (let n = 0; n < i1; n++) {
    const phase = w * (n + 1);
    re += samples[n] * Math.cos(phase);
    im += samples[n] * Math.sin(phase);
  }
  return Math.hypot(re, im);
}

// Schneider eq. 7.72, abrupt interface (permittivity jumps between E nodes).
function discreteGamma(courant, cellsPerLambdaDielectric, epsR = 4) {
  const n = Math.sqrt(epsR);
  const nFree = cellsPerLambdaDielectric * n;
  const s = Math.sin((Math.PI * courant) / nFree);
  const sin1 = s / courant;
  const sin2 = s / (courant / n);
  const c1 = Math.sqrt(1 - sin1 * sin1);
  const c2 = Math.sqrt(1 - sin2 * sin2);
  return (c2 - n * c1) / (c2 + n * c1);
}

function lineReflect({ pec = false, epsR = 0, cellsDielectric = 25, cellsFree = 40 }) {
  const dx = 1;
  const nFree = epsR ? cellsDielectric * Math.sqrt(epsR) : cellsFree;
  const f0 = C0 / (nFree * dx);
  const pml = 16;
  const src = 180;
  const probe = 230;
  const wall = 290;
  const nx = 360;
  const ny = 4;
  const spread = 1.25 / f0;
  const t0 = 2.6 * spread;
  const nSteps = 700;
  const make = (on) => {
    const g = createGrid({ nx, ny, dx, dy: dx, mode: "tmz", pml, periodicY: true });
    for (let j = 0; j < ny; j++) {
      addSource(g, { i: src, j, kind: "gaussian", f0, t0, spread, amp: 1 });
    }
    if (on && pec) setMaterial(g, { x0: wall, y0: 0, x1: nx - 1, y1: ny - 1, pec: 1 });
    if (on && epsR) setMaterial(g, { x0: wall, y0: 0, x1: nx - 1, y1: ny - 1, epsR });
    addProbe(g, { i: probe, j: 0 });
    step(g, nSteps);
    return g;
  };
  const ref = make(false);
  const tot = make(true);
  const diff = ref.probes[0].samples.map((v, i) => tot.probes[0].samples[i] - v);
  const echoCells = src - pml + (probe - pml);
  const iEcho = Math.floor((t0 + (echoCells * dx) / C0) / ref.dt) - 8;
  const i1 = Math.max(8, Math.min(diff.length, iEcho));
  const mag = dftMag(diff, ref.dt, f0, i1) / dftMag(ref.probes[0].samples, ref.dt, f0, i1);
  return { mag, dt: ref.dt, nFree, i1, nSteps };
}

test("A1 Courant dt formula", () => {
  const dx = 0.02;
  const dy = 0.05;
  const limit = 1 / (C0 * Math.sqrt(1 / dx ** 2 + 1 / dy ** 2));
  const dt = courantDt(dx, dy);
  assert.ok(dt <= limit);
  assert.ok(Math.abs(dt - 0.99 * limit) <= 1e-12 * limit);
  const grid = createGrid({ nx: 16, ny: 12, dx, dy, pml: 3 });
  assert.equal(grid.dt, courantDt(dx, dy));
  const s = (C0 * courantDt(1, 1)) / 1;
  assert.ok(s <= 1 / Math.sqrt(2) + 1e-15);
  log(
    `A1 PASS dt = 0.99/(c*sqrt(1/dx^2+1/dy^2)); square-grid S=${s.toFixed(6)} <= 1/sqrt(2)`,
  );
});

test("A2 cylindrical r^-1/2 within 5% and late-time 1/t tail", () => {
  const dx = 1;
  const cellsPerLambda = 24;
  const f0 = C0 / (cellsPerLambda * dx);
  const pml = 12;
  const radius = 220;
  const nx = 2 * (radius + pml) + 1;
  const cx = (nx / 2) | 0;
  const grid = createGrid({ nx, ny: nx, dx, dy: dx, mode: "tmz", pml });
  const spread = 1.6 / f0;
  const t0 = 2.8 * spread;
  addSource(grid, { i: cx, j: cx, kind: "gaussian", f0, t0, spread, amp: 1 });
  const rs = [50, 80, 110, 140, 170, 200];
  for (const r of rs) addProbe(grid, { i: cx + r, j: cx });
  const travel = (r) => t0 + (r * dx) / C0;
  const nSteps = Math.ceil((travel(200) + 2.2 * spread) / grid.dt) + 5;
  step(grid, nSteps);
  const norms = rs.map((r, k) => {
    const samples = grid.probes[k].samples;
    const i0 = Math.max(0, Math.floor((travel(r) - 1.4 * spread) / grid.dt));
    const i1 = Math.min(samples.length, Math.ceil((travel(r) + 1.4 * spread) / grid.dt));
    let peak = 0;
    for (let n = i0; n < i1; n++) peak = Math.max(peak, Math.abs(samples[n]));
    return peak * Math.sqrt(r);
  });
  const mean = norms.reduce((a, b) => a + b, 0) / norms.length;
  const dev = norms.map((v) => Math.abs(v / mean - 1));
  const maxDev = Math.max(...dev);
  assert.ok(maxDev < 0.05, `spreading deviation ${(100 * maxDev).toFixed(2)}%`);

  const rho = 24;
  const margin = Math.ceil(10.5 * rho);
  const nt = 2 * (margin + 10) + 1;
  const c = (nt / 2) | 0;
  const tail = createGrid({ nx: nt, ny: nt, dx, dy: dx, mode: "tmz", pml: 10 });
  const spreadT = 2.5 * tail.dt;
  const t0t = 4 * spreadT;
  addSource(tail, { i: c, j: c, kind: "gaussian", f0: 0, t0: t0t, spread: spreadT, amp: 1 });
  addProbe(tail, { i: c + rho, j: c });
  const tArr = (rho * dx) / C0;
  step(tail, Math.ceil((18 * tArr + t0t) / tail.dt));
  const samples = tail.probes[0].samples;
  const xs = [];
  const ys = [];
  let pos = 0;
  let neg = 0;
  for (let n = 0; n < samples.length; n++) {
    const t = (n + 1) * tail.dt;
    if (t < 10 * tArr || t > 18 * tArr) continue;
    const v = samples[n];
    if (v > 0) pos++;
    else if (v < 0) neg++;
    if (v === 0) continue;
    xs.push(Math.log(t));
    ys.push(Math.log(Math.abs(v)));
  }
  const m = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / m;
  const my = ys.reduce((a, b) => a + b, 0) / m;
  let num = 0;
  let den = 0;
  for (let i = 0; i < m; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slope = num / den;
  assert.ok(slope < -0.9 && slope > -1.15, `tail slope ${slope}`);
  assert.ok(pos > neg, "late tail should keep the sign of the Green's function");
  log(
    `A2 PASS r^-1/2 max |dev|=${(100 * maxDev).toFixed(2)}% over r=50..200 at ${cellsPerLambda} cells/λ (edge ~20); tail slope ${slope.toFixed(3)} on log|G| vs log t for t in [10,18] ρ/c`,
  );
});

test("A3/T4 PEC |R|=1 within 1e-3", () => {
  const { mag, nFree } = lineReflect({ pec: true, cellsFree: 40 });
  const err = Math.abs(mag - 1);
  assert.ok(err <= 1e-3, `|R|=${mag}`);
  log(`A3/T4 PASS |R|=${mag.toFixed(6)} err=${err.toExponential(3)} within 1e-3 at ${nFree} cells/λ (normal incidence)`);
});

test("A4 boundary reflection energy < 1%", () => {
  const dx = 1;
  const cells = 20;
  const f0 = C0 / (cells * dx);
  const spread = 1.2 / f0;
  const t0 = 2.5 * spread;
  const run = (n, pml) => {
    const g = createGrid({ nx: n, ny: n, dx, dy: dx, mode: "tmz", pml });
    const c = (n / 2) | 0;
    addSource(g, { i: c, j: c, kind: "gaussian", f0, t0, spread, amp: 1 });
    addProbe(g, { i: c + 18, j: c });
    const dist = c - pml;
    const back = ((dist + (dist - 18)) * dx) / C0;
    step(g, Math.ceil((t0 + back + 2 * spread) / g.dt));
    return g.probes[0].samples;
  };
  const small = run(80, 10);
  const large = run(220, 10);
  const n = Math.min(small.length, large.length);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const d = small[i] - large[i];
    num += d * d;
    den += large[i] * large[i];
  }
  const ratio = num / den;
  assert.ok(ratio < 0.01, `energy ratio ${ratio}`);
  log(
    `A4 PASS reflected/incident energy=${ratio.toExponential(3)} (reference domain 220 vs PML domain 80, 10 cells, m=3) at ${cells} cells/λ`,
  );
});

test("A5 dielectric eps_r=4 |R| within 3% of 1/3", () => {
  const cellsDielectric = 25;
  const out = lineReflect({ epsR: 4, cellsDielectric });
  const third = 1 / 3;
  const relThird = Math.abs(out.mag - third) / third;
  const s = (C0 * out.dt) / 1;
  const gamma = discreteGamma(s, cellsDielectric, 4);
  const relDisc = Math.abs(out.mag - Math.abs(gamma)) / Math.abs(gamma);
  assert.ok(relThird <= 0.03, `|R|=${out.mag} vs 1/3`);
  assert.ok(relDisc <= 0.005, `|R|=${out.mag} vs discrete ${gamma}`);
  log(
    `A5 PASS |R|=${out.mag.toFixed(6)} vs 1/3 err=${(100 * relThird).toFixed(3)}% vs discrete Γ̃=${gamma.toFixed(6)} err=${(100 * relDisc).toFixed(3)}% at ${cellsDielectric} cells/λ in the dielectric (${out.nFree} in free space), first reflection, ABC excluded`,
  );
});

test("float32 storage vs float64 CPU", () => {
  const make = (storage) => {
    const g = createGrid({ nx: 40, ny: 32, dx: 1, dy: 1, pml: 6, storage });
    setMaterial(g, { x0: 18, y0: 6, x1: 30, y1: 24, epsR: 4 });
    setMaterial(g, { x0: 10, y0: 4, x1: 12, y1: 26, pec: 1 });
    const f0 = C0 / 20;
    addSource(g, { i: 8, j: 16, kind: "sine", f0, amp: 1 });
    return g;
  };
  const hi = make("float64");
  const lo = make("float32");
  const marks = [100, 500, 2000];
  let done = 0;
  for (const n of marks) {
    step(hi, n - done);
    step(lo, n - done);
    done = n;
    const m = relMetrics(hi.field, lo.field);
    const limit = 1e-4 * Math.max(1, n / 500);
    assert.ok(Number.isFinite(m.relL2));
    assert.ok(m.relL2 <= limit, `n=${n} relL2=${m.relL2} limit=${limit}`);
    log(
      `float32 n=${n} relL2=${m.relL2.toExponential(3)} max|d|/peak=${m.maxOverPeak.toExponential(3)} limit=${limit.toExponential(3)}`,
    );
  }
});

test("scalar mode propagates at c", () => {
  const g = createGrid({ nx: 140, ny: 48, dx: 1, dy: 1, mode: "scalar", pml: 8 });
  const cells = 30;
  const f0 = C0 / cells;
  addSource(g, { i: 24, j: 24, kind: "gaussian", f0, t0: 2 / f0, spread: 0.8 / f0, amp: 1 });
  addProbe(g, { i: 40, j: 24 });
  addProbe(g, { i: 70, j: 24 });
  step(g, 280);
  const argmax = (samples) => {
    let k = 0;
    for (let n = 1; n < samples.length; n++) {
      if (Math.abs(samples[n]) > Math.abs(samples[k])) k = n;
    }
    return k;
  };
  const k0 = argmax(g.probes[0].samples);
  const k1 = argmax(g.probes[1].samples);
  const s = (C0 * g.dt) / g.dx;
  const traveled = (k1 - k0) * s;
  assert.ok(Math.abs(traveled - 30) < 4, `traveled ${traveled} cells`);
  assert.ok(g.u && !g.Ez);
  log(`scalar PASS peak delay ${traveled.toFixed(2)} cells over a 30-cell path (c/sqrt(epsR))`);
});

test("wave phase speed within 0.5% of c after Yee correction", () => {
  const dx = 1;
  const cellsPerLambda = 40;
  const f0 = C0 / (cellsPerLambda * dx);
  const pml = 12;
  const src = 80;
  const x1 = 180;
  const x2 = 196;
  const g = createGrid({ nx: 420, ny: 4, dx, dy: dx, pml, periodicY: true });
  for (let j = 0; j < g.ny; j++) addSource(g, { i: src, j, kind: "sine", f0, amp: 1 });
  addProbe(g, { i: x1, j: 0 });
  addProbe(g, { i: x2, j: 0 });
  const sCourant = (C0 * g.dt) / dx;
  const stepsPerCycle = 1 / (f0 * g.dt);
  const arrive2 = Math.ceil((x2 - src) / sCourant + 6 * stepsPerCycle);
  const nSteps = arrive2 + Math.ceil(10 * stepsPerCycle);
  step(g, nSteps);
  const phaseOf = (samples) => {
    let re = 0;
    let im = 0;
    const w = 2 * Math.PI * f0 * g.dt;
    for (let n = arrive2; n < nSteps; n++) {
      const ph = w * (n + 1);
      re += samples[n] * Math.cos(ph);
      im += samples[n] * Math.sin(ph);
    }
    return Math.atan2(-im, re);
  };
  // 1D Yee relation at ky = 0: sin(ω dt/2) / S = sin(β dx/2).
  // The baseline is 16 cells (< λ/2) so a 0.8c lag cannot alias onto the
  // expected phase by adding or subtracting 2π.
  const sinTerm = Math.sin((Math.PI * sCourant) / cellsPerLambda) / sCourant;
  const betaDx = 2 * Math.asin(sinTerm);
  const expected = betaDx * (x2 - x1);
  let dphi = phaseOf(g.probes[0].samples) - phaseOf(g.probes[1].samples);
  if (dphi < 0) dphi += 2 * Math.PI;
  assert.ok(expected < Math.PI, `baseline phase ${expected} is long enough to alias`);
  assert.ok(Math.abs(dphi - expected) < 0.5, `phase ${dphi} vs ${expected}`);
  const dist = (x2 - x1) * dx;
  const measured = (2 * Math.PI * f0 * dist) / dphi;
  const predicted = (2 * Math.PI * f0 * dx) / betaDx;
  const corrected = measured / (predicted / C0);
  const err = Math.abs(corrected - C0) / C0;
  const flight = dphi / (2 * Math.PI * f0);
  const flightExpected = dist / predicted;
  const flightErr = Math.abs(flight - flightExpected) / flightExpected;
  assert.ok(err < 0.005, `corrected speed ${corrected} c=${C0} err=${err}`);
  assert.ok(flightErr < 0.005, `time of flight ${flight} vs ${flightExpected}`);
  log(
    `wave-speed PASS measured vp=${measured.toExponential(6)} predicted=${predicted.toExponential(6)} (vp/c=${(predicted / C0).toFixed(6)} at ${cellsPerLambda} cells/λ, baseline ${x2 - x1} cells); after correction err=${(100 * err).toFixed(4)}% of c; flight err=${(100 * flightErr).toFixed(4)}%`,
  );
});

test("A9 CPU steps/s at 256^2, 512^2, and 1024^2", () => {
  const report = (n, steps) => {
    const g = createGrid({ nx: n, ny: n, dx: 1, dy: 1, pml: 8 });
    const c = (n / 2) | 0;
    const f0 = C0 / 20;
    addSource(g, { i: c, j: c, kind: "sine", f0, amp: 1 });
    step(g, 5);
    const t0 = performance.now();
    step(g, steps);
    const seconds = (performance.now() - t0) / 1000;
    const rate = steps / seconds;
    assert.ok(rate > 0 && Number.isFinite(rate));
    log(`A9 CPU ${n}^2 steps/s=${rate.toFixed(2)} (${steps} steps, Node ${process.version})`);
    return rate;
  };
  report(256, 80);
  report(512, 40);
  report(1024, 12);
});

test("vacuum CPML and field stay byte-identical at eps_r = 1", () => {
  const grid = createGrid({ nx: 64, ny: 48, dx: 1, dy: 1, pml: 8 });
  const profiles = sha256(grid.aEx);
  assert.equal(profiles, "afd1ee3120328c31ba97bc89377d47ee0c64ddd53ca71ccd3d994163d79e1723");
  setMaterial(grid, { x0: 20, y0: 10, x1: 40, y1: 30, epsR: 9, sigma: 0.01 });
  assert.equal(sha256(grid.aEx), profiles, "an interior material must not retune the vacuum PML");
  const vac = createGrid({ nx: 64, ny: 48, dx: 1, dy: 1, pml: 8 });
  const f0 = C0 / 24;
  addSource(vac, { i: 20, j: 24, kind: "gaussian", f0, t0: 2 / f0, spread: 0.8 / f0, amp: 1 });
  step(vac, 200);
  assert.equal(sha256(vac.field), "0a7def5ba9a539c672af6276adb8dc19879a2e33e92d4bf5ee24aa77e1dbf690");
  const s = (dx) => (C0 * courantDt(dx, dx)) / dx;
  assert.ok(Math.abs(s(1) - s(0.0075)) <= 1e-12);
  assert.ok(Math.abs(s(1) - s(0.0017)) <= 1e-12);
  log("vacuum fingerprint unchanged; Courant S is independent of dx");
});

test("T1 Fresnel R and T at a dielectric step", () => {
  const cases = [
    { eps1: 1, eps2: 4 },
    { eps1: 4, eps2: 9 },
    { eps1: 1, eps2: 25 },
  ];
  for (const item of cases) {
    const out = interfaceCase(api, { ...item, nIn: 20 });
    for (const row of out.rows) {
      const gErr = Math.abs(row.mag - row.magDisc);
      const tErr = Math.abs(row.trans.mag - row.trans.disc);
      const gCont = Math.abs(row.mag - row.magCont) / row.magCont;
      const tCont = Math.abs(row.trans.mag - row.trans.cont) / row.trans.cont;
      log(
        `T1 ${item.eps1}->${item.eps2} ${row.scale} f0 |Γ|=${row.mag.toFixed(6)} discErr=${gErr.toExponential(2)} cont=${(100 * gCont).toFixed(3)}% |T|=${row.trans.mag.toFixed(6)} discErr=${tErr.toExponential(2)} cont=${(100 * tCont).toFixed(3)}% N=${row.nDense.toFixed(2)}`,
      );
      assert.ok(gErr <= 1e-3, `|Γ| ${row.mag} vs ${row.magDisc}`);
      assert.ok(tErr <= 1e-3, `|T| ${row.trans.mag} vs ${row.trans.disc}`);
      assert.ok(row.nDense >= 16, `N ${row.nDense}`);
      assert.ok(gCont <= 0.03, `continuous |Γ| ${(100 * gCont).toFixed(2)}%`);
      assert.ok(tCont <= 0.03, `continuous |T| ${(100 * tCont).toFixed(2)}%`);
    }
  }
});

test("T2 lossy attenuation inside 3 skin depths", () => {
  const cases = [
    { name: "long tanδ=0.1", nx: 6000, m0: 3000, source: 1000, tanDelta: 0.1 },
    { name: "long tanδ=1", nx: 6000, m0: 3000, source: 1000, tanDelta: 1 },
    { name: "short tanδ=0.1", nx: 3000, m0: 1580, source: 1000, tanDelta: 0.1 },
    { name: "short tanδ=1", nx: 3000, m0: 1580, source: 1000, tanDelta: 1 },
  ];
  for (const item of cases) {
    const out = lossCase(api, item);
    assert.ok(out.aL2 <= 3 + 1e-9, `α L2 ${out.aL2}`);
    assert.ok(item.m0 - item.source >= 580);
    for (const row of out.rows) {
      log(
        `T2 ${item.name} ${row.scale} f0 αRel=${row.alphaRel.toExponential(2)} βRel=${row.betaRel.toExponential(2)} αCont=${(100 * row.alphaContRel).toFixed(3)}% βCont=${(100 * row.betaContRel).toFixed(3)}% N=${row.nDense.toFixed(2)} αL2=${out.aL2.toFixed(3)} L=${out.L1}/${out.L2}`,
      );
      assert.ok(row.alphaRel <= 1e-3, `α ${row.alphaRel}`);
      assert.ok(row.betaRel <= 1e-3, `β ${row.betaRel}`);
      assert.ok(row.nDense >= 15.5, `N ${row.nDense}`);
      assert.ok(row.alphaContRel <= 0.035, `continuous α ${row.alphaContRel}`);
      assert.ok(row.betaContRel <= 0.01, `continuous β ${row.betaContRel}`);
    }
  }
});

test("T3 conductor reflection phase on the stated plane", () => {
  const cases = [
    { name: "σ/ωε0=10", ratio: 10, contPlane: 0.5, depth: 4 },
    { name: "σ/ωε0=1e4", ratio: 1e4, contPlane: 1, depth: 1 },
  ];
  for (const item of cases) {
    const dx = 1;
    const nIn = 40;
    const f0 = C0 / (nIn * dx);
    const out = interfaceCase(api, {
      eps1: 1,
      eps2: 1,
      sig2: item.ratio * (2 * Math.PI * f0) * EPS0,
      nIn,
      depth: item.depth,
      contPlane: item.contPlane,
    });
    for (const row of out.rows) {
      const gErr = Math.abs(row.mag - row.magDisc);
      const gCont = Math.abs(row.mag - row.magCont) / row.magCont;
      log(
        `T3 ${item.name} ${row.scale} f0 |Γ|=${row.mag.toFixed(6)} discErr=${gErr.toExponential(2)} cont=${(100 * gCont).toFixed(3)}% phaseDisc=${row.phaseDiscDeg.toFixed(4)}° phaseCont=${row.phaseContDeg.toFixed(3)}° plane=${item.contPlane} dx`,
      );
      assert.ok(gErr <= 1e-3, `|Γ| ${gErr}`);
      assert.ok(gCont <= 0.03, `continuous |Γ| ${gCont}`);
      assert.ok(Math.abs(row.phaseDiscDeg) <= 0.05, `phase vs discrete ${row.phaseDiscDeg}`);
      assert.ok(Math.abs(row.phaseContDeg) <= 2, `phase vs continuous ${row.phaseContDeg}`);
    }
  }
});

function edgeEchoDb(epsR, { ground = false, mainPml = false } = {}) {
  const ny = 64;
  const pml = 10;
  const dx = 1;
  const airJ = 16;
  const groundJ = 48;
  const srcI = 36;
  const probeI = 24;
  const shift = 120;
  const j = ground ? groundJ : airJ;
  const speed = ground ? C0 / Math.sqrt(epsR) : C0;
  const make = (nx, origin) => {
    const grid = createGrid({ nx, ny, dx, dy: dx, pml, mode: "tmz" });
    setMaterial(grid, { x0: 0, y0: ny / 2, x1: nx - 1, y1: ny - 1, epsR, sigma: 0 });
    if (mainPml) {
      const bare = createGrid({ nx, ny, dx, dy: dx, pml, mode: "tmz" });
      for (const key of ["aEx", "bEx", "aHx", "bHx", "aEy", "bEy", "aHy", "bHy"]) {
        grid[key].set(bare[key]);
      }
    }
    const f0 = C0 / (16 * dx);
    const spread = 3 / (Math.PI * f0);
    const t0 = 4 * spread;
    addSource(grid, { i: srcI + origin, j, kind: "gaussian", f0, t0, spread, amp: 1 });
    addProbe(grid, { i: probeI + origin, j });
    return { grid, f0, spread, t0 };
  };
  const near = make(140, 0);
  const far = make(140 + shift, shift);
  const dist = (srcI - pml) + (probeI - pml);
  const centre = near.t0 + (dist * dx) / speed;
  const nSteps = Math.ceil((centre + 20 * near.spread) / near.grid.dt) + 2;
  step(near.grid, nSteps);
  step(far.grid, nSteps);
  const echo = near.grid.probes[0].samples.map((value, index) => value - far.grid.probes[0].samples[index]);
  const half = 6 * near.spread;
  const i0 = Math.max(0, Math.round((centre - half) / near.grid.dt) - 1);
  const i1 = Math.max(i0 + 1, Math.round((centre + half) / near.grid.dt) - 1);
  const bin = (samples, a, b) => {
    let re = 0;
    let im = 0;
    const w = 2 * Math.PI * near.f0 * near.grid.dt;
    for (let n = a; n < b && n < samples.length; n++) {
      const phase = w * (n + 1);
      re += samples[n] * Math.cos(phase);
      im -= samples[n] * Math.sin(phase);
    }
    return Math.hypot(re, im);
  };
  const mag = bin(echo, i0, i1) / Math.max(bin(far.grid.probes[0].samples, i0, i1), 1e-300);
  return 20 * Math.log10(Math.max(mag, 1e-300));
}

test("mixed-host CPML edges are not worse than the unscaled profile", () => {
  for (const epsR of [25, 80]) {
    for (const ground of [false, true]) {
      const scaled = edgeEchoDb(epsR, { ground, mainPml: false });
      const main = edgeEchoDb(epsR, { ground, mainPml: true });
      const side = ground ? "ground" : "air";
      log(`mixed εr=${epsR} ${side} scaled=${scaled.toFixed(2)} dB main=${main.toFixed(2)} dB delta=${(scaled - main).toFixed(2)} dB`);
      assert.ok(scaled <= main + 0.5, `${side} εr=${epsR} ${scaled} dB vs main ${main} dB`);
    }
  }
});

test("simple-wave dry sand decays like the electromagnetic path", () => {
  const sand = GPR_MATERIALS.find((item) => item.id === "dry-sand");
  assert.ok(sand);
  const measure = (mode) => {
    const dx = 1;
    const grid = createGrid({ nx: 360, ny: 4, dx, dy: dx, mode, pml: 10, periodicY: true });
    setMaterial(grid, { x0: 0, y0: 0, x1: grid.nx - 1, y1: grid.ny - 1, epsR: sand.epsR, sigma: sand.sigma });
    const f0 = C0 / (24 * Math.sqrt(sand.epsR) * dx);
    const spread = 3 / (Math.PI * f0);
    const t0 = 4 * spread;
    const src = 70;
    const p1 = 120;
    const p2 = 160;
    for (let j = 0; j < grid.ny; j++) addSource(grid, { i: src, j, kind: "gaussian", f0, t0, spread, amp: 1 });
    addProbe(grid, { i: p1, j: 0 });
    addProbe(grid, { i: p2, j: 0 });
    const speed = C0 / Math.sqrt(sand.epsR);
    const arrive = t0 + ((p2 - src) * dx) / speed;
    step(grid, Math.ceil((arrive + 8 * spread) / grid.dt) + 4);
    const dft = (samples, iProbe) => {
      const travel = t0 + ((iProbe - src) * dx) / speed;
      const a = Math.max(0, Math.round((travel - 4 * spread) / grid.dt) - 1);
      const b = Math.round((travel + 4 * spread) / grid.dt);
      let re = 0;
      let im = 0;
      const w = 2 * Math.PI * f0 * grid.dt;
      for (let n = a; n < b && n < samples.length; n++) {
        const phase = w * (n + 1);
        re += samples[n] * Math.cos(phase);
        im -= samples[n] * Math.sin(phase);
      }
      return Math.hypot(re, im);
    };
    const alpha = Math.log(dft(grid.probes[0].samples, p1) / dft(grid.probes[1].samples, p2)) / ((p2 - p1) * dx);
    return { alpha, ca: grid.ca[p1] };
  };
  const em = measure("tmz");
  const simple = measure("scalar");
  log(`D2 dry sand Ca em=${em.ca.toFixed(6)} simple=${simple.ca.toFixed(6)} α/cell em=${(em.alpha).toExponential(3)} simple=${simple.alpha.toExponential(3)}`);
  assert.ok(simple.ca > 0.99, `simple Ca ${simple.ca} should not look like metal`);
  assert.ok(Math.abs(simple.ca - em.ca) / em.ca < 1e-9, `Ca ${simple.ca} vs ${em.ca}`);
  assert.ok(Math.abs(simple.alpha - em.alpha) / Math.abs(em.alpha) < 1e-3, `decay ${simple.alpha} vs ${em.alpha}`);
});

test("T6 scaled CPML echo at or below -85 dB", () => {
  for (const epsR of [1, 4, 25, 80]) {
    const out = cpmlCase(api, { epsR, nIn: 10, nxRef: 6000 });
    log(`T6 εr=${epsR} N=10 R=${out.db.toFixed(2)} dB (${out.nSteps} steps, ref 6000)`);
    assert.ok(out.db <= -85, `R ${out.db} dB`);
  }
});
