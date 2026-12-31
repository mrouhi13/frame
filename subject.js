// The photo's subject, found on the device by U²-Net-p (vendor/u2netp.onnx) on ONNX Runtime's WebAssembly (vendor/ort): for
// Motion blur's Background. Loaded at its first use only (some 8 MB compressed), so it isn't in sw.js's FILES. The page calls
// Subject.find(); this same file is its worker, so the page keeps moving, ended after each photo, as iOS needs its memory.
(globalThis.BUILD ||= []).push(102); // the deploy it came with (app.js checks that all agree)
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
    return [box(a, w, h, r), box(b, w, h, r)];
  }
  // An n × n mask laid over box [x0, y0, x1, y1], shares of a w × h picture's sides, bilinear; nothing outside it.
  function stretch(m, n, w, h, [x0, y0, x1, y1] = [0, 0, 1, 1], nh = n) {
    const out = new Float32Array(w * h), at = (i, size, a, b, n) => { // a pixel's two in the mask, and how far between
      const s = ((i + 0.5) / size - a) / (b - a), v = Math.min(n - 1, Math.max(0, s * n - 0.5));
      return s < 0 || s > 1 ? null : { i: v | 0, j: Math.min(n - 1, (v | 0) + 1), f: v % 1 };
    };
    const xs = Array.from({ length: w }, (_, x) => at(x, w, x0, x1, n));
    for (let y = 0; y < h; y++) {
      const v = at(y, h, y0, y1, nh);
      if (!v) continue;
      const t = v.i * n, d = v.j * n, fy = v.f;
      for (let x = 0; x < w; x++) {
        const u = xs[x];
        if (u) out[y * w + x] = (m[t + u.i] * (1 - u.f) + m[t + u.j] * u.f) * (1 - fy) + (m[d + u.i] * (1 - u.f) + m[d + u.j] * u.f) * fy;
      }
    }
    return out;
  }
  // A pixel's four neighbours in an n × n mask.
  const beside4 = (j, n) => [j % n ? j - 1 : -1, j % n < n - 1 ? j + 1 : -1, j - n, j + n].filter((k) => k >= 0 && k < n * n);
  // from (1 where on), and what is within steps of it, through pixels that are ok.
  function grow(from, n, steps, ok = () => true) {
    const out = Uint8Array.from(from);
    let edge = [];
    out.forEach((v, i) => { if (v) edge.push(i); });
    while (steps--) {
      const next = [];
      for (const j of edge) for (const k of beside4(j, n)) if (!out[k] && ok(k)) { out[k] = 1; next.push(k); }
      edge = next;
    }
    return out;
  }
  // The main subject's place in the model's n × n mask, which marks what stands beside it too: on the owner's reference
  // (Berlin Cathedral, December 2026) the cars before it and the building behind, surer of the cathedral than of them.
  // Its core is where the model is surest that still holds 48% of all it marked, thin links between things cut, the
  // largest piece and any a quarter as large (two people walking): no one sureness parts the two buildings, as it moves
  // by hundredths with how the photo was made smaller. The rest of the mask joins the core up to 6 px from it, and past
  // that where it is thin or small (a hat, a railing, a rim); what is over 18 px thick and a sixteenth of the whole is a
  // thing of its own, and goes, as does what never touched the core. Gives { kept, beside }: the subject, and what goes, 1 where each is.
  function main(m, n) {
    const pieces = (on) => { // the connected pieces of the pixels that are on, each a list
      const seen = new Uint8Array(n * n), out = [];
      for (let i = 0; i < n * n; i++) {
        if (seen[i] || !on(i)) continue;
        const p = [i];
        seen[i] = 1;
        for (let q = 0; q < p.length; q++) for (const k of beside4(p[q], n)) if (!seen[k] && on(k)) { seen[k] = 1; p.push(k); }
        out.push(p);
      }
      return out;
    };
    const marked = m.reduce((c, v) => c + (v > 0.5), 0);
    let core = [];
    for (const sure of [0.99, 0.98, 0.97, 0.96, 0.95, 0.9, 0.8, 0.65, 0.5]) {
      const out = grow(Array.from(m, (v) => v <= sure), n, 2), all = pieces((i) => !out[i]), most = all.reduce((c, p) => Math.max(c, p.length), 0);
      core = all.filter((p) => p.length >= most / 4).flat();
      if (core.length >= marked * 0.48) break;
    }
    const seed = new Uint8Array(n * n);
    core.forEach((i) => { seed[i] = 1; });
    const kept = grow(seed, n, 6, (i) => m[i] > 0.5), beside = new Uint8Array(n * n);
    const left = Uint8Array.from(m, (v, i) => (v > 0.5 && !kept[i] ? 1 : 0)), rim = grow(left.map((v) => 1 - v), n, 9);
    const thick = grow(rim.map((v) => 1 - v), n, 9, (i) => left[i] === 1);
    for (const p of pieces((i) => thick[i])) if (p.length < marked / 16) p.forEach((i) => { thick[i] = 0; });
    for (const p of pieces((i) => left[i] && !thick[i])) {
      const part = p.some((j) => beside4(j, n).some((k) => kept[k] === 1));
      p.forEach((i) => { if (part) kept[i] = 1; else beside[i] = 1; });
    }
    thick.forEach((v, i) => { if (v) beside[i] = 1; });
    return { kept, beside };
  }
  // The part of the photo (RGBA, w × h) in box [x0, y0, x1, y1], shares of its sides, squeezed to N × N: each pixel the
  // mean of what it covers.
  function squeeze(px, w, h, [x0, y0, x1, y1], nw = N, nh = N) {
    const out = new Uint8ClampedArray(4 * nw * nh), at = (a, b, i, size, n) => Math.min(size - 1, Math.floor((a + (b - a) * i / n) * size));
    for (let y = 0; y < nh; y++) {
      const t = at(y0, y1, y, h, nh), d = Math.max(t + 1, at(y0, y1, y + 1, h, nh));
      for (let x = 0; x < nw; x++) {
        const l = at(x0, x1, x, w, nw), e = Math.max(l + 1, at(x0, x1, x + 1, w, nw));
        for (let c = 0; c < 4; c++) {
          let s = 0;
          for (let j = t; j < d; j++) for (let i = l; i < e; i++) s += px[4 * (j * w + i) + c];
          out[4 * (y * nw + x) + c] = s / ((d - t) * (e - l));
        }
      }
    }
    return out;
  }
  // An N × N picture as the model takes it: planes, scaled as it was trained.
  function planes(small) {
    const input = new Float32Array(3 * N * N), mean = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225];
    let top = 1;
    for (let i = 0; i < small.length; i++) if (i % 4 < 3 && small[i] > top) top = small[i];
    for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) input[c * N * N + i] = (small[4 * i + c] / top - mean[c]) / sd[c];
    return input;
  }
  // px: the photo's RGBA at w × h, where the mask is wanted. run(input) runs the model: on the whole photo, which gives
  // the subject, then on the subject's own part of it, larger, which gives its edges finer (a spire's tip, hair). Both
  // are squeezed here, not by a canvas: Chromium's took the building beside the cathedral for part of it, and each
  // browser's differs. RGBA back, grey, white where the subject is; null when there is none to speak of (a landscape, a
  // crowd).
  async function mask(px, w, h, run) {
    const whole = await run(planes(squeeze(px, w, h, [0, 0, 1, 1])));
    if (whole.reduce((c, v) => c + (v > 0.5), 0) < 0.005 * N * N) return null;
    const { kept, beside } = main(whole, N);
    let x0 = N, y0 = N, x1 = 0, y1 = 0;
    kept.forEach((v, i) => { if (v) { const x = i % N, y = (i / N) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); } });
    const mx = (x1 - x0) * 0.12 + 4, my = (y1 - y0) * 0.12 + 4; // some of what is around it, to tell it from
    x0 = Math.max(0, x0 - mx) / N; x1 = Math.min(N, x1 + mx) / N; y0 = Math.max(0, y0 - my) / N; y1 = Math.min(N, y1 + my) / N;
    const near = await run(planes(squeeze(px, w, h, [x0, y0, x1, y1])));
    // Closer up it sometimes takes another thing for the subject, or none: then the first look stands.
    const closer = Float32Array.from(kept, (v, i) => { // near at each of the first look's pixels in the subject
      if (!v) return 0;
      const x = Math.floor(((i % N + 0.5) / N - x0) / (x1 - x0) * N), y = Math.floor((((i / N) | 0) + 0.5 - y0 * N) / (y1 - y0));
      return near[y * N + x];
    });
    const agree = closer.reduce((c, v) => c + (v > 0.5), 0) > 0.9 * kept.reduce((c, v) => c + v, 0);
    // The fit to the photo's edges is a line of its grey in each square of r, which changes slowly: found on a copy s times
    // smaller (He's fast guided filter), then laid on the photo's own grey, edges and all.
    const r = Math.max(2, Math.round(Math.max(w, h) / 128 * (agree ? Math.max(x1 - x0, y1 - y0) : 1))), s = Math.max(1, Math.min(4, r >> 1)), sw = Math.round(w / s), sh = Math.round(h / s);
    const first = stretch(whole, N, sw, sh);
    let part = first;
    if (agree) {
      // The closer look for the edges; 2 px inside them the first look's too, and where the closer one misses a part it
      // had (a small tower, over 10 px thick), that part's edges as well.
      const off = Array.from(kept, (v) => 1 - v), rim = grow(off, N, 2);
      const missed = grow(grow(off, N, 5).map((v, i) => (!v && closer[i] < 0.8 ? 1 : 0)), N, 8);
      const inner = stretch(box(Float32Array.from(rim, (v, i) => (!v || missed[i] ? 1 : 0)), N, N, 1), N, sw, sh);
      part = stretch(near, N, sw, sh, [x0, y0, x1, y1]).map((v, i) => Math.max(v, first[i] * inner[i]));
    }
    // Nothing further from the subject than a hat or a spire's tip stands, nor what the first look didn't mark. Where it meets what goes there is no edge to
    // follow, so it fades, over some 6 of the mask's pixels.
    const reach = grow(grow(kept, N, 7, (i) => whole[i] > 0.1 && !beside[i]), N, 4, (i) => !beside[i]); // 4: the fade's own width
    const fade = stretch(box(Float32Array.from(reach), N, N, 3), N, w, h);
    const grey = (p, i) => (0.3 * p[4 * i] + 0.59 * p[4 * i + 1] + 0.11 * p[4 * i + 2]) / 255, small = squeeze(px, w, h, [0, 0, 1, 1], sw, sh);
    const [a, b] = refine(part, Float32Array.from(part, (_, i) => grey(small, i)), sw, sh, Math.max(1, Math.round(r / s))).map((v) => stretch(v, sw, w, h, undefined, sh));
    const out = new Uint8ClampedArray(4 * w * h);
    // Its unsure middle stretched: a mostly sharp subject over streaks reads as a ghost.
    for (let i = 0; i < w * h; i++) {
      out[4 * i] = out[4 * i + 1] = out[4 * i + 2] = Math.min(1, Math.max(0, (a[i] * grey(px, i) + b[i] - 0.2) / 0.6)) * fade[i] * 255;
      out[4 * i + 3] = 255;
    }
    return out;
  }

  // The page's side: { done, stop }. done gives mask()'s pixels for src (a canvas or picture) at w × h, or null for no
  // subject; stop ends it, done then never settling. The photo goes no further than the worker.
  function find(src, w, h) {
    const cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently: true });
    cv.width = w; cv.height = h;
    c.imageSmoothingQuality = 'high';
    c.drawImage(src, 0, 0, w, h);
    const px = c.getImageData(0, 0, w, h).data, worker = new Worker('subject.js');
    cv.width = 0; // freed at once, as iOS frees late
    const done = new Promise((ok, no) => {
      worker.onmessage = (e) => (e.data.error ? no(new Error(e.data.error)) : ok(e.data.out));
      worker.onerror = (e) => no(new Error(e.message || 'The worker couldn’t start'));
      worker.postMessage({ px, w, h }, [px.buffer]);
    });
    const stop = () => worker.terminate();
    done.then(stop, stop);
    return { done, stop };
  }
  root.Subject = { N, mask, main, find };
  if (typeof importScripts !== 'function') return;

  root.onmessage = async ({ data: { px, w, h } }) => {
    try {
      importScripts('vendor/ort/ort.wasm.min.js');
      const ort = root.ort;
      ort.env.wasm.wasmPaths = new URL('vendor/ort/', location.href).href;
      ort.env.wasm.numThreads = root.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1; // more than one needs _headers
      const net = await ort.InferenceSession.create(new URL('vendor/u2netp.onnx', location.href).href, { executionProviders: ['wasm'] });
      const run = async (d) => (await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', d, [1, 3, N, N]) }))[net.outputNames[0]].data;
      const out = await mask(px, w, h, run);
      root.postMessage({ out }, out ? [out.buffer] : []);
    } catch (err) { root.postMessage({ error: String((err && err.message) || err) }); }
  };
})(typeof self !== 'undefined' ? self : globalThis);
