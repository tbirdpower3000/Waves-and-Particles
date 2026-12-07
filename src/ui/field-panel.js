import { drawField } from './draw.js';
import { panelDetail } from './load-contract.js';
import { gpuBufferGate } from './params.js';
import {
  CELL_SIZES,
  CELLS_PER_WAVE_MAX,
  CELLS_PER_WAVE_MIN,
  GPR_MATERIALS,
  cellSizeById,
  PROBE_COLORS,
  addProbe,
  cellFromOffset,
  createScene,
  formatCellSize,
  materialFromRect,
  mediaAdvisory,
  rebuildGrid,
  rectFromCells,
} from './scene.js';
import { COMING_SOON_TEXT, setReadyState } from './status.js';

function must(id) {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el;
}

function fillChoices(select, choices) {
  select.replaceChildren();
  for (const choice of choices) {
    const option = document.createElement('option');
    option.value = choice.value;
    option.textContent = choice.label;
    select.append(option);
  }
}

export function softwareRendererName(text, { fallback = false } = {}) {
  const lower = String(text || '').toLowerCase();
  if (lower.includes('swiftshader')) return 'SwiftShader';
  if (lower.includes('llvmpipe')) return 'llvmpipe';
  if (lower.includes('softpipe')) return 'softpipe';
  if (fallback) return 'software';
  return '';
}

export function softwareBackendLabel(text, options) {
  const name = softwareRendererName(text, options);
  return name ? `software renderer (${name})` : '';
}

export function formatDt(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  return `${(seconds * 1e9).toFixed(3)} ns`;
}

