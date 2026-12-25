// The photo's subject, found on the device by U²-Net-p (vendor/u2netp.onnx) on ONNX Runtime's WebAssembly (vendor/ort): for
// Motion blur's Background. Loaded at its first use only (some 8 MB compressed), so it isn't in sw.js's FILES. The page calls
// Subject.find(); this same file is its worker, so the page keeps moving, ended after each photo, as iOS needs its memory.
(function (root) {
  'use strict';
  const N = 320; // the model's side

  // The mean of a's (2r + 1)² pixels around each, fewer at the edges.
  function box(a, w, h, r) {
    const pass = (src, n, m, step, next) => { // m lines of n values
      const out = new Float32Array(src.length);
      for (let j = 0; j < m; j++) {
        let s = 0, c = 0;
        for (let i = -r; i < n; i++) {
          if (i + r < n) { s += src[j * next + (i + r) * step]; c++; }
          if (i - r - 1 >= 0) { s -= src[j * next + (i - r - 1) * step]; c--; }
          if (i >= 0) out[j * next + i * step] = s / c;
        }
      }
      return out;
    };
    return pass(pass(a, w, h, 1, w), h, w, w, 1);
  }
  // The model's soft, small mask fitted to the photo's own edges (He's guided filter): within each square of r the mask is
  // a line of the photo's grey, so it turns where the photo does. mask, grey: 0 to 1, w × h.
  function refine(mask, grey, w, h, r, eps = 1e-3) {
    const times = (a, b) => a.map((v, i) => v * b[i]);
    const mg = box(grey, w, h, r), mm = box(mask, w, h, r), gg = box(times(grey, grey), w, h, r), gm = box(times(grey, mask), w, h, r);
    const a = gm.map((v, i) => (v - mg[i] * mm[i]) / (gg[i] - mg[i] * mg[i] + eps));
    const b = mm.map((v, i) => v - a[i] * mg[i]);
    const ma = box(a, w, h, r), mb = box(b, w, h, r);
    return ma.map((v, i) => Math.min(1, Math.max(0, v * grey[i] + mb[i])));
  }
  // An n × n mask read at w × h, bilinear.
  function stretch(m, n, w, h) {
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const v = Math.min(n - 1, Math.max(0, (y + 0.5) * n / h - 0.5)), y0 = v | 0, y1 = Math.min(n - 1, y0 + 1), fy = v - y0;
      for (let x = 0; x < w; x++) {
        const u = Math.min(n - 1, Math.max(0, (x + 0.5) * n / w - 0.5)), x0 = u | 0, x1 = Math.min(n - 1, x0 + 1), fx = u - x0;
        out[y * w + x] = (m[y0 * n + x0] * (1 - fx) + m[y0 * n + x1] * fx) * (1 - fy) + (m[y1 * n + x0] * (1 - fx) + m[y1 * n + x1] * fx) * fy;
      }
    }
    return out;
  }
  // The main subject alone, from the model's n × n mask, which marks what stands beside it too: on the owner's reference
  // (Berlin Cathedral, December 2026) the cars before it and the building behind, surer of the cathedral than of them.
  // Its core is where the model is surest that still holds 40% of all it marked, thin links between things cut, the
  // largest piece and any a quarter as large (two people walking). The rest of the mask joins the core up to 6 px from
  // it, and past that where it is a small part of the whole (a hat, a railing); a larger one is a thing of its own, and
  // goes, as does what never touched the core.
  function main(m, n) {
    const near = (j) => [j % n ? j - 1 : -1, j % n < n - 1 ? j + 1 : -1, j - n, j + n].filter((k) => k >= 0 && k < n * n);
    const pieces = (on) => { // the connected pieces of the pixels that are on, each a list
      const seen = new Uint8Array(n * n), out = [];
      for (let i = 0; i < n * n; i++) {
        if (seen[i] || !on(i)) continue;
        const p = [i];
        seen[i] = 1;
        for (let q = 0; q < p.length; q++) for (const k of near(p[q])) if (!seen[k] && on(k)) { seen[k] = 1; p.push(k); }
        out.push(p);
      }
      return out;
    };
    const grow = (from, steps, ok = () => true) => { // from, and what is within steps of it
      const out = Uint8Array.from(from);
      let edge = [];
      out.forEach((v, i) => { if (v) edge.push(i); });
      while (steps--) {
        const next = [];
        for (const j of edge) for (const k of near(j)) if (!out[k] && ok(k)) { out[k] = 1; next.push(k); }
        edge = next;
      }
      return out;
    };
    const marked = m.reduce((c, v) => c + (v > 0.5), 0);
    let core = [];
    for (const sure of [0.95, 0.8, 0.5]) {
      const out = grow(Array.from(m, (v) => v <= sure), 2), all = pieces((i) => !out[i]), most = all.reduce((c, p) => Math.max(c, p.length), 0);
      core = all.filter((p) => p.length >= most / 4).flat();
      if (core.length >= marked * 0.4) break;
    }
    const seed = new Uint8Array(n * n);
    core.forEach((i) => { seed[i] = 1; });
    const kept = grow(seed, 6, (i) => m[i] > 0.5), beside = new Uint8Array(n * n);
    for (const p of pieces((i) => m[i] > 0.5 && !kept[i])) {
      const part = p.length < marked / 8 && p.some((j) => near(j).some((k) => kept[k] === 1));
      p.forEach((i) => { if (part) kept[i] = 1; else beside[i] = 1; });
    }
    const soft = grow(kept, 5, (i) => !beside[i]); // its edge, where the mask fades
    return m.map((v, i) => (soft[i] ? v : 0));
  }
  // small: the photo's RGBA squeezed to N × N; px: its RGBA at w × h, where the mask is wanted. run(input) runs the model.
  // RGBA back, grey, white where the subject is; null when there is none to speak of (a landscape, a crowd).
  async function mask(small, px, w, h, run) {
    let top = 1;
    for (let i = 0; i < small.length; i++) if (i % 4 < 3 && small[i] > top) top = small[i];
    const input = new Float32Array(3 * N * N), mean = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225]; // as it was trained
    for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) input[c * N * N + i] = (small[4 * i + c] / top - mean[c]) / sd[c];
    const m = await run(input), sure = m.reduce((n, v) => n + (v > 0.5), 0) / m.length;
    if (sure < 0.005) return null;
    const grey = new Float32Array(w * h);
    for (let i = 0; i < grey.length; i++) grey[i] = (0.3 * px[4 * i] + 0.59 * px[4 * i + 1] + 0.11 * px[4 * i + 2]) / 255;
    const fine = refine(stretch(main(m, N), N, w, h), grey, w, h, Math.max(2, Math.round(Math.max(w, h) / 128)));
    const out = new Uint8ClampedArray(4 * w * h);
    // Its unsure middle stretched: a mostly sharp subject over streaks reads as a ghost.
    fine.forEach((v, i) => { out[4 * i] = out[4 * i + 1] = out[4 * i + 2] = (v - 0.2) / 0.6 * 255; out[4 * i + 3] = 255; });
    return out;
  }
  // The page's side: { done, stop }. done gives mask()'s pixels for src (a canvas or picture) at w × h, or null for no
  // subject; stop ends it, done then never settling. The photo goes no further than the worker.
  function find(src, w, h) {
    const cv = document.createElement('canvas'), at = (a, b) => {
      cv.width = a; cv.height = b;
      const c = cv.getContext('2d', { willReadFrequently: true });
      c.imageSmoothingQuality = 'high';
      c.drawImage(src, 0, 0, a, b);
      return c.getImageData(0, 0, a, b).data;
    };
    const small = at(N, N), px = at(w, h), worker = new Worker('subject.js');
    cv.width = 0; // freed at once, as iOS frees late
    const done = new Promise((ok, no) => {
      worker.onmessage = (e) => (e.data.error ? no(new Error(e.data.error)) : ok(e.data.out));
      worker.onerror = (e) => no(new Error(e.message || 'The worker couldn’t start'));
      worker.postMessage({ small, px, w, h }, [small.buffer, px.buffer]);
    });
    const stop = () => worker.terminate();
    done.then(stop, stop);
    return { done, stop };
  }
  root.Subject = { N, mask, main, find };
  if (typeof importScripts !== 'function') return;

  root.onmessage = async ({ data: { small, px, w, h } }) => {
    try {
      importScripts('vendor/ort/ort.wasm.min.js');
      const ort = root.ort;
      ort.env.wasm.wasmPaths = new URL('vendor/ort/', location.href).href;
      ort.env.wasm.numThreads = 1; // more need headers the site doesn't send
      const net = await ort.InferenceSession.create(new URL('vendor/u2netp.onnx', location.href).href, { executionProviders: ['wasm'] });
      const run = async (d) => (await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', d, [1, 3, N, N]) }))[net.outputNames[0]].data;
      const out = await mask(small, px, w, h, run);
      root.postMessage({ out }, out ? [out.buffer] : []);
    } catch (err) { root.postMessage({ error: String((err && err.message) || err) }); }
  };
})(typeof self !== 'undefined' ? self : globalThis);
