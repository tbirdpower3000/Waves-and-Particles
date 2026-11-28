# Waves-and-Particles: media and vacuum research brief (r1)

**Status:** r1, **UNREVIEWED** (awaits Science Lab's recheck of the repairs below). r0 (`b4967eda…`) returned PARTIAL from Science Lab (review sha `357f6309…`); r1 is repair cycle 1 of 2. **Prepared by:** SRA for Code Lab (Brian's ask), Sat Nov 28, 2026 (ET). **Scope:** read-only research and brief. No repo writes, PRs, comments, outreach or spend.
**Repo read:** `tbirdpower3000/Waves-and-Particles` at commit **`6edd1c00e28aade367b5c281489e43c9460514b3`** (merge of PR #18, Nov 21, 2026, 11:17 PM ET), cloned read-only to `/workspace/wap-media-ro`. Every `file:line` below refers to that commit.
**Labels:** **QUOTED** = read in an opened source (URL in the claim table). **COMPUTED** = calculated by SRA in a script in this folder. **ESTIMATED** = judgement. **UNKNOWN** = not verified.
**Scripts:** unchanged from r0 and still the source of every number not listed in the changelog: `media_r0_targets.py`, `media_r0_fdtd1d.py`, `media_r0_stability.py`. New in r1: `media_r1_common.py` (shared 1D replica plus a driver that runs the repo's real `src/fdtd.js` through node, read-only), `media_r1_repo_run.mjs` (the node driver), `media_r1_cpml.py` (R1), `media_r1_t2_geometry.py` and `media_r1_t2_cont.py` (R2), `media_r1_interface.py` (T1 and T3 on the real solver; R3 and the T1 gate), `media_r1_nits.py` (R4). Each `.py` has a matching `.out`. The older `media_*.py` files in this folder are from the lost run. This brief does not use them.
**Reused by reference (not re-derived):** `fdtd-validation-brief-r1.md` (sha `3f09a066…`, passed review): Courant limit (V1), 2D Green's function and late-time tail (V2), PEC phase (V3), discrete Fresnel Γ̃ (V4, Schneider eqs. 7.40, 7.72, 7.96), CPML σ_opt and κ/α ranges (§2), and the Yee dispersion method (§3).


## Changelog r0 → r1 (repair cycle 1 of 2; responds to `sciencelab-review-of-media-vacuum-brief-r0-b4967eda.md`)

| Repair | What changed | Where in r1 |
|---|---|---|
| **R1 (blocking)** | The r0 CPML record ended before the echo arrived for N_in ≥ 20, so r0's "≤ −83 dB" and "−102 dB" were not reflection measurements. Redone with a record that includes the echo, gated and cross-checked, on the **unmodified repo solver** and on the replica (they agree to 1e-10 dB). Real values: **−88.8 to −91.7 dB in vacuum, −64.9 to −78.5 dB at εr = 25 and 80, and −88.4 to −91.9 dB with σ_max/√εr.** Finding 5, the §3.1 CPML table and paragraph, and the T6 gate were rewritten. | Finding 5; §3.1 (CPML bullet and table); §5 test method and T6; claim table; UNKNOWNs |
| **R2** | T2 and T5 now state the geometry: source 2000 cells before the interface (also 580), record 3·nx/S = 25 712 (12 856 for the 580-cell case) steps, far probe within **αL₂ ≤ 3** e-folds. Mechanism and error-versus-depth measured. The T2 tolerance is stated as geometry-safe. | §5 test method and T2, T5 |
| **R3** | T3 phase reference plane stated. The r0 "10° to 17° off" was a plane artifact (E node 0). On the common plane it is **−0.56° to −1.02°** (σ/ωε0 = 10) and **+0.72° to +0.89°** (σ/ωε0 = 1e4). | §5 T3 |
| **R4 nits** | Finding 1 wording; machine epsilon vs unit roundoff; GPR "within rounding" replaced by measured ratios; Meissner–Wentz τ 0.77 %; T1 gate 3 %; gprMax m = 4 vs repo m = 3; fixed-ω convention; Kaatze primary unopened. | Finding 1; Finding 3 and §2.1; §2.2; §3.1; §3.3; §5 T1; claim table |

## Findings first

1. **Lossy media already work in all three backends but nobody can reach them.** `sigma` flows through `setMaterial` into `Ca`/`Cb` on CPU, WASM and GPU, yet the UI hard-codes `sigma: 0` (`src/ui/scene.js:51,57`) and **no closed-form loss test exists**. The only test with σ ≠ 0 is a JS↔WASM parity case (`tests/fdtd-wasm.test.js:110`, σ = 0.001). The repo solver reproduces the discrete closed forms for loss to **≤ 1.3e-6 at αL₂ ≤ 3** (≤ 1.4e-3 at 12 e-folds) (COMPUTED, §5 T2). The smallest useful PR is tests plus a σ input plus GPR presets, with **zero new GPU buffers**.
2. **The default resolution fails in dense media.** The app sets 24 cells per *vacuum* wavelength with `dx = 1 m` (`scene.js:11,15`). Inside εr = 25 that is **4.8 cells/λ (−8.1 % phase velocity)**. Inside εr = 80 (water) it is **2.7 cells/λ, above the grid's axial cutoff, so the wave is evanescent** (COMPUTED, `media_r0_targets.out` §11). Resolution must be set in the densest medium.
3. **Vacuum constants are fine.** The repo uses the pre-2019 `MU0 = 4π×10⁻⁷` (`src/fdtd.js:20`, `rust/fdtd-wasm/src/lib.rs:9`). That is **1.3e-10** off CODATA 2022 μ0, inside CODATA's own 1.6e-10 uncertainty and **451× below float32 unit roundoff** (2⁻²⁴ = 5.96e-8; machine epsilon 1.19e-7 is 903×) (COMPUTED). Change the label, not the number.
4. **Dispersive media fit the GPU budget.** `ezMain` binds **6 of the 8** default storage buffers (QUOTED spec limit; counted in `src/gpu/webgpu.js:345-349`). A single-pole Debye or Drude ADE needs one more per-cell state (**+1 MiB at 512²**, COMPUTED). Lorentz needs two. All are stable at the repo's S = 0.700036 in the von Neumann check (COMPUTED). With the Crank–Nicolson ADE the grid has an **exact discrete dispersion relation**, which gives acceptance tests with closed-form targets.
5. **The repo's CPML is weaker in a dense host than r0 said, and 1/√εr scaling fixes it.** With the echo included (r0 stopped recording before it arrived), the unmodified 10-cell CPML reflects **−88.8 to −91.7 dB in vacuum, −69.8 to −78.5 dB at εr = 25 and −64.9 to −70.8 dB at εr = 80** (N_in = 10 to 40, normal incidence, 1D). Scaling σ_max by 1/√εr gives **−88.4 to −91.9 dB at every εr**, a 13 to 24 dB gain at εr = 25 and 80. A 20-cell unscaled CPML reaches −90 dB at εr = 80. Both versions are adequate for teaching (−65 dB is a 0.056 % amplitude echo), but **r0's T6 gate would fail the unmodified repo**. Oblique incidence in 2D is UNKNOWN (COMPUTED, `media_r1_cpml.out`).

**Recommended first PR (PR-M1):** expose σ, add sourced GPR material presets and a "cells per wavelength in the densest medium" rule, and add six acceptance tests (§5). It touches no shader and adds no buffer. **Decision for Code Lab:** keep the CPML as is and gate T6 at −60 dB, or add the 1/√εr scaling (two code sites, §3.1) and gate at −85 dB.


## 1. The solver as it stands (repo facts, QUOTED from the code)

| Item | What the code does | Where |
|---|---|---|
| Grid | 2D TMz Yee. Ez at nodes, Hx at (i, j+½), Hy at (i+½, j). Scalar mode reuses the stagger with μ = 1, ε = εr/c². | `src/fdtd.js:1-16`, `:200-201` |
| Constants | `C0 = 299792458`, `MU0 = 4e-7*π`, `EPS0 = 1/(MU0 C0²)`. The same in Rust. | `src/fdtd.js:18-21`; `lib.rs:8-10` |
| Time step | `dt = 0.99/(c·sqrt(1/dx²+1/dy²))`, so **S = 0.700036** on a square grid. | `src/fdtd.js:24-30`; `lib.rs:19-26` |
| Units | SI. The UI uses `dx = 1` m on a 512×512 grid ("Each cell is 1 m"). Grid max is 512. | `scene.js:11`; `field-panel.js:127`; `params.js:2` |
| Ez update | `Ez = Ca·Ez + Cb·(dHy − dHx)`, with `Ca = (1−L)/(1+L)`, `Cb = (dt/ε)/(1+L)`, `L = σ·dt/(2ε)`, `ε = ε0·εr` per cell. PEC cells force `Ca = Cb = 0` and Ez = 0. | `src/fdtd.js:123-134`, `:346-383`; `lib.rs:175-186`, `:290-356` |
| H update | `Hx −= ch·∂yEz`, `Hy += ch·∂xEz` with one global `ch = dt/μ0`. **There is no per-cell μr.** | `src/fdtd.js:203`, `:295-344`; WGSL `p.ch` at `webgpu.js:23,50,69` |
| Per-cell material | `epsR` and `sigma` (Float64), `pec` (Uint8). `setMaterial` uses inclusive cell indices and rewrites `Ca`/`Cb`. | `src/fdtd.js:186-194`, `:234-259`; `lib.rs:458` |
| CPML | Roden–Gedney, κ = 1, α = 0, cubic (m = 3). Peak `σ/ε0 = 0.8(m+1)c/Δ`, the vacuum σ_opt for every host. E profile at (i+½)Δ, H profile at (i+1)Δ. `b = exp(−σ·dt/ε0)`, `a = b − 1`. ψ is added to the curl, so loss and εr stay in `Ca`/`Cb`. The outer node is PEC. | `src/fdtd.js:8-13`, `:69-117`; `lib.rs:28-30`, `:65-83` |
| Sources | Soft Ez source, adding the running sum of the waveform each step. | `src/fdtd.js:59-67`, `:439-444` |
| GPU buffers | One uniform (`Params`, 64 B) and storage `field`, `hx`, `hy` (f32), `psi` (vec4f: ψHxy, ψHyx, ψEzx, ψEzy), `mat` (vec4f: Ca, Cb, pec, **w unused**), `pml` (8 profiles × max(nx, ny)). | `webgpu.js:3-5`, `:27-33`, `:215-236`, `:269-282`, `:318-327` |
| Buffers per entry point | `hxMain` and `hyMain` use 4 storage buffers. **`ezMain` uses 6** (bindings 1, 2, 3, 4, 5, 7). The source and probe kernels use 4 each. The device is created with `requestDevice()` and no `requiredLimits`, so the defaults apply. | `webgpu.js:345-349`, `:130-134`, `:289` |
| Existing tests | A1 Courant, A2 r^−½ and t⁻¹ tail, A3 PEC \|R\| within 2 %, A4 PML energy, A5 εr = 4 \|R\| within 3 % of 1/3 (it also prints discrete Γ̃), plus a phase-speed test at 40 cells/λ and a JS↔WASM parity case with σ = 0.001 (no analytic loss check). | `tests/fdtd.test.js:48-57`, `:93-234`, `:288`; `tests/fdtd-wasm.test.js:110` |

## 2. Vacuum

### 2.1 Constants and units

| Constant | CODATA 2018 (QUOTED) | CODATA 2022 (QUOTED) | Status |
|---|---|---|---|
| c | 299 792 458 m s⁻¹ | same | **exact**. c is one of the seven SI defining constants after the 26th CGPM (2018) revision, SI Brochure 2019 (QUOTED, BIPM). |
| μ0 | 1.256 637 062 12(19)e-6 N A⁻² | 1.256 637 061 27(20)e-6 N A⁻² | **measured**, relative uncertainty 1.6e-10 (QUOTED, NIST) |
| ε0 | 8.854 187 8128(13)e-12 F m⁻¹ | 8.854 187 8188(14)e-12 F m⁻¹ | measured, 1.6e-10 (QUOTED) |
| Z0 | 376.730 313 668(57) Ω | 376.730 313 412(59) Ω | measured, 1.6e-10 (QUOTED) |

- **Consistency:** `1/sqrt(μ0ε0)/c − 1 = −6.0e-13` and `μ0c/Z0 − 1 = +7.9e-14` with the 2022 values (COMPUTED).
- **Repo values:** `4π×10⁻⁷` sits **+1.320e-10** from CODATA 2022 μ0. The repo's ε0 is **−1.332e-10** off and its Z0 = 376.730313462 Ω is **+1.321e-10** off (COMPUTED). Float32 machine epsilon is 2⁻²³ = 1.19e-7 and unit roundoff is 2⁻²⁴ = 5.96e-8, so the repo deviation is 451× below unit roundoff (COMPUTED, `media_r1_nits.out`). **Action:** keep the numbers and change the code comment to "pre-2019 SI value; agrees with CODATA 2022 to 1.3e-10".
- **Normalization:** CPU and WASM run in SI float64. The GPU stores `Ca`, `Cb` and `ch` in f32. At `dx = 1 m`, `Cb ≈ dt/ε0 ≈ 264` and `ch ≈ 1.86e-3`. At `dx = 1 mm`, `Cb ≈ 0.26` and `ch ≈ 1.9e-6` (ESTIMATED from the formulas). Both are far inside the f32 range, so a "cell size" control needs no rescaling.

### 2.2 Numerical vacuum vs true vacuum (COMPUTED, `media_r0_targets.out` §2)

**Convention (stated in r1):** **fixed ω.** N is the number of cells per wavelength *inside the medium at the same ω*. A fixed-k convention gives a smaller error at low N: −6.9 % instead of −8.1 % at εr = 25, N = 4.8 (`media_r1_nits.out` §2, COMPUTED).

The method is the 2D Yee relation from the prior brief §3. A wave in a medium sees an effective Courant number **S/√εr**, so the error depends on εr as well as N (cells per in-medium wavelength).

| εr | N = 10 axis | N = 20 axis | N = 24 axis | N = 40 axis | N = 20 diagonal |
|---|---|---|---|---|---|
| 1 | −0.868 % | −0.212 % | −0.147 % | −0.053 % | −0.004 % |
| 4 | −1.49 % | −0.364 % | −0.252 % | −0.090 % | −0.156 % |
| 25 | −1.66 % | −0.406 % | −0.281 % | −0.101 % | −0.198 % |
| 80 | −1.68 % | −0.412 % | −0.285 % | −0.102 % | −0.204 % |

- In vacuum at 24 cells/λ the phase lags **5.3° per 10 wavelengths**. At εr = 80 it lags 10.3° (COMPUTED).
- **Courant limit:** S ≤ 1/√2 = 0.707107. The von Neumann check gives a maximum |g| of exactly 1 at S = 0.700036, a marginal 1 + 2e-12 at 1/√2, and **1.46 at S = 0.72** (COMPUTED, `media_r0_stability.out`). The prior brief V1 has the sources.

### 2.3 Benchmarks with closed-form answers

| Benchmark | Closed form | Use in the app | Label |
|---|---|---|---|
| Plane wave | A grid with `periodicY: true` and a y-uniform source is exactly the 1D scheme. Phase velocity follows the discrete relation `sin(ωdt/2)/S = sin(k̃dx/2)`. | Already used by `lineReflect` and the phase-speed test. Reuse it for every §5 test. | QUOTED code; relation in prior brief |
| Line source | `(−j/4)·H0^(2)(kρ)` (e^{jωt}). Far field ∝ ρ^−½, phase kρ − π/4. | Use exact `H0^(2)` for kρ < 20. The asymptotic form is off by 0.06 % in amplitude and **0.71° in phase at kρ = 10**, and by 1.2 % and 3.3° at kρ = 2. | prior brief V2; errors COMPUTED |
| 2D Gaussian beam | `u = (q0/q)^{1/2}·exp(−jkx²/2q)`, `q = z + j·zR`, `zR = πw0²/λ`. On-axis \|u\|² ∝ w0/w (not (w0/w)²), and the **Gouy phase is ½·atan(z/zR)**, 90° in total. | A paraxial check needs w0 ≥ 2λ. That gives zR = 12.6λ = 302 cells at 24 cells/λ, which fits the 512 grid. | COMPUTED: residual of the 2D paraxial equation is 1.4e-9 for the ½ power vs 1.2e-2 for the 3D form. The w0 ≥ 2λ rule is ESTIMATED. |
| Cavity modes | A 1D PEC cavity of length a has `f_n = n·c/(2a)`. | Use the existing PEC and probe FFT. See §2.4. | standard result; numbers COMPUTED |

### 2.4 Quantum vacuum (Casimir): what a classical solver can honestly show

- **In scope, no new code:** **classical mode counting.** Place two PEC walls a apart, kick the field with a pulse, and FFT a probe. Peaks sit at `f_n = n·c/(2a)` (TMz, Ez = 0 on the plates). The count below f is `floor(2af/c)`. With a = 64 cells, modes n ≤ 6 are resolved at ≥ 20 cells/λ (COMPUTED). **Required label:** "Classical cavity eigenmodes. The Casimir energy is a regularized sum of ħω/2 over these modes. The app does not compute that sum or the force."
- **Possible but out of scope:** real Casimir forces from classical FDTD. Rodriguez, McCauley, Joannopoulos and Johnson evolve E and H "in response to a set of current sources, in a modified medium with frequency-independent conductivity" (QUOTED, arXiv:0904.0267). Meep's tutorial adds σ ≈ 0.5/d and integrates a stress tensor over a closed surface (QUOTED). The method needs many source runs per geometry. **Cost: high (ESTIMATED).**
- **Scale check:** the ideal-PEC 3D pressure `π²ħc/(240a⁴)` (QUOTED formula) is **1.3 mPa at a = 1 µm** and **1.3e-27 Pa at the app's 1 m cell scale** (COMPUTED). A force readout at app scale would mean nothing.


## 3. Media

### 3.1 Per-cell εr, μr, σ

- **Update coefficients:** `Ca`/`Cb` above are the standard semi-implicit lossy update (Schneider §3.12 and §5.7, QUOTED section titles). `Da`/`Db` for H do not exist yet. Per-cell μr (and magnetic loss σ*) would replace the global `ch` with per-cell `Da`/`Db` for Hx and Hy. That costs **+8 B/cell (+2 MiB at 512²)** (COMPUTED) and one more storage buffer in `hxMain` and `hyMain` (4 → 5).
- **Stability with loss:** the semi-implicit update has **no growing mode for any σ ≥ 0** at S = 0.700036. I checked L = σdt/2ε from 1e-3 to 1e4 (COMPUTED). Accuracy is another matter. At `dx = 1 m`, sea water (σ = 4.8 S/m) gives **L = 7.9 and Ca = −0.78**, and copper gives Ca → −1 (COMPUTED, §8). A negative Ca makes Ez flip sign each step inside the conductor, and the skin depth is far below one cell. **Rule for the UI:** if the skin depth is under 2 cells, warn the user or treat the cell as PEC (ESTIMATED threshold).
- **Discrete reflection at an interface (new closed form, COMPUTED):** the repo puts εr and σ on Ez nodes, so a material edge falls on an H node. That is Schneider's abrupt case (eq. 7.72). For any CN-type material (lossless, lossy, Debye, Drude), Γ̃ and T̃ follow from matching discrete plane waves: H is continuous at x = ½dx and E is continuous at x = dx. The discrete impedance is `η̃ = μ0·Ω_t·dx/(2·sin(k̃dx/2))`. For εr 1 → 4 the magnitudes equal Schneider 7.72 to six digits: **|Γ̃| = 0.337499 at 20 cells/λ dense** and **0.335987 at 25** (`media_r0_fdtd1d.out` §A).
- **CPML when the background is not vacuum.** gprMax scales `σ_max = 0.8(m+1)/(Z0·d·sqrt(εr·μr))` by the host (QUOTED, `pml.py:130-146`). Its default profile is **quartic (m = 4**, `pml.py:77,128`); the repo's is cubic (m = 3). The "σ_max/√εr" variant below changes only the host scaling and keeps m = 3. The repo does not scale (`src/fdtd.js:69-72`).
- **Protocol (r1, repeatable):** strip of 1500 cells, source at i = 700, probe at i = 1100, uniform host εr, 10-cell CPML. Reference strip of 6000 cells. Echo = difference of the two probe records. **Record length = expected echo centre + 20 pulse widths**, so the whole echo is inside (r0 stopped at 1799 steps for εr = 1, before the N = 40 echo at step ~1904). R(f0) = |DFT of echo| / |DFT of incident|. The gated window (from 6 pulse widths before the expected echo to the end of the record) gives the same value as the full record to 0.1 dB. The pulse width (1.5, 3 or 6 cycles) does not matter (−78.2 dB in all three at εr = 25). The repo solver (`src/fdtd.js` through node) and the numpy replica agree to **1e-10 dB** on every entry (COMPUTED, `media_r1_cpml.out` §A to §D).
- **Result (COMPUTED), R(f0) in dB at N_in = 10 / 20 / 40:**

| Host εr | Unmodified repo σ_max | σ_max/√εr | Science Lab (their echo-gated runs, QUOTED from their review) |
|---|---|---|---|
| 1 | −88.8 / −91.6 / −91.7 | same | −88.8 / −91.6 / −91.7 |
| 4 | −81.0 / −85.6 / −85.7 | −88.4 / −91.2 / −91.7 | −81.0 / −85.6 / −85.7; −88.5 / −91.2 / −91.7 |
| 25 | −69.8 / −78.2 / −78.5 | −88.4 / −91.6 / −91.1 | −69.8 / −78.2 / −78.5; −88.4 / −91.6 / −91.1 |
| 80 | −64.9 / −70.1 / −70.8 | −88.4 / −91.9 / −90.7 | −64.9 / −70.1 / −70.8; −88.4 / −91.9 / −90.7 |

  **Reconciliation:** I wrote my own protocol and drivers (`media_r1_cpml.py`, `media_r1_repo_run.mjs`). My values equal Science Lab's to the printed digit, except one entry that differs by 0.1 dB (εr = 4 scaled, N = 10: −88.4 vs −88.5), which I attribute to rounding in their patched copy (ESTIMATED). The r0 error is also reproduced: the r0 window gives −97.3 and −145.9 dB at εr = 1, N = 20 and 40, and −83.4 and −127.5 dB at εr = 80, against echo-inclusive −91.6, −91.7, −70.1 and −70.8 dB. Peak echo steps (1795, 1901, 16 256, 17 035) fall within 203 steps (1.3 %) of the expected centres (1795, 1904, 16 053, 17 029), and each lies well inside the record (ends 2340, 2995, 20 933, 26 789).
- **Band and thickness (COMPUTED):** across 0.8 to 1.2 f0 at N_in = 20 the unmodified repo gives −91.6 to −91.3 (εr = 1), −85.7 to −85.1 (4), −79.0 to −76.1 (25) and −70.0 to −71.3 dB (80); the scaled version gives −91.9 to −90.8 dB throughout. Thickness at εr = 80, N_in = 20: unmodified **−70.1 / −82.4 / −90.1 dB at 10 / 15 / 20 cells**; scaled **−91.9 / −101.6 / −109.1 dB**. At εr = 25: −78.2 / −87.6 / −95.2 (unmodified), −91.6 / −101.6 / −109.1 (scaled).
- **Why the vacuum floor is about −91.7 dB (ESTIMATED):** it does not depend on N or εr once scaled, so it looks like discretization reflection of the cubic profile at 10 cells. The unmodified repo is worse in a dense host because its peak σ is √εr times σ_opt, which makes the ramp steeper per cell.
- **Recommendation:** **both options are defensible for a teaching tool, and neither is needed for PR-M1.** (a) Keep the CPML and set T6 at −60 dB (worst measured −64.9, margin 4.9 dB). (b) Divide the CPML σ by √εr of the host at the boundary (`sigmaNormMax` in `src/fdtd.js:69-72` and `sigma_norm_max` in `rust/fdtd-wasm/src/lib.rs:28-30`; the GPU path reads the same `a`/`b` arrays through `packPml`, `webgpu.js:269-282`, so it follows) and set T6 at −85 dB (worst measured −88.4, margin 3.4 dB). With (b), 10 cells give −88 to −92 dB at εr up to 80; unmodified needs 20 cells to reach −90 dB at εr = 80. Option (b) assumes a uniform host at the boundary. Mixed hosts along an edge are untested (UNKNOWN), and gprMax uses the average εr of the underlying material (QUOTED).


### 3.2 Dispersive media

All three models below add a polarization-current state J per pole on Ez only, because TMz has one E component.

| Model | Physics and use | Update (Crank–Nicolson ADE) | Extra state per cell | Stability (COMPUTED unless stated) |
|---|---|---|---|---|
| **Debye** | Water and wet soil. `εr(ω) = ε∞ + Δε/(1+jωτ)`. | `J¹ = Cjj·J⁰ + Cje·(E¹ − E⁰)`, `Cjj = (1−dt/2τ)/(1+dt/2τ)`, `Cje = (ε0Δε/τ)/(1+dt/2τ)` (Schneider eqs. 10.35–10.36, QUOTED) | 1 f32 per pole (+1 MiB at 512²) | No growing mode for τ/dt from 0.05 to 100 at S = 0.700036. Accuracy needs τ/dt ≳ 0.5, otherwise Cjj < 0 (ESTIMATED). |
| **Drude** | Plasma (ionosphere) and metals. `εr = ε∞ − ωp²/(ω² − jgω)`. | `J¹ = Cjj·J⁰ + Cje·(E¹ + E⁰)`, `Cjj = (1−g·dt/2)/(1+g·dt/2)`, `Cje = (ε0ωp²dt/2)/(1+g·dt/2)` (Schneider eqs. 10.52–10.53, QUOTED) | 1 f32 per pole | No growing mode for ωp·dt from 0.11 to 20 and g·dt of 0 or 0.1. For g = 0 the k = 0 mode is marginal (\|g\| = 1). |
| **Lorentz** | Resonant absorption, and Drude–Lorentz fits of metals. | Second order in time: P and dP/dt, or Pⁿ and Pⁿ⁻¹. | 2 f32 per pole (+2 MiB) | **Not computed (UNKNOWN for this scheme).** Meep says a resonance "at too high a frequency relative to … Δt" goes unstable (QUOTED). gprMax requires f_p < 1/Δt, δ_p < 1/Δt and δ_p < 2πf_p (QUOTED). |

- **E update with poles (Schneider eqs. 10.43–10.47 and 10.62, QUOTED):** the pole adds `Cje/2` to the `Ca`/`Cb` denominators and subtracts `Cb·½(1+Cjj)·J` from the update. The new `Ca`/`Cb` still go in `mat.x`/`mat.y`. The kernel needs J and the two pole coefficients.
- **Exact discrete dispersion (COMPUTED and verified):** the CN material update maps ω → **Ω_b = (2/dt)·tan(ωdt/2)** inside εr(ω), while the Yee leapfrog uses Ω_t = (2/dt)·sin(ωdt/2):

  `[2·sin(k̃dx/2)/dx]² = (Ω_t/c)²·εr(Ω_b)`, with `εr(W) = ε∞ + Σ Δε/(1+jWτ) − Σ ωp²/(W² − jgW) + σ/(jWε0)`.

  The 1D replica matches this relation to **≤ 7e-4** for Debye (≤ 6e-8 below 3 GHz) and **≤ 3.1e-4** for Drude, including evanescent fields below cutoff (`media_r0_fdtd1d.out` §E, §F).
- **Discrete plasma cutoff (COMPUTED):** `ω_c = (2/dt)·atan(ωp·dt/2)`. For f_p = c/(40 dx) it is **7.4873 MHz vs f_p = 7.4948 MHz (−1.0e-3)**.
- **Recursive-convolution alternatives:** piecewise linear recursive convolution (PLRC, Schneider §10.6–10.7, QUOTED) also stores one accumulator per Debye pole. gprMax uses a recursive formulation from doi:10.1109/TAP.2014.2308549 (QUOTED from a code comment; the paper was not opened). **Pick ADE for this repo.** It costs the same memory, and its CN form gives the closed-form targets above (ESTIMATED).
- **CPML in a dispersive background:** the repo's CPML stretches only the spatial derivatives, so an ADE update consumes `dHy + px − (dHx + py)` unchanged. Meep warns that "overlapping dispersive materials with … PML absorbing boundaries may produce instabilities" (QUOTED). My von Neumann check covers the interior only, so **stability in the CPML is UNKNOWN**. In the first dispersive PR, keep dispersive cells out of the CPML and add a 1e5-step late-time growth test (ESTIMATED).
- **Anisotropy (diagonal, TMz):** Ez couples only to εzz, Hx only to μxx and Hy only to μyy (from Maxwell's equations for TMz; ESTIMATED as standard). Diagonal ε anisotropy is therefore invisible in TMz. Showing it needs μxx ≠ μyy, which requires the per-cell `Da`/`Db` above, or a TEz mode. Teaching value is low.
- **Kerr (optional):** Meep supports an instantaneous isotropic χ(3) (QUOTED). In the repo it would make ε depend on Ez² with no extra state, but it needs a per-cell solve or a lagged update. Stability is UNKNOWN. **Rank it last.**

### 3.3 Real material values (GPR emphasis)

Sensors & Software *Ground Penetrating Radar Survey Design* (1992–1999), Table 1, "Properties of Common Geologic Materials" (QUOTED). That document cites Davis & Annan (1989), but the original paper was not opened, so **attribution of the table to Davis & Annan is UNKNOWN.** I did not open Daniels, *Ground Penetrating Radar*. The v and α columns are COMPUTED from the QUOTED K and σ. Range endpoints are paired low K with low σ, so the clay rows are illustrative.

| Material | K (QUOTED) | σ mS/m (QUOTED) | Table v m/ns (QUOTED) | v = c/√K (COMPUTED) | Table α dB/m (QUOTED) | Exact α at 100 MHz (COMPUTED) | Exact α at 500 MHz (COMPUTED) |
|---|---|---|---|---|---|---|---|
| Air | 1 | 0 | 0.30 | 0.2998 | 0 | 0 | 0 |
| Distilled water | 80 | 0.01 | 0.033 | 0.0335 | 2e-3 | 0.00183 | 0.00183 |
| Fresh water | 80 | 0.5 | 0.033 | 0.0335 | 0.1 | 0.0915 | 0.0915 |
| Sea water | 80 | 3000 | 0.01 | 0.0335 (0.0170 lossy) | 1000 | 278 | 474 |
| Dry sand | 3–5 | 0.01 | 0.15 | 0.1499 (K = 4) | 0.01 | 0.00818 | 0.00818 |
| Saturated sand | 20–30 | 0.1–1.0 | 0.06 | 0.0600 (K = 25) | 0.03–0.3 | 0.0327–0.327 | same |
| Limestone | 4–8 | 0.5–2 | 0.12 | 0.1224 (K = 6) | 0.4–1 | 0.334–1.34 | same |
| Clay | 5–40 | 2–1000 | 0.06 | 0.134–0.047 | 1–300 | 1.46–155 | 1.46–239 |
| Granite | 4–6 | 0.01–1 | 0.13 | 0.1341 (K = 5) | 0.01–1 | 0.0073–0.73 | same |
| Ice | 3–4 | 0.01 | 0.16 | 0.1676 (K = 3.2) | 0.01 | 0.00915 | 0.00915 |

- **Low-loss rule (COMPUTED):** `α[dB/m] = 1636·σ[S/m]/√K`. Against the table's α column it agrees to within **a factor of 1.4** for every row with tan δ ≪ 1: computed/table = 0.82 to 1.09 for dry sand, saturated sand, ice and fresh and distilled water, **1.34 (limestone high end) and 0.83 (low end), and 0.73 for both granite ends**. The granite and limestone differences (computed 27 % below the table for granite, 34 % above for limestone's high end; the table is 37 % above computed for granite) come from the table's one-digit values and unpaired range ends (`media_r1_nits.out` §3, COMPUTED). **It fails for sea water and wet clay** (tan δ = 6.7 and 4.5 at 100 MHz), where the exact complex k is required.
- **Sea water:** the 1/e depth at 100 MHz is **3.1 cm for σ = 3 S/m and 2.4 cm for σ = 4.8 S/m** (COMPUTED). The Stogryn fit in the RSS code gives **σ = 3.81 S/m at 10 °C and 4.79 S/m at 20 °C for 35 ppt** (COMPUTED from QUOTED coefficients). Wikipedia lists 4.8 S/m (QUOTED).
- **Copper:** σ = 5.96e7 S/m (QUOTED, Wikipedia). At any app resolution, copper is PEC.
- **Water Debye (single pole):** Kaatze 1989 at 25 °C: ε_s = 78.36, ε∞ = 5.2, τ = 8.27 ps (QUOTED via Šarolić & Matković 2022, MDPI *Sensors* 22(16), 6024, which cites Kaatze, J. Chem. Eng. Data 1989, 34, 371–374). **The Kaatze primary paper was not opened (paywalled).** The relaxation frequency is 19.24 GHz. gprMax uses ε_s = 80.1, ε∞ = 4.9, τ = 9.231 ps (QUOTED). The attenuation rows below are COMPUTED.

| f | Kaatze 25 °C: ε′ / ε″ / α | gprMax water: ε′ / ε″ / α |
|---|---|---|
| 100 MHz | 78.36 / 0.380 / 0.39 dB/m | 80.10 / 0.436 / 0.44 dB/m |
| 500 MHz | 78.31 / 1.90 / 9.8 dB/m | 80.04 / 2.18 / 11.1 dB/m |
| 1 GHz | 78.16 / 3.79 / 39.0 dB/m | 79.85 / 4.35 / 44.3 dB/m |
| 3 GHz | 76.62 / 11.13 / 346 dB/m | 77.89 / 12.70 / 392 dB/m |

- **Water versus temperature:** Meissner & Wentz (2004) fit pure water with two Debye poles, valid from −20 to +40 °C (QUOTED). The coefficients come from the RSS reference code, and the values below are COMPUTED. The 25 °C row reproduces Kaatze's ε_s = 78.36 to **0.054 %** and τ = 8.27 ps to **0.77 %** (`media_r1_nits.out` §4, COMPUTED).

| T | ε_s | f1 (τ1) | ε1 | f2 | ε∞ | ε′ / ε″ at 1 GHz |
|---|---|---|---|---|---|---|
| 0 °C | 87.92 | 8.91 GHz (17.85 ps) | 5.72 | 330 GHz | 3.61 | 86.90 / 9.11 |
| 10 °C | 83.98 | 12.49 GHz (12.75 ps) | 5.88 | 313 GHz | 3.90 | 83.48 / 6.22 |
| 20 °C | 80.22 | 16.75 GHz (9.50 ps) | 5.89 | 247 GHz | 4.19 | 79.96 / 4.43 |
| 25 °C | 78.40 | 19.10 GHz (8.33 ps) | 5.84 | 216 GHz | 4.34 | 78.20 / 3.80 |
| 30 °C | 76.63 | 21.56 GHz (7.38 ps) | 5.75 | 188 GHz | 4.48 | 76.47 / 3.29 |

  **Teaching point (COMPUTED):** below 1 GHz, water's ε′ changes by less than 0.3 % while ε″ grows in proportion to f. A non-dispersive εr = 80 plus an "equivalent σ" is fine at one frequency (0.21 S/m at 1 GHz for Kaatze) but wrong across a GPR pulse band. That gap is the case for Debye. A Buchner-type multi-pole model was not opened (UNKNOWN).
- **Soils:** gprMax models wet soil by mixing a non-dispersive matrix with single-pole Debye water through CRIM, or with the Peplinski model (QUOTED, `input_hash_cmds.rst`). Mixing models are out of scope for r0.
- **Plasma:** `ωpe = sqrt(n·e²/(m·ε0))` (QUOTED, Wikipedia). That gives **f_p = 0.898 MHz at n = 1e10 m⁻³ and 8.98 MHz at 1e12 m⁻³** (COMPUTED). At `dx = 1 m` and 24 cells/λ, the app's f0 is 12.49 MHz, which is close to ionospheric f_p. A Drude "ionosphere reflects below f_p" demo fits the current grid scale.

### 3.4 Grid requirements for GPR (COMPUTED, `media_r0_targets.out` §7)

At 20 cells per in-medium λ for f_max = 1 GHz: dry sand needs **dx = 0.75 cm** (512 cells span 3.84 m, dt = 17.5 ps). Saturated sand needs **0.30 cm** (1.53 m). Water needs **0.17 cm** (0.86 m, dt = 3.9 ps). At f_max = 200 MHz the cells are 5× larger: dry sand 3.75 cm spans 19.2 m. **The 1 m default cell cannot model GPR above about 10 MHz in soil**, so PR-M1 needs a cell-size control or presets that set dx (ESTIMATED).


## 4. Options ranked by teaching value against cost (ESTIMATED)

| Rank | Feature | Teaching value | Cost | New GPU state | Fits 8 storage buffers? |
|---|---|---|---|---|---|
| 1 | **σ input, GPR presets, densest-medium resolution rule, cell-size control** | High: GPR velocity, attenuation and skin depth | Low. The code path exists in all 3 backends. | none | yes (6/8) |
| 2 | **Cavity mode counting demo** (classical, labelled) | Medium: "vacuum has modes" without overclaiming | Low. PEC, probe and FFT exist. | none | yes |
| 3 | **Single-pole Debye ADE** (water, wet soil) | High: dispersion plus loss across a pulse band | Medium: 3 backends plus GPU parity | +1 f32/cell (J), or a vec4 with coefficients | yes (7/8) |
| 4 | **Drude ADE** (plasma cutoff, ionosphere) | High | Low after rank 3, because the machinery is shared | +1 f32/cell | yes (7/8, shares the J buffer) |
| 5 | Per-cell μr (`Da`/`Db`) | Medium: magnetic Fresnel, matched slabs | Medium | +2 f32/cell | yes (H kernels 4 → 5) |
| 6 | Two-pole Debye (Meissner–Wentz versus T) | Low increment | Low after rank 3 | +1 f32/cell | yes, as a vec2 or vec4 state |
| 7 | Lorentz ADE | Medium | Medium to high (stability limits) | +2 f32/cell | yes if packed (8/8 without a material table) |
| 8 | Diagonal anisotropy | Low in TMz | Medium | needs rank 5 | yes |
| 9 | Kerr χ(3) | Low to medium | High risk | none | yes |
| 10 | Casimir force (Rodriguez–McCauley) | High for physics, but a research project | Very high | many runs | n/a |

**Scaling past one pole:** put a material ID in `mat.w`, which is currently unused (`webgpu.js:233`), and keep per-material coefficients in a uniform table. The default 64 KiB uniform holds **4096 vec4 entries, or 1024 in compatibility mode** (COMPUTED from QUOTED limits). Only J needs per-cell storage then.

**Memory (COMPUTED, `media_r0_targets.out` §10):** the current fields use 44 B/cell = **11.0 MiB at 512²**, plus 16 KiB of PML profiles and a 16 KiB ring per probe. Each extra f32 field costs **1.0 MiB**, and each vec4f field 4.0 MiB. The largest binding (vec4f) is 4 MiB against `maxStorageBufferBindingSize` = 128 MiB (QUOTED). A vec4f buffer fits up to **2896²** cells. `maxBufferSize` is 256 MiB (QUOTED).

## 5. Recommended first PR (PR-M1) and its acceptance tests

**Scope:** add a σ input to the material tool (`scene.js:49-58` currently forces `sigma: 0`). Add a preset table from §3.3 with each source in a comment. Add a cell-size control or presets that set dx. Add a resolution warning when N_in < 10 in the densest drawn medium, or when the skin depth is under 2 cells. Add tests T1–T6 to `tests/fdtd.test.js`, mirrored for WASM, and one GPU lossy-slab parity case under A7. **No shader change and no new buffer.**

**Test method:** use a `periodicY` strip (the existing `lineReflect` pattern), a Gaussian-modulated sine (spread = 3/(π f0), t0 = 4 spread), and a reference run without the interface. Take a single-bin DFT at 0.8, 1.0 and 1.2 f0. **Geometry used for every number below (stated, r1):** strip of 6000 cells (nx), interface between nodes 3000 and 3001, source at i = 1000 (2000 cells before the interface). **T1 and T3:** record 3.2·nx/S = 27 400 steps, probes 1000 cells before the interface and 200 after (T1) or 4 and 1 cells after (T3). **T2:** record 3·nx/S = 25 712 steps (and the 3000-cell strip with the source 580 cells before the interface, 12 856 steps). All measured values in this section are from the **repo's real solver** (`src/fdtd.js`, float64, through node), and the 1D replica agrees with it. **Lesson from r0 (R1): a record that ends before the echo arrives gives a reflection that looks better as N grows.** Always size the record from the expected echo time, gate on the echo, and confirm that a longer record gives the same number. A JS run with ny = 4 should take seconds per strip (ESTIMATED; not timed per run).

| Test | Target (closed form) | Measured on the repo solver (COMPUTED) | Tolerance to set | Grid and geometry |
|---|---|---|---|---|
| **T1 Fresnel R and T, abrupt interface** (vacuum → 4, 4 → 9, vacuum → 25) | Discrete Γ̃, T̃ from §3.1 matching (equal to Schneider 7.72 when lossless). Continuous `(n1−n2)/(n1+n2)`, `2n1/(n1+n2)`. | vs discrete: \|Γ\| ≤ **2.1e-4**, \|T\| ≤ **8.2e-5**. vs continuous at 16.6–24.9 cells/λ dense: \|Γ\| 0.32–2.41 %, \|T\| 0.12–0.45 % (`media_r1_interface.out`). | **\|Γ\|, \|T\| within 1e-3 of discrete.** Continuous **within 3 %** at ≥ 16 cells/λ dense (r0's 2.5 % left 0.09 points of margin at 2.41 %). | ≥ 16 cells/λ in the denser medium; geometry above |
| **T2 lossy attenuation** (εr = 4, tan δ = 0.1 and 1, N_in = 20) | `k̃` from the discrete relation with σ/(jΩ_bε0). Continuous `k = ω·sqrt(μ0(ε − jσ/ω))`. | **Geometry as stated above, probes at L₁ = L₂/4 and L₂ cells inside, with α·L₂ ≤ 3** (α = decay per cell at f0 from the discrete relation. At N_in = 20, L₂ = 3/α = 21 cells for tan δ = 1 and 189 for tan δ = 0.1; the range over 15.5–40 cells/λ is 16–42 and 146–381 cells. L₁ = L₂/4). α, β vs discrete ≤ **1.3e-6** in all four combinations of {long, short (source 580 cells away)} × {tan δ 0.1, 1}; ≤ 2.9e-6 with the record cut to 1·n/S. vs continuous (closed form, `media_r1_t2_cont.out`): at f0 α **+0.27 to +2.16 %**, β **+0.04 to +0.61 %** for 15.5–40 cells/λ; across 0.8–1.2 f0 up to +3.03 % in α at 15.5 cells/λ at f0. | **α, β within 1e-3 of discrete when α·L₂ ≤ 3** (about 750× margin over everything tested). Continuous α within 3.5 % and β within 1 % at ≥ 15.5 cells/λ in-medium at f0, over 0.8–1.2 f0. **No gate on probes deeper than 8 e-folds.** | Source ≥ 580 cells from the interface, record ≥ n/S, far probe ≤ 3 e-folds deep |
| **T3 conductor reflection** (vacuum → σ, σ/ωε0 = 10 and 1e4) | Discrete Γ̃ from §3.1. Continuous `Γ = (η2−η0)/(η2+η0)`, `η2 = sqrt(jωμ0/(σ+jωε0))`. | \|Γ\| vs discrete ≤ **4e-5** (3e-5 typical); vs continuous 1.0–1.9 % (σ/ωε0 = 10) and 1.1–1.4 % (1e4). Phase vs discrete: **≤ 0.002°**. **Phase vs continuous depends on the reference plane**, see below. | \|Γ\| within 1e-3 of discrete and 3 % of continuous. Phase within **0.05° of discrete**, and within **2° of continuous on the stated plane**. | 40 cells/λ in vacuum; probes at m0+4 (σ/ωε0 = 10) and m0+1 (1e4) |
| **T4 PEC** | \|Γ\| = 1. Phase from Schneider §7.7 (prior brief V3). | existing A3: \|R\| = 0.999999 (QUOTED README) | Tighten A3 from 2 % to **1e-3** | existing |
| **T5 skin depth** (good conductor) | 1/e depth `δ = sqrt(2/(ωμ0σ))` for σ ≫ ωε. Exact: 1/(−Im k). | Sea water at 100 MHz: exact 1/e depth 3.13 cm vs good-conductor formula 2.91 cm (σ = 3 S/m). Use the exact form. **Not simulated in r1: UNKNOWN as a simulated test.** | Same rule as T2: far probe within 3 e-folds (3 skin depths). Decay within 1e-3 of discrete (inherited from T2, not yet run) and within 3.5 % of exact at ≥ 15.5 cells/λ in-medium | dx ≤ δ/5 (ESTIMATED) |
| **T6 CPML in a dense host** (regression guard) | Echo-gated reflection below a floor, normal incidence, 10-cell CPML (protocol in §3.1) | Unmodified repo: worst **−64.9 dB** (εr = 80, N_in = 10). With σ/√εr: worst **−88.4 dB**. Vacuum: worst −88.8 dB. | **Unmodified repo: ≤ −60 dB** for εr ≤ 80, N_in ≥ 10 (4.9 dB margin). **With scaling: ≤ −85 dB** (3.4 dB margin). Never gate a record shorter than the echo. | strip of 1500 cells, source 700, probe 1100 |

**T2 and T5 depth rule and mechanism (R2, COMPUTED, `media_r1_t2_geometry.out`).** The far probe sees the signal at f0 attenuated by e^(−αL₂). A slow low-frequency tail (out-of-band pulse content) is attenuated far less in a conductor, so it overtakes the f0 signal at depth. Measured α error at tan δ = 1, short geometry, 3-cycle pulse: **4.6e-7 at αL₂ = 3, 1.6e-5 at 8, 8.7e-4 at 12, 1.7e-2 at 16, 0.14 at 20, 0.36 at 25, 0.56 at 30.** Science Lab's 16 to 28 % at 580 cells is of the size seen here at about 20 to 25 e-folds; I did not reproduce their exact probe depths (UNKNOWN). A 5-cycle pulse pushes the onset deeper (1e-7 at 12, 8.8e-5 at 20, 2.7e-2 at 25) but does not remove it, so the depth rule stays the gate. The tail is out-of-band pulse content, not a net DC term: the running-sum source returns to 3e-8 of its peak. The real solver gives the same numbers as the replica (αL₂ = 12, tan δ = 1: 2.1e-4 long, 8.7e-4 short).

**T3 reference plane (R3, COMPUTED, `media_r1_interface.out`).** The discrete Γ̃ is referenced to E node 0 (x = 0, the last vacuum node) by the matching in §3.1. A phase comparison needs both Γ̃ and the continuous Γ on one plane x_i, using Γ̃(x_i) = Γ̃·exp(2j·k̃₁·x_i) with the discrete vacuum wavenumber k̃₁. Residual (measured − continuous), at 0.8 / 1.0 / 1.2 f0:

| σ/ωε0 | Plane x_i = E node 0 (r0's implicit choice) | x_i = dx/2 (H node, material edge) | x_i = dx (first lossy E node) |
|---|---|---|---|
| 10 | −7.8° / −9.8° / −11.8° | **−0.56° / −0.78° / −1.02°** | +6.6° / +8.2° / +9.8° |
| 1e4 | −13.7° / −17.2° / −20.7° | −6.5° / −8.2° / −9.9° | **+0.72° / +0.81° / +0.89°** |

r0's "10° to 17° off" came from the first column. **Interpretation (ESTIMATED):** a weakly lossy half-space acts as if its interface is at the H node, and a near-PEC conductor acts as if it starts at its first lossy node. State the plane in the test. Measured phase equals the discrete Γ̃ to 0.002° on every plane.

**Tests for later PRs:** PR-M2 (Debye) and PR-M3 (Drude). Grids and margins are COMPUTED, tolerances ESTIMATED.
- **T7 Debye pulse attenuation and dispersion** (Kaatze 25 °C, dx = 1.5 mm, dt = 3.50 ps, τ/dt = 2.36). Measured α, β vs discrete agree to ≤ 6e-8 at 1–3 GHz. Discrete vs continuous α is **+0.98 % at 1 GHz (22.6 cells/λ)**, +4.1 % at 2 GHz and +9.8 % at 3 GHz. **Tolerance:** within 1e-3 of discrete, and α within 1 % of continuous at ≥ 22 cells/λ.
- **T8 Drude cutoff.** Assert the discrete cutoff `(2/dt)·atan(ωp·dt/2)` to 1e-3. Check evanescent α at 0.7 and 0.9 f_p against discrete: measured 2.2e-4 and 3.1e-4, so set the tolerance to 1e-3. Continuous α is within 0.5 % at f_p = 40 cells/λ (measured −0.17 % and −0.49 %). Check β at 1.1 and 1.3 f_p against discrete (measured 2.6e-4 and 2.2e-5).
- **T9 late-time stability.** Run 1e5 steps with dispersive cells and confirm energy does not grow. Run it once with dispersive cells inside the CPML (expected outcome UNKNOWN).

**Float32 GPU:** every tolerance above comes from the float64 CPU solver or the float64 replica. The Debye and Drude margins (T7, T8) still come from the replica only, because the repo has neither model. The GPU tolerance against CPU stays at the existing A7 rel L2 < 1e-3, which is UNKNOWN on SwiftShader (QUOTED README).

## Claim and source table

| Claim | Source (opened) | Label |
|---|---|---|
| Repo update equations, constants, buffers, tests, UI defaults | https://github.com/tbirdpower3000/Waves-and-Particles at `6edd1c00…` (files and lines in §1) | QUOTED |
| CODATA 2022 c, μ0, ε0, Z0 | https://physics.nist.gov/cgi-bin/cuu/Value?c, https://physics.nist.gov/cgi-bin/cuu/Value?mu0, https://physics.nist.gov/cgi-bin/cuu/Value?ep0, https://physics.nist.gov/cgi-bin/cuu/Value?z0, https://physics.nist.gov/cuu/Constants/Table/allascii.txt | QUOTED |
| CODATA 2018 values; ħ, e and m_e | https://physics.nist.gov/cuu/Constants/ArchiveASCII/allascii_2018.txt; 2022 table above | QUOTED |
| c is an SI defining constant (μ0 is not listed) | https://www.bipm.org/en/measurement-units/si-defining-constants | QUOTED |
| WebGPU defaults: 8 storage buffers per stage, 128 MiB binding, 256 MiB buffer, 64 KiB uniform (16 KiB compat) | https://www.w3.org/TR/webgpu/ (CRD, Nov 16, 2026) | QUOTED |
| Lossy update; Debye and Drude ADE eqs. 10.35–10.62; PLRC §10.6–10.7 | https://eecs.wsu.edu/~schneidj/ufdtd/ufdtd.pdf | QUOTED |
| Meep: Courant S < n_min/√d; Lorentz instability at high ω_n; dispersive media in PML unstable; Kerr χ(3) | https://meep.readthedocs.io/en/latest/Materials/ | QUOTED |
| PML breaks down in some inhomogeneous media; adiabatic absorber | https://meep.readthedocs.io/en/latest/Perfectly_Matched_Layer/ | QUOTED |
| Casimir forces from classical FDTD | https://arxiv.org/abs/0904.0267, https://arxiv.org/abs/0906.5170, https://meep.readthedocs.io/en/latest/Scheme_Tutorials/Casimir_Forces/ | QUOTED |
| Casimir pressure π²ħc/(240a⁴) | https://en.wikipedia.org/wiki/Casimir_effect | QUOTED formula; values COMPUTED |
| gprMax water Debye 80.1/4.9/9.231 ps; Lorentz and Drude limits; CRIM and Peplinski | https://raw.githubusercontent.com/gprMax/gprMax/master/docs/source/input_hash_cmds.rst, https://raw.githubusercontent.com/gprMax/gprMax/master/gprMax/materials.py | QUOTED |
| gprMax σ_max scales by 1/sqrt(εr·μr) | https://raw.githubusercontent.com/gprMax/gprMax/master/gprMax/pml.py | QUOTED |
| GPR Table 1 (K, σ, v, α) | https://johnrleeman.com/documents/GPR_survey_design.pdf (Sensors & Software) | QUOTED; Davis & Annan attribution UNKNOWN |
| Kaatze 25 °C water Debye 78.36/5.2/8.27 ps | https://www.mdpi.com/1424-8220/22/16/6024 (MDPI *Sensors* 22(16), 6024). Primary: Kaatze, J. Chem. Eng. Data 1989, 34, 371–374, paywalled and not opened. | QUOTED (secondary only) |
| Meissner–Wentz double Debye, validity −20 to +40 °C; coefficients; Stogryn σ | https://images.remss.com/papers/meissner_tgars_2004.pdf, https://raw.githubusercontent.com/thomasmeiss/RSS-L-band-Ocean-Surface-Emission-Model/main/meissner_wentz_dielectric.f90 | QUOTED; values COMPUTED |
| Copper 5.96e7 S/m; sea water 4.8 S/m | https://en.wikipedia.org/wiki/Electrical_resistivity_and_conductivity | QUOTED |
| Plasma frequency formula | https://en.wikipedia.org/wiki/Plasma_oscillation | QUOTED; f_p COMPUTED |
| Courant, Green's function, discrete Γ̃, CPML σ_opt | `fdtd-validation-brief-r1.md` (sha `3f09a066…`) and its URLs | by reference |
| Phase errors, Γ̃ and T̃ matching, discrete k̃, cutoff, stability, memory | `media_r0_targets.py`, `media_r0_fdtd1d.py`, `media_r0_stability.py` (+ `.out`) | COMPUTED |
| CPML reflection with echo-inclusive gated window, repo and scaled, thickness, band, pulse width | `media_r1_cpml.py` and `.out` (repo solver via `media_r1_repo_run.mjs`; replica) | COMPUTED |
| T2 depth rule, tail mechanism; discrete vs continuous α, β | `media_r1_t2_geometry.py`, `media_r1_t2_cont.py` and `.out` files | COMPUTED |
| T1 and T3 on the repo solver, phase planes | `media_r1_interface.py` and `.out` | COMPUTED |
| Epsilon vs unit roundoff, fixed-ω vs fixed-k, GPR ratios, M–W τ | `media_r1_nits.py` and `.out` | COMPUTED |
| Science Lab's echo-gated CPML values; their review of r0 | `sciencelab-review-of-media-vacuum-brief-r0-b4967eda.md` (sha `357f6309…`) | QUOTED (their COMPUTED values; reconciled in §3.1) |
| σ=0.001 parity test; scene.js:51 and :57 set σ: 0 | repo files at `6edd1c00` (`tests/fdtd-wasm.test.js:110`, `src/ui/scene.js:51,57`) | QUOTED |
| gprMax profile m = 4 (`quartic`), σ_max host scaling | gprMax `pml.py` (cached copy `/workspace/wap-media-src/gprmax_pml.py`, lines 77, 128, 130-146) | QUOTED |

## UNKNOWNs and limits

- 2D oblique-incidence CPML reflection in a dense or dispersive host. **All CPML numbers are 1D at normal incidence.** Mixed hosts along a CPML edge are untested.
- Stability of Lorentz ADE, and of any ADE inside the CPML, for this scheme.
- T5 as a simulated test (r1 gives the rule and the exact numbers, but no simulation).
- Science Lab's exact probe depths for the 16 to 28 % T2 error. Reproduced in kind (error grows past 12 e-folds), not in their geometry.
- Davis & Annan (1989) and Daniels were not opened. **Kaatze (1989) is paywalled and was read only through the MDPI secondary source.** Buchner et al. were not opened.
- GPU f32 behaviour for T1–T9, and the WASM and GPU backends (not run; code read only). T7 and T8 margins come from the replica only.
- Kerr stability and parameters were not researched beyond Meep's feature statement.
- The 0.1 dB difference from Science Lab at one scaled entry is attributed to rounding (ESTIMATED).