export function mountField(doc, bus, params = {}) {
  const panel = must('panel-field');
  const canvas = must('field-canvas');
  const stateEl = must('field-state');
  const readout = must('field-readout');
  const epsInput = must('eps-r');
  const sigmaInput = must('sigma');
  const materialPreset = must('material-preset');
  const cellSize = must('cell-size');
  const mediaWarning = must('media-warning');
  const scene = createScene(params);
  epsInput.value = String(scene.epsR);
  sigmaInput.value = String(scene.sigma);
  fillChoices(materialPreset, [{ value: 'custom', label: 'Custom values' }, ...GPR_MATERIALS.map((item) => ({
    value: item.id,
    label: item.label,
  }))]);
  fillChoices(cellSize, CELL_SIZES.map((item) => ({ value: item.id, label: item.label })));
  materialPreset.value = 'custom';
  cellSize.value = '1';

  let contract = null;
  let grid = null;
  let stepper = null;
  let lastField = null;
  let running = false;
  let recording = false;
  let steps = 0;
  let rate = 0;
  let drag = null;
  let hover = null;
  let frame = 0;
  let generation = 0;
  let gpuOn = false;
  let message = 'draw a metal wall or place a transmitter';
  let tool = 'metal';
  let solverReady = false;
  let fps = 0;
  let softwareGpu = false;
  let softwareName = '';
  let gpuEpoch = 0;
  let gate = Promise.resolve();

  const toolButtons = [...doc.querySelectorAll('[data-tool]')];
  const modeButtons = [...doc.querySelectorAll('[data-mode]')];

  function selectTool(next) {
    tool = next;
    for (const button of toolButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === next));
    }
  }

  function enqueue(job) {
    const run = gate.then(job, job);
    gate = run.then(() => {}, () => {});
    return run;
  }

  function selectMode(next) {
    scene.mode = next === 'scalar' ? 'scalar' : 'tmz';
    for (const button of modeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === scene.mode));
    }
    panel.dataset.mode = scene.mode;
    return rebuild('time');
  }

  function updateTransport() {
    const play = must('play');
    const pause = must('pause');
    play.disabled = !solverReady || running;
    pause.disabled = !running;
    play.setAttribute('aria-pressed', String(running));
    must('use-gpu').disabled = !solverReady || !contract?.gpu?.ready;
    must('use-gpu').setAttribute('aria-pressed', String(gpuOn));
    showBackend();
  }

  function activeBackend() {
    if (!solverReady || !gpuOn) return 'cpu';
    if (softwareGpu) return `software renderer (${softwareName})`;
    return stepper?.backend || 'gpu';
  }

  function showBackend() {
    const el = doc.getElementById('backend-label');
    if (!el) return;
    const name = activeBackend();
    el.textContent = name;
    el.dataset.backend = name;
    el.title = 'cpu or webgpu/webgl2. Graphics results match the CPU within a small tolerance. A software renderer such as SwiftShader, llvmpipe, or softpipe is unverified.';
  }

  function updateReadout() {
    const threads = globalThis.navigator?.hardwareConcurrency ?? '?';
    const modeName = scene.mode === 'scalar' ? 'Simple wave mode' : 'Electromagnetic mode';
    const parts = [
      ['Last action', message, 'The most recent event, such as running, paused, grid rebuilt or an input error.'],
      ['Grid size', `${scene.nx}x${scene.ny} cells, ${formatCellSize(scene.dx)} each`, 'Number of cells across and down, and the width of one cell. Changing the cell size keeps the stability ratio the same.'],
      ['Current mode', modeName, 'Which wave model is active. See Electromagnetic mode and Simple wave mode.'],
      ['Time per step', `dt ${formatDt(grid?.dt)}`, 'Simulated time per step, set just under the 2D stability limit. It scales with the cell size.'],
      ['Steps so far', String(steps), 'How many time steps have been simulated since the last reset.'],
      ['Simulation speed', `${rate.toFixed(0)} solver step/s`, 'Time steps per second of time spent inside the solver step, excluding drawing.'],
      ['Screen refresh rate', `${fps.toFixed(0)} frames/s`, 'Picture updates per second on your screen.'],
      ['Compute engine', activeBackend(), 'cpu or webgpu/webgl2. Graphics results match the CPU within a small tolerance. A software renderer such as SwiftShader, llvmpipe, or softpipe is unverified.'],
      ['Processor threads', String(threads), "Logical CPU cores your browser reports. It's for information only."],
      ['Cell under cursor', hover ? `${hover.i},${hover.j}` : '—', 'Column and row of the grid cell your pointer is over.'],
    ];
    readout.replaceChildren();
    parts.forEach(([name, value, tip], index) => {
      if (index) readout.append(' · ');
      const span = document.createElement('span');
      span.textContent = `${name}: ${value}`;
      span.title = tip;
      readout.append(span);
    });
    const advice = mediaAdvisory(scene);
    mediaWarning.textContent = advice;
  }

  function draw() {
    frame += 1;
    canvas.dataset.frame = String(frame);
    canvas.dataset.materials = String(scene.materials.length);
    canvas.dataset.probes = String(scene.probes.length);
    canvas.dataset.source = scene.source ? '1' : '0';
    canvas.dataset.steps = String(steps);
    panel.dataset.mode = scene.mode;
    const warning = drawField(canvas, {
      field: lastField,
      nx: scene.nx,
      ny: scene.ny,
      pml: scene.pml,
      scene,
      drag: drag ? { tool: drag.tool, rect: rectFromCells(drag.a, drag.b) } : null,
      solverReady,
      holdLabel: solverReady ? '' : 'Simulator unavailable',
      probeColors: PROBE_COLORS,
    });
    if (warning) message = warning;
    updateReadout();
  }

  function stopLoop() {
    running = false;
    recording = false;
    generation += 1;
  }

  function cpuStepper(fdtd, nextGrid) {
    return {
      backend: 'cpu',
      step(n = 1) { fdtd.step(nextGrid, n); },
      async readField() { return fdtd.snapshot(nextGrid); },
      async readProbes() { return nextGrid.probes; },
      destroy() {},
    };
  }

  async function readProbes(from = stepper) {
    try {
      const remote = await from?.readProbes?.();
      if (remote) return remote;
    } catch {
      /* fall through to the grid */
    }
    return grid?.probes ?? [];
  }

  function emitSamples(probes) {
    const list = Array.isArray(probes) ? probes : Array.from(probes ?? []);
    bus.emit('samples', {
      dt: grid?.dt,
      probes: list.map((probe, index) => ({
        index,
        i: probe?.i ?? scene.probes[index]?.i,
        j: probe?.j ?? scene.probes[index]?.j,
        samples: probe?.samples ?? [],
      })),
    });
  }

  function rebuild(reason) {
    return enqueue(() => rebuildNow(reason));
  }

  async function rebuildNow(reason) {
    const keepGpu = gpuOn;
    stopLoop();
    if (stepper) {
      try { stepper.destroy(); } catch { /* ignore a dead stepper */ }
    }
    stepper = null;
    grid = null;
    lastField = null;
    steps = 0;
    rate = 0;
    fps = 0;
    if (!solverReady) {
      gpuOn = false;
      bus.emit('scene', { reset: true });
      draw();
      updateTransport();
      return;
    }
    try {
      gpuBufferGate(scene.nx, scene.ny);
      const kind = reason === 'record' ? 'gaussian' : (scene.source?.kind || 'sine');
      grid = rebuildGrid(scene, contract.fdtd.ns, scene.source ? kind : null);
      stepper = cpuStepper(contract.fdtd.ns, grid);
      lastField = contract.fdtd.ns.snapshot(grid);
      message = reason === 'record' ? 'recording pulse response' : 'grid rebuilt';
    } catch (err) {
      gpuOn = false;
      message = err instanceof Error ? err.message : String(err);
      setReadyState(stateEl, 'error', message);
      bus.emit('scene', { reset: true });
      draw();
      updateTransport();
      return;
    }
    bus.emit('scene', { reset: true });
    draw();
    if (keepGpu && contract?.gpu?.ready) {
      await enableGpu(true);
    } else {
      gpuOn = false;
      softwareGpu = false;
      softwareName = '';
      setReadyState(stateEl, 'ready', 'cpu');
      updateTransport();
    }
  }

  async function enableGpu(on) {
    const epoch = ++gpuEpoch;
    stopLoop();
    if (!on) {
      if (solverReady && grid) stepper = cpuStepper(contract.fdtd.ns, grid);
      gpuOn = false;
      softwareGpu = false;
      softwareName = '';
      message = 'backend cpu';
      if (solverReady) setReadyState(stateEl, 'ready', 'cpu');
      updateTransport();
      updateReadout();
      return;
    }
    try {
      const cells = gpuBufferGate(scene.nx, scene.ny);
      if (!contract?.gpu?.ready || !grid || cells < 1) return;
      const handle = await contract.gpu.ns.createGpuStepper(grid, { backend: 'auto' });
      if (epoch !== gpuEpoch) {
        try { handle.destroy?.(); } catch { /* a newer toggle won */ }
        return;
      }
      if (stepper) {
        try { stepper.destroy(); } catch { /* ignore */ }
      }
      stepper = {
        backend: handle.backend || 'gpu',
        step(n = 1) { return handle.step(n); },
        readField() { return handle.readField(); },
        readProbes() { return handle.readProbes?.() ?? grid.probes; },
        destroy() { try { handle.destroy?.(); } catch { /* ignore */ } },
      };
      gpuOn = true;
      softwareName = '';
      const detected = await softwareRenderer();
      softwareGpu = Boolean(detected);
      softwareName = detected;
      const label = activeBackend();
      message = `backend ${label}`;
      setReadyState(stateEl, 'ready', label);
    } catch (err) {
      if (epoch !== gpuEpoch) return;
      gpuOn = false;
      softwareGpu = false;
      softwareName = '';
      if (grid && contract?.fdtd?.ns) stepper = cpuStepper(contract.fdtd.ns, grid);
      message = err instanceof Error ? err.message : String(err);
      setReadyState(stateEl, 'ready', 'cpu');
    }
    updateTransport();
    updateReadout();
  }

  async function softwareRenderer() {
    try {
      const gpuApi = globalThis.navigator?.gpu;
      if (gpuApi?.requestAdapter) {
        const adapter = await gpuApi.requestAdapter();
        const info = adapter?.info;
        const text = `${info?.vendor || ''} ${info?.architecture || ''} ${info?.description || ''} ${info?.device || ''}`;
        const name = softwareRendererName(text, { fallback: Boolean(info?.isFallbackAdapter) });
        if (name) return name;
      }
    } catch { /* the CPU label stays if the adapter cannot be named */ }
    try {
      const canvas = doc.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      const ext = gl?.getExtension?.('WEBGL_debug_renderer_info');
      const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
      return softwareRendererName(renderer);
    } catch {
      return '';
    }
  }

  async function play() {
    if (!solverReady) {
      message = COMING_SOON_TEXT;
      updateReadout();
      return;
    }
    if (running) return;
    await gate;
    if (running) return;
    if (!stepper) await rebuild('time');
    if (!stepper || running) return;
    running = true;
    const token = generation;
    updateTransport();
    let windowStart = performance.now();
    let windowSteps = 0;
    let solverMs = 0;
    let frames = 0;
    let fpsStart = windowStart;
    while (running && token === generation) {
      const active = stepper;
      try {
        const started = performance.now();
        await active.step(1);
        solverMs += performance.now() - started;
        if (token !== generation) return;
        steps += 1;
        windowSteps += 1;
        lastField = await active.readField();
        if (token !== generation) return;
        emitSamples(await readProbes());
      } catch (err) {
        running = false;
        message = err instanceof Error ? err.message : String(err);
        updateTransport();
        draw();
        return;
      }
      const now = performance.now();
      frames += 1;
      if (now - windowStart >= 500) {
        rate = solverMs > 0 ? (windowSteps / solverMs) * 1000 : 0;
        windowSteps = 0;
        solverMs = 0;
        windowStart = now;
      }
      if (now - fpsStart >= 500) {
        fps = (frames / (now - fpsStart)) * 1000;
        frames = 0;
        fpsStart = now;
      }
      message = 'running';
      draw();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    if (token === generation) running = false;
    updateTransport();
  }

  function pause() {
    running = false;
    recording = false;
    generation += 1;
    message = 'paused';
    updateTransport();
    updateReadout();
  }

  async function recordImpulse() {
    if (!solverReady) {
      message = COMING_SOON_TEXT;
      bus.emit('record-status', { ok: false, message });
      updateReadout();
      return;
    }
    if (!scene.source) {
      message = 'place a transmitter first';
      bus.emit('record-status', { ok: false, message });
      updateReadout();
      return;
    }
    if (scene.probes.length === 0) {
      message = 'place a receiver probe first';
      bus.emit('record-status', { ok: false, message });
      updateReadout();
      return;
    }
    await rebuild('record');
    const active = stepper;
    if (!active) return;
    recording = true;
    const token = generation;
    const budget = Math.min(4000, scene.nx * 2);
    const batch = 8;
    try {
      for (let done = 0; done < budget && recording && token === generation; done += batch) {
        const n = Math.min(batch, budget - done);
        await active.step(n);
        if (token !== generation) return;
        steps += n;
        lastField = await active.readField();
        emitSamples(await readProbes(active));
        message = `recording ${steps}/${budget}`;
        draw();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
      recording = false;
      bus.emit('record-status', { ok: false, message });
      updateReadout();
      return;
    }
    if (token !== generation) return;
    const probes = await readProbes(active);
    const list = (Array.isArray(probes) ? probes : Array.from(probes ?? [])).map((probe, index) => ({
      index,
      i: probe?.i ?? scene.probes[index]?.i,
      j: probe?.j ?? scene.probes[index]?.j,
      samples: Float64Array.from(probe?.samples ?? []),
    }));
    canvas.__recordedProbes = list.map((probe) => ({
      i: probe.i,
      j: probe.j,
      samples: Array.from(probe.samples),
    }));
    recording = false;
    message = `recorded ${steps} steps`;
    bus.emit('impulse', { dt: grid?.dt, probes: list });
    updateReadout();
  }

  function eventCell(event) {
    const rect = canvas.getBoundingClientRect();
    return cellFromOffset(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height, scene.nx, scene.ny);
  }

  function markCustom() {
    const preset = doc.getElementById('preset');
    if (preset && preset.value !== 'custom') preset.value = 'custom';
  }

  function placeDefaultSource() {
    if (!scene.source) {
      scene.source = {
        i: Math.max(scene.pml + 4, Math.floor(scene.nx * 0.28)),
        j: Math.floor(scene.ny / 2),
        kind: 'sine',
      };
    }
    if (scene.probes.length === 0) {
      const i = Math.min(scene.nx - scene.pml - 4, scene.source.i + 48);
      addProbe(scene, i, scene.source.j);
    }
  }

  async function applyPreset(name) {
    const y0 = Math.min(scene.ny - 2, scene.pml + 2);
    const y1 = Math.max(y0, scene.ny - scene.pml - 3);
    scene.materials = [];
    if (name === 'pec') {
      const x = Math.min(scene.nx - scene.pml - 4, Math.floor(scene.nx * 0.7));
      scene.materials.push(materialFromRect({ x0: x, y0, x1: x + 1, y1 }, 'metal', 1));
      message = 'PEC wall';
    } else if (name === 'slab') {
      const x0 = Math.floor(scene.nx * 0.55);
      const x1 = Math.min(scene.nx - scene.pml - 3, Math.floor(scene.nx * 0.72));
      scene.materials.push(materialFromRect({ x0, y0, x1, y1 }, 'dielectric', 4, 0, 'glass-like slab'));
      scene.epsR = 4;
      scene.sigma = 0;
      scene.materialLabel = '';
      epsInput.value = '4';
      sigmaInput.value = '0';
      materialPreset.value = 'custom';
      message = 'eps_r=4 slab';
    } else {
      message = 'free space';
    }
    placeDefaultSource();
    const preset = doc.getElementById('preset');
    if (preset) preset.value = name === 'pec' || name === 'slab' ? name : 'free';
    await rebuild('time');
  }

  async function commitGeometry(nextMessage) {
    message = nextMessage;
    markCustom();
    await rebuild('geometry');
  }

  canvas.addEventListener('pointerdown', async (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const cell = eventCell(event);
    if (!cell) return;
    if (tool === 'tx') {
      scene.source = { i: cell.i, j: cell.j, kind: 'sine' };
      await commitGeometry(`transmitter at ${cell.i},${cell.j}`);
      return;
    }
    if (tool === 'rx') {
      const result = addProbe(scene, cell.i, cell.j);
      if (!result.ok) {
        message = result.reason;
        draw();
        return;
      }
      await commitGeometry(`probe ${scene.probes.length} at ${cell.i},${cell.j}`);
      return;
    }
    drag = { tool, a: cell, b: cell };
    draw();
  });

  canvas.addEventListener('pointermove', (event) => {
    hover = eventCell(event);
    if (drag) {
      const cell = eventCell(event);
      if (cell) drag.b = cell;
    }
    draw();
  });

  canvas.addEventListener('pointerup', async () => {
    if (!drag) return;
    const rect = rectFromCells(drag.a, drag.b);
    const toolName = drag.tool;
    drag = null;
    if (toolName !== 'metal') {
      const epsText = String(epsInput.value).trim();
      if (epsText === '' || !Number.isFinite(Number(epsText))) {
        epsInput.value = String(scene.epsR);
        message = 'enter a slow-down factor before drawing';
        draw();
        return;
      }
    }
    const drawnMat = materialFromRect(
      rect,
      toolName,
      epsInput.value,
      toolName === 'metal' ? 0 : sigmaInput.value,
      toolName === 'metal' ? 'metal' : scene.materialLabel,
    );
    scene.epsR = drawnMat.epsR;
    scene.sigma = drawnMat.sigma;
    epsInput.value = String(drawnMat.epsR);
    sigmaInput.value = String(drawnMat.sigma);
    scene.materials.push(drawnMat);
    const drawn = toolName === 'metal'
      ? 'metal wall'
      : `material block slow-down ${drawnMat.epsR}, loss ${drawnMat.sigma} S/m`;
    await commitGeometry(drawn);
  });

  canvas.addEventListener('pointercancel', () => {
    drag = null;
    draw();
  });

  for (const button of toolButtons) {
    button.addEventListener('click', () => selectTool(button.dataset.tool));
  }
  for (const button of modeButtons) {
    button.addEventListener('click', () => { selectMode(button.dataset.mode); });
  }
  epsInput.addEventListener('change', () => {
    const value = Number(epsInput.value);
    if (!Number.isFinite(value) || value < 1 || value > 80) {
      epsInput.value = String(scene.epsR);
      message = 'slow-down factor stays between 1 and 80';
      updateReadout();
      return;
    }
    scene.epsR = value;
    scene.materialLabel = '';
    materialPreset.value = 'custom';
  });
  sigmaInput.addEventListener('change', () => {
    const value = Number(sigmaInput.value);
    if (!Number.isFinite(value) || value < 0 || value > 1e8) {
      sigmaInput.value = String(scene.sigma);
      message = 'electrical loss stays between 0 and 1e8 S/m';
      updateReadout();
      return;
    }
    scene.sigma = value;
    scene.materialLabel = '';
    materialPreset.value = 'custom';
  });
  materialPreset.addEventListener('change', () => {
    const picked = GPR_MATERIALS.find((item) => item.id === materialPreset.value);
    if (!picked) {
      scene.materialLabel = '';
      return;
    }
    scene.epsR = picked.epsR;
    scene.sigma = picked.sigma;
    scene.materialLabel = picked.label;
    epsInput.value = String(picked.epsR);
    sigmaInput.value = String(picked.sigma);
    message = `${picked.label}: slow-down ${picked.epsR}, loss ${picked.sigma} S/m. Draw a material block to place it.`;
    updateReadout();
  });
  cellSize.addEventListener('change', () => {
    const picked = cellSizeById(cellSize.value);
    if (!picked) {
      cellSize.value = cellSizeById(String(scene.dx))?.id || '1';
      message = 'choose a listed cell size';
      updateReadout();
      return;
    }
    scene.dx = picked.dx;
    scene.dy = picked.dx;
    message = `Cell size ${formatCellSize(picked.dx)}. The stability ratio is unchanged.`;
    rebuild('time');
  });
  must('play').addEventListener('click', () => { play(); });
  must('pause').addEventListener('click', pause);
  must('reset').addEventListener('click', () => {
    message = 'reset';
    rebuild('time');
  });
  must('clear-geometry').addEventListener('click', () => {
    scene.materials = [];
    scene.source = null;
    scene.probes = [];
    message = 'geometry cleared';
    rebuild('geometry');
  });
  must('use-gpu').addEventListener('click', () => { enqueue(() => enableGpu(!gpuOn)); });
  must('preset').addEventListener('change', () => {
    const name = must('preset').value;
    if (name === 'custom') return;
    applyPreset(name);
  });
  must('freq').addEventListener('change', () => {
    const n = Number(must('freq').value);
    if (!Number.isInteger(n) || n < CELLS_PER_WAVE_MIN || n > CELLS_PER_WAVE_MAX) {
      must('freq').value = String(scene.cellsPerLambda);
      message = `cells per wavelength must be ${CELLS_PER_WAVE_MIN}–${CELLS_PER_WAVE_MAX}`;
      updateReadout();
      return;
    }
    scene.cellsPerLambda = n;
    const mhz = 299792458 / n / 1e6;
    message = `${n} cells per wavelength (≈${mhz.toFixed(1)} MHz)`;
    rebuild('time');
  });

  doc.addEventListener('keydown', (event) => {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (running) pause();
      else play();
    }
  });

  bus.on('record-request', () => { recordImpulse(); });

  const observer = new ResizeObserver(() => draw());
  observer.observe(canvas.parentElement);
  selectTool('metal');
  panel.dataset.mode = scene.mode;
  setReadyState(stateEl, 'checking', 'looking for src/fdtd.js');
  updateTransport();
  draw();
  requestAnimationFrame(() => draw());

  return {
    draw,
    recordImpulse,
    async setContract(next) {
      contract = next;
      solverReady = Boolean(next?.fdtd?.ready && next.fdtd.ns);
      if (!solverReady) {
        const detail = panelDetail(next, ['fdtd']) || 'src/fdtd.js is not in main yet';
        setReadyState(stateEl, 'not-ready', detail, COMING_SOON_TEXT);
        message = COMING_SOON_TEXT;
      } else {
        setReadyState(stateEl, 'ready', 'cpu');
        if (!scene.source && scene.materials.length === 0) await applyPreset('free');
        else {
          message = 'backend cpu';
          await rebuild('time');
        }
      }
      updateTransport();
      draw();
    },
    fail(text) {
      solverReady = false;
      setReadyState(stateEl, 'error', text);
      message = text;
      updateTransport();
      draw();
    },
  };
}
