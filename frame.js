// Frame core: EXIF formatting, crop, layout, drawing and PNG encoding. No UI; used by app.js and test.js (Node).
(globalThis.BUILD ||= []).push(103); // the deploy it came with (app.js checks that all agree)
(function (root) {
  'use strict';

  // ---- Formatting ---------------------------------------------------------

  function fmtCamera(e) {
    const model = (e.Model || '').trim();
    const make = (e.Make || '').trim().split(/[\s,]+/)[0];
    if (!model) return make;
    return make && !model.toLowerCase().includes(make.toLowerCase()) ? make + ' ' + model : model;
  }

  // An EXIF text as it reads: cameras pad empty text tags with spaces or NULs.
  const str = (v) => (v == null ? '' : String(v).replace(/\0/g, '').trim());

  // Who took the photo: its EXIF Artist, or else the name in its Copyright (where a camera such as the GR III writes
  // its owner), without the ©, the year or "All rights reserved".
  function fmtArtist(e) {
    return str(e.Artist) || str(e.Copyright).replace(/^(?:(?:©|\(c\)|copyright)[\s:]*)+(?:\d{4}(?:\s*[-–]\s*\d{4})?\s*)?/i, '').replace(/[,.]?\s*all rights reserved\.?$/i, '').trim();
  }

  // Between the exposure's values, and between the camera's name and its exposure on the print.
  const SEP = '   ';
  function fmtSettings(e) {
    const parts = [];
    const focal = e.FocalLengthIn35mmFormat || e.FocalLength; // 35mm equivalent first: an 18.3mm lens on APS-C reads as 28mm
    const iso = [].concat(e.ISO || [])[0];
    if (focal) parts.push(Math.round(focal) + 'mm');
    if (e.FNumber) parts.push('ƒ/' + +e.FNumber.toFixed(1));
    if (e.ExposureTime) {
      const t = e.ExposureTime, n = Math.round(1 / t);
      parts.push(t < 1 && Math.abs(1 / t - n) <= 0.05 * n ? '1/' + n + 's' : +t.toFixed(1) + 's'); // 1/60s, but 0.8s, not 1/1s
    }
    if (iso) parts.push('ISO ' + iso);
    return parts.join(SEP);
  }

  // Built from parts, so they never depend on the device's locale (and never get ICU's narrow space before AM/PM).
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const p2 = (n) => String(n).padStart(2, '0');
  // Photo info's date: 2026-12-02.
  const fmtDate = (d) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  // Photo info's time: 16:08.
  const fmtTime = (d) => p2(d.getHours()) + ':' + p2(d.getMinutes());
  // The day it was taken, as the print says it: "December 2, 2026" (the Date field's first words, which it can change).
  const fmtWhen = (d) => MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  // A dot typed between a place and its day, as fmtWhere's: a keyboard's own (iOS's •) is another, larger character, and a full
  // stop between spaces is meant for it. One letter for one, so a caret keeps its place.
  const middot = (t) => t.replace(/[•‧∙⋅●・･⸱\u0387]/g, '·').replace(/(\s)\.(?=\s)/g, '$1·');
  // The line of a photo's place and day, either of them missing: "Leipzig · Dec 2026", or with the street, or the whole day
  // (`as`: { street, full }, Settings' Place and Date). In `max` letters: what doesn't fit goes to its shorter form, then the
  // day goes. spot: { road, town }, as OpenStreetMap names them.
  const fmtWhere = (spot, d, as, max) => {
    const { road, town } = spot || {}, both = [road, town].filter(Boolean).join(', '), name = town || road || '';
    const month = d ? MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear() : '';
    const all = [];
    for (const p of as.street ? [both, name] : [name]) for (const t of as.full && d ? [fmtWhen(d), month] : [month]) all.push([p, t].filter(Boolean).join(' · '));
    return all.concat(name).find((t) => t && Array.from(t).length <= max) || wordsTo(name, max);
  };
  // When the photo was taken (exifr's Date), or null. A camera whose clock was never set writes 0000:00:00 (or blanks),
  // which exifr reads as November 30, 1899: no date at all.
  const taken = (e) => [e.DateTimeOriginal, e.CreateDate].find((d) => d instanceof Date && d.getFullYear() >= 1900) || null;

  // ---- Crop ---------------------------------------------------------------

  // Preset ratios in the chosen orientation: landscape 5:4, 3:2, 16:9; portrait 4:5, 2:3, 9:16.
  function ratios(portrait) {
    return [[1, 1], [5, 4], [3, 2], [16, 9]].map(([a, b]) => {
      const [x, y] = portrait ? [b, a] : [a, b];
      return { id: a + ':' + b, label: x + ':' + y, value: x / y };
    });
  }

  // A size's ratio in simple numbers, width first: exact within a pixel or two in a thousand ("3:2", at most 21:10), else the simplest within 2% (5% past 5:1), marked as near ("≈5:4").
  function ratioName(w, h) {
    const r = Math.max(w, h) / Math.min(w, h);
    const near = (tol, most, long = Infinity) => {
      for (let n = 1, m; n <= most && (m = Math.round(n * r)) <= long; n++) if (Math.abs(m / n / r - 1) <= tol) return w < h ? n + ':' + m : m + ':' + n;
      return '';
    };
    return near(0.001, 10, 21) || '≈' + near(r > 5 ? 0.05 : 0.02, 50);
  }

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // Integer source rectangle: the largest `ratio` rect that fits, shrunk by `zoom`, centred on (cx, cy), kept inside the photo.
  // With a warp (h, warp()'s), inside the corrected photo too (fitRect(), slide as there).
  function cropRect(W, H, ratio, zoom, cx, cy, warped = null, slide = false) {
    if (warped) return fitRect(W, H, ratio || W / H, zoom, cx, cy, warped, slide);
    let w = W, h = H;
    if (ratio) { if (W / H > ratio) w = H * ratio; else h = W / ratio; }
    w = clamp(Math.round(w / zoom), 1, W);
    h = clamp(Math.round(h / zoom), 1, H);
    return { x: clamp(Math.round(cx - w / 2), 0, W - w), y: clamp(Math.round(cy - h / 2), 0, H - h), w, h };
  }

  // The photo turned q quarter turns clockwise, then mirrored left to right: its size, and m, the matrix [a, b, c, d,
  // e, f] (a canvas transform's) from its pixels to the turned ones. Whole quarter turns, so every pixel lands on one.
  function turn(W, H, q = 0, flip = false) {
    const m = [[1, 0, 0, 1, 0, 0], [0, 1, -1, 0, H, 0], [-1, 0, 0, -1, W, H], [0, -1, 1, 0, 0, W]][q & 3].slice();
    const w = q & 1 ? H : W, h = q & 1 ? W : H;
    if (flip) { m[0] = -m[0]; m[2] = -m[2]; m[4] = w - m[4]; }
    return { W: w, H: h, m };
  }
  // The photo's pixels under a rect of the turned photo (m is orthogonal: its inverse is its transpose).
  function unturn(r, [a, b, c, d, e, f]) {
    const p = (x, y) => [a * (x - e) + b * (y - f), c * (x - e) + d * (y - f)];
    const [x0, y0] = p(r.x, r.y), [x1, y1] = p(r.x + r.w, r.y + r.h);
    return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
  }
  const UPRIGHT = [1, 0, 0, 1, 0, 0];

  // ---- Straighten and perspective -------------------------------------------

  // 3×3 matrices, row-major: mul, a point through one (x, y and its w), and the inverse.
  const mul = (A, B) => A.map((_, i) => { const r = i - i % 3, c = i % 3; return A[r] * B[c] + A[r + 1] * B[c + 3] + A[r + 2] * B[c + 6]; });
  const project = (m, x, y) => { const w = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w, w]; };
  function invert([a, b, c, d, e, f, g, h, i]) {
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((x) => x / det);
  }
  const RAD = Math.PI / 180;
  // The turned photo (W × H) straightened by a degrees (clockwise) and its perspective corrected by v (the top wider)
  // and hz (the right side wider): the matrix from its pixels to the corrected ones, or null when there is nothing to
  // do. A camera turned about its own centre, as if the photo had been taken level: the lens a 43mm equivalent (f, the
  // diagonal), the tilt one rotation (v, hz), so a quarter turn of the photo turns the correction with it (repose()).
  // The centre stays where it is, at its own scale: pixels there are neither enlarged nor shrunk.
  function warp(W, H, a = 0, v = 0, hz = 0) {
    if (!a && !v && !hz) return null;
    const f = Math.hypot(W, H), cx = W / 2, cy = H / 2;
    const K = [f, 0, cx, 0, f, cy, 0, 0, 1], Ki = [1 / f, 0, -cx / f, 0, 1 / f, -cy / f, 0, 0, 1];
    const H0 = mul(mul(K, rotation(a, v, hz)), Ki);
    const [px, py, w] = project(H0, cx, cy), s = Math.abs(w) ** 1.5; // det H0 = 1, so the centre's scale is 1/w³
    return mul([s, 0, cx - s * px, 0, s, cy - s * py, 0, 0, 1], H0);
  }
  // warp()'s turn of the camera: by a about its axis, then the tilt, one rotation by t about the axis (v, hz, 0)
  // (Rodrigues).
  function rotation(a, v, hz) {
    const ca = Math.cos(a * RAD), sa = Math.sin(a * RAD), kx = v * RAD, ky = hz * RAD, t = Math.hypot(kx, ky);
    let R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    if (t) {
      const x = kx / t, y = ky / t, s = Math.sin(t), c1 = 1 - Math.cos(t);
      R = [1 + c1 * (x * x - 1), c1 * x * y, s * y, c1 * x * y, 1 + c1 * (y * y - 1), -s * x, -s * y, s * x, 1 - c1];
    }
    return mul(R, [ca, -sa, 0, sa, ca, 0, 0, 0, 1]);
  }
  // And back: the [a, v, hz] of a rotation. The tilt is what takes the axis (0, 0, 1) where R takes it (its third column,
  // [sin t · y, −sin t · x, cos t]); a is what is left, about the axis.
  function angles(R) {
    const t = Math.acos(clamp(R[8], -1, 1)), s = Math.sin(t), v = s ? -R[5] / s * t / RAD : 0, hz = s ? R[2] / s * t / RAD : 0;
    const T = rotation(0, v, hz), Z = mul([T[0], T[3], T[6], T[1], T[4], T[7], T[2], T[5], T[8]], R); // Tᵀ·R
    return [Math.atan2(Z[3], Z[0]) / RAD, v, hz];
  }
  // A quarter turn left or a flip across (how: 'left', 'flipH'; three lefts make a right, a flip and two lefts an
  // upside-down one) with the straightening and perspective carried along, so the photo looks the same turned.
  // pose: { q, flip, a, v, hz } (turn() and warp()'s). 0 - x, not -x: no −0.
  function repose({ q, flip, a = 0, v = 0, hz = 0 }, how) {
    return how === 'left' ? { q: (q + (flip ? 1 : 3)) % 4, flip, a, v: hz, hz: 0 - v } : { q, flip: !flip, a: 0 - a, v, hz: 0 - hz };
  }
  // A convex polygon cut by the half-plane nx·x + ny·y <= d (Sutherland–Hodgman).
  const clip = (poly, [nx, ny, d]) => poly.flatMap((p, i) => {
    const q = poly[(i + 1) % poly.length], a = nx * p[0] + ny * p[1] - d, b = nx * q[0] + ny * q[1] - d;
    const cut = (a < 0 && b > 0) || (a > 0 && b < 0) ? [[p[0] + (q[0] - p[0]) * a / (a - b), p[1] + (q[1] - p[1]) * a / (a - b)]] : [];
    return a <= 0 ? [p, ...cut] : cut;
  });
  const PLANE = [[-1e7, -1e7], [1e7, -1e7], [1e7, 1e7], [-1e7, 1e7]];
  // The polygon's point nearest (x, y), on its edges (it may be one point or a segment).
  const nearest = (poly, x, y) => poly.reduce((best, p, i) => {
    const q = poly[(i + 1) % poly.length], ex = q[0] - p[0], ey = q[1] - p[1], l = ex * ex + ey * ey;
    const t = l ? clamp(((x - p[0]) * ex + (y - p[1]) * ey) / l, 0, 1) : 0, n = [p[0] + t * ex, p[1] + t * ey];
    return !best || Math.hypot(n[0] - x, n[1] - y) < Math.hypot(best[0] - x, best[1] - y) ? n : best;
  }, null);
  // cropRect() on a warped photo: the box stays inside the turned photo's rect (the crop view's, which never resizes)
  // and inside its corrected outline, 1px in so no edge pixel is drawn from outside the photo. At zoom 1, the largest
  // box of ratio r centred on the photo's centre (which warp() keeps in place); smaller by zoom. Then, as Photos holds
  // its box while the photo turns under it: the box keeps its centre and shrinks around it where it doesn't fit, so an
  // angle changing doesn't slide it; only once it is down to half its size (or zoom 8's, the app's closest, whichever
  // is larger) does it move in, at that size, so a box in a corner never shrinks to a dot. With slide (a drag or a
  // pinch, which ask for a size and a place), it keeps its size instead and stops at the photo's edges.
  function fitRect(W, H, r, zoom, cx, cy, m, slide) {
    const q = [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => project(m, x, y));
    const planes = [[-1, 0, 0], [1, 0, W], [0, -1, 0], [0, 1, H]].concat(q.map((A, i) => {
      const B = q[(i + 1) % 4], ex = B[0] - A[0], ey = B[1] - A[1], l = Math.hypot(ex, ey);
      return [ey / l, -ex / l, (ey * A[0] - ex * A[1]) / l - 1];
    }));
    // Where a w × ht box's centre can be: each plane moved in by the box's reach across it.
    const reach = (w, ht) => planes.map(([nx, ny, d]) => [nx, ny, d - (Math.abs(nx) * w + Math.abs(ny) * ht) / 2]);
    const fits = (pl, x, y) => pl.every(([nx, ny, d]) => nx * x + ny * y <= d);
    // The tallest box of ratio r centred on (x, y).
    const room = (x, y) => Math.min(...planes.map(([nx, ny, d]) => 2 * (d - nx * x - ny * y) / (Math.abs(nx) * r + Math.abs(ny))));
    let ht = room(W / 2, H / 2) / zoom;
    if (slide) {
      // 1px of slack, so a box that only just fits (zoom 1) still has a line to move on; there it is up to 2px smaller.
      const pl = reach(r * ht - 2, ht - 2);
      if (!fits(pl, cx, cy)) [cx, cy] = nearest(pl.reduce(clip, PLANE), cx, cy) || [W / 2, H / 2];
    } else {
      const k = Math.max(ht / 2, ht * zoom / 8), pl = reach(r * k, k);
      if (!fits(pl, cx, cy)) [cx, cy] = nearest(pl.reduce(clip, PLANE), cx, cy) || [W / 2, H / 2];
    }
    ht = Math.min(ht, room(cx, cy));
    const h = Math.max(1, Math.floor(ht)), w = Math.max(1, Math.min(Math.floor(r * ht), Math.round(r * h)));
    return { x: clamp(Math.round(cx - w / 2), 0, W - w), y: clamp(Math.round(cy - h / 2), 0, H - h), w, h };
  }

  // ---- Auto: the angles that stand the photo's lines upright --------------------

  // The straight edges in an RGBA image (w × h), [x0, y0, x1, y1] each, the 200 longest. The strongest tenth of its edges
  // (Sobel), grown into regions of one direction (line-support regions, as LSD's: from the strongest edge first, a pixel
  // joining by any of its 8 neighbours within 22.5° of the region's direction so far, so the noise along a night photo's
  // edges doesn't break them into bits), each kept when long and thin: at least 4% of the diagonal, at most 8px wide (a
  // thin line's two edges, or a soft edge, make one region). A region wider than that is an edge grown into texture of
  // its own direction (a horizon into waves): its straightest band is kept.
  function lines(px, w, h) {
    const n = w * h, Y = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n), mag = new Float32Array(n);
    for (let i = 0; i < n; i++) Y[i] = 0.299 * px[4 * i] + 0.587 * px[4 * i + 1] + 0.114 * px[4 * i + 2];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, a = Y[i - w - 1], b = Y[i - w], c = Y[i - w + 1], d = Y[i - 1], f = Y[i + 1], g = Y[i + w - 1], k = Y[i + w], l = Y[i + w + 1];
      gx[i] = c + 2 * f + l - a - 2 * d - g; gy[i] = g + 2 * k + l - a - 2 * b - c; mag[i] = Math.sqrt(gx[i] * gx[i] + gy[i] * gy[i]);
    }
    // The threshold from every 7th pixel (a stride no common width is a multiple of, so the sample doesn't fall on the
    // same columns in every row), and inclusive: where a tenth of the edges tie at the top (hard graphics), they count.
    const some = new Float32Array(Math.ceil(n / 7));
    for (let i = 0, j = 0; i < n; i += 7) some[j++] = mag[i];
    some.sort();
    const t = Math.max(24, some[Math.floor(some.length * 0.9)] || 0);
    // Each edge pixel's line direction (across its gradient, mod 180°) in half turns, 0 to 1; -1 for none. The border has
    // none, so a region never wraps a row's end.
    const dir = new Float32Array(n).fill(-1), seeds = [];
    for (let i = 0; i < n; i++) if (mag[i] >= t) { dir[i] = (Math.atan2(gy[i], gx[i]) / Math.PI + 1.5) % 1; seeds.push(i); }
    seeds.sort((p, q) => mag[q] - mag[p]);
    const seen = new Uint8Array(n), stack = new Int32Array(n), reg = new Int32Array(n), min = 0.04 * Math.hypot(w, h), out = [];
    // The line through a region's pixels (reg, m of them; only those keep() takes, when given): its centre, direction,
    // length and width (the spread across it), from their covariance; k, how many pixels it took.
    const fit = (m, keep) => {
      let k = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
      for (let j = 0; j < m; j++) {
        const i = reg[j], x = i % w, y = (i - x) / w;
        if (keep && !keep(x, y)) continue;
        k++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      }
      const mx = sx / k, my = sy / k, cxx = sxx / k - mx * mx, cyy = syy / k - my * my, cxy = sxy / k - mx * my, dd = Math.hypot((cxx - cyy) / 2, cxy);
      return { k, mx, my, len: Math.sqrt(12 * ((cxx + cyy) / 2 + dd)), wide: 12 * ((cxx + cyy) / 2 - dd), th: Math.atan2(2 * cxy, cxx - cyy) / 2 };
    };
    // A region's straightest band: the angle (within 12° of its own, in halves) and 3px band holding the most of its
    // pixels (a small Hough transform; from about 3000 of them, as a region can hold most of the image), refitted on
    // all of them; null unless they run unbroken (one or more a pixel of length), so texture scattered along a band
    // makes no line.
    const hist = new Int32Array(2 * Math.ceil(Math.hypot(w, h)) + 3), mid = (hist.length - 1) / 2;
    const trim = (m, th) => {
      let best = 0, ba = 0, bo = 0;
      const st = Math.ceil(m / 3000);
      for (let s = -24; s <= 24; s++) {
        const an = th + s * Math.PI / 360, nx = -Math.sin(an), ny = Math.cos(an);
        let lo = hist.length, hi = 0;
        for (let j = 0; j < m; j += st) { const i = reg[j], x = i % w, o = Math.round(x * nx + ((i - x) / w) * ny + mid); hist[o]++; if (o < lo) lo = o; if (o > hi) hi = o; }
        for (let o = lo; o <= hi; o++) { const c = hist[o - 1] + hist[o] + hist[o + 1]; if (c > best) { best = c; ba = an; bo = o - mid; } }
        hist.fill(0, lo, hi + 1);
      }
      const nx = -Math.sin(ba), ny = Math.cos(ba), r = fit(m, (x, y) => Math.abs(x * nx + y * ny - bo) <= 1.5);
      return r.k >= r.len ? r : null;
    };
    for (const s of seeds) {
      if (seen[s]) continue;
      let top = 0, m = 0, cs = 0, sn = 0, u = dir[s]; // u: the region's direction (its pixels' mean, of the doubled angle)
      const go = (j) => { if (dir[j] >= 0 && !seen[j] && Math.abs((dir[j] - u + 1.5) % 1 - 0.5) <= 0.125) { seen[j] = 1; stack[top++] = j; } };
      seen[s] = 1; stack[top++] = s;
      while (top) {
        const i = stack[--top];
        reg[m++] = i; cs += Math.cos(2 * Math.PI * dir[i]); sn += Math.sin(2 * Math.PI * dir[i]); u = (Math.atan2(sn, cs) / (2 * Math.PI) + 1) % 1;
        go(i - 1); go(i + 1); go(i - w); go(i + w); go(i - w - 1); go(i - w + 1); go(i + w - 1); go(i + w + 1);
      }
      if (m < min) continue;
      let r = fit(m);
      if (r.len >= min && r.wide > 64) r = trim(m, r.th);
      if (!r || r.len < min || r.wide > 64) continue;
      // It runs as its pixels' edges do (within 11.25° of the region's direction), so a band trimmed across dense
      // parallel edges (a fence's pickets, blinds) makes no line of its own.
      if (Math.abs(((r.th * 180 / Math.PI - u * 180) % 180 + 270) % 180 - 90) > 11.25) continue;
      const ex = Math.cos(r.th) * r.len / 2, ey = Math.sin(r.th) * r.len / 2;
      out.push([r.mx - ex, r.my - ey, r.mx + ex, r.my + ey, r.len]);
    }
    return out.sort((p, q) => q[4] - p[4]).slice(0, 200).map((p) => p.slice(0, 4));
  }
  // The straightening and perspective (warp()'s a, v, hz, in tenths, within the ruler's limits) under which the photo's
  // near-vertical segments (within 25°) stand vertical and its near-horizontal ones lie level, or null when too few
  // agree. segs: lines()'s, in the turned photo's pixels (W × H). Each counts by its share of the frame (a vertical's
  // of the height, a horizontal's of the width), robustly, so a street receding at 20° doesn't pull; and an angle is
  // set only where it lines the lines up beyond their own scatter, so trees leaning at random or a horizon's waves set
  // none.
  function level(segs, W, H) {
    const DEG = 180 / Math.PI, LIMIT = [45, 30, 30], gap = 0.02 * Math.max(W, H); // LIMIT: the ruler's, as app.js's
    let V = [], Hz = [];
    for (const [x0, y0, x1, y1] of segs) {
      const len = Math.hypot(x1 - x0, y1 - y0), d = ((Math.atan2(y1 - y0, x1 - x0) * DEG) % 180 + 180) % 180;
      if (!len) continue;
      const vert = Math.abs(d - 90) <= 25, f = { x0, y0, x1, y1, len, w: len / (vert ? H : W), ux: (x1 - x0) / len, uy: (y1 - y0) / len, vert };
      if (f.vert) V.push(f); else if (d <= 25 || d >= 155) Hz.push(f);
    }
    // One structure counts once: a segment beside a longer one, parallel within 1° and nearer than 2% of the long side
    // (a pole's other edge, a frame's inner one), is left out, so a pole's two edges don't outweigh a horizon.
    const once = (set) => set.sort((p, q) => q.len - p.len).reduce((kept, f) => {
      const x = (f.x0 + f.x1) / 2, y = (f.y0 + f.y1) / 2, beside = (g) => {
        const along = (x - g.x0) * g.ux + (y - g.y0) * g.uy;
        return Math.abs(f.ux * g.uy - f.uy * g.ux) < 0.0175 && Math.abs((x - g.x0) * g.uy - (y - g.y0) * g.ux) < gap && along > 0 && along < g.len;
      };
      if (!kept.some(beside)) kept.push(f);
      return kept;
    }, []);
    V = once(V); Hz = once(Hz);
    const all = V.concat(Hz), up = V.reduce((n, f) => n + f.w, 0) >= 1 / 4;
    if (!up && !Hz.length) return null;
    // How far each angle may go: straightening to 25° (the most a line may lean and still count), or 10° with no
    // verticals, as a horizon tilted more is more likely a hillside or a roof; the tilt to the ruler's 30°; the pan to
    // 12°, a little past the 10° it may keep (below), so lines receding on purpose aren't chased further.
    const lim = [up ? 25 : 10, 30, 12];
    // [a, v, d]: straightened by a and tilted by v, then turned d about the upright (a pan, which keeps the verticals
    // where a and v stood them); as warp()'s [a, v, hz].
    const pose = ([a, v, d]) => {
      if (!d) return [a, v, 0];
      const c = Math.cos(d * RAD), s = Math.sin(d * RAD);
      return angles(mul([c, 0, s, 0, 1, 0, -s, 0, c], rotation(a, v, 0)));
    };
    // A segment's angle from its axis once warped by m, in degrees (project() written out: this runs ~10⁵ times a tap).
    const off = (m, f) => {
      let dx = f.x1 - f.x0, dy = f.y1 - f.y0;
      if (m) {
        const w0 = m[6] * f.x0 + m[7] * f.y0 + m[8], w1 = m[6] * f.x1 + m[7] * f.y1 + m[8];
        dx = (m[0] * f.x1 + m[1] * f.y1 + m[2]) / w1 - (m[0] * f.x0 + m[1] * f.y0 + m[2]) / w0;
        dy = (m[3] * f.x1 + m[4] * f.y1 + m[5]) / w1 - (m[3] * f.x0 + m[4] * f.y0 + m[5]) / w0;
      }
      return Math.atan(f.vert ? dx / dy : dy / dx) * DEG;
    };
    // How far off a set of segments is under p, robustly at s degrees; horizontals at a quarter of it, so only those
    // lined up closely count (a horizon, a frontal facade's courses), not those a pan or perspective has tilted.
    const cost = (set, p, s = 2) => {
      const m = warp(W, H, ...pose(p));
      let c = 0;
      for (const f of set) { const d = off(m, f), t = f.vert ? s : s / 4; c += f.w * d * d / (d * d + t * t); }
      return c;
    };
    // The angles that line a set up best, only the free ones moving (the others as in `from`): a 3° grid, judged
    // loosely so it lands near the answer (unless only refining from `from`), then steps of 1°, 0.3°, 0.1° and 0.03° to
    // the best neighbour (diagonals too), and on the same way while that is better still, for as long as one is, within L.
    const solve = (set, free, from = [0, 0, 0], grid = true, L = lim) => {
      const span = (i) => { const r = 3 * Math.floor(L[i] / 3); return free[i] && grid ? Array.from({ length: 2 * r / 3 + 1 }, (_, k) => k * 3 - r) : [from[i]]; };
      let best = from, bc = Infinity;
      for (const a of span(0)) for (const v of span(1)) for (const d of span(2)) {
        const c = cost(set, [a, v, d], 4);
        if (c < bc) { bc = c; best = [a, v, d]; }
      }
      bc = cost(set, best);
      const at = (b, [i, j, k]) => [clamp(b[0] + i, -L[0], L[0]), clamp(b[1] + j, -L[1], L[1]), clamp(b[2] + k, -L[2], L[2])];
      for (const st of [1, 0.3, 0.1, 0.03]) for (let way = true, n = 0; way && n < 30; n++) {
        const b = best, near = (i) => (free[i] ? [-st, 0, st] : [0]);
        way = null;
        for (const i of near(0)) for (const j of near(1)) for (const k of near(2)) {
          const p = at(b, [i, j, k]), c = cost(set, p);
          if (c < bc - 1e-9) { bc = c; best = p; way = [i, j, k]; }
        }
        for (let p = way && at(best, way), c; p && (c = cost(set, p)) < bc - 1e-9; p = at(p, way)) { bc = c; best = p; }
      }
      return best;
    };
    // Whether q (an angle more) lines the lines up beyond p by more than their own scatter explains: a likelihood ratio
    // under Cauchy errors, each line weighted by its share of the frame (the lines counted fairly when those differ), the
    // errors' scale, per family, from the median error of whichever lines them up better (allowing for an angle fitted;
    // at least 0.1°, all one can tell of a line), so lines q leaves off count against it. Lines neither lines up (a
    // street's curbs) count about the same under both.
    const better = (p, q, margin, sets = [V, Hz]) => {
      const mp = warp(W, H, ...pose(p)), mq = warp(W, H, ...pose(q));
      let w = 0, w2 = 0, gain = 0;
      for (const set of sets) {
        if (!set.length) continue;
        const e = set.map((f) => [f.w, off(mp, f), off(mq, f)]), sum = e.reduce((n, x) => n + x[0], 0), median = (k) => {
          const by = e.slice().sort((x, y) => Math.abs(x[k]) - Math.abs(y[k]));
          let i = 0;
          for (let acc = by[0][0]; acc < sum / 2;) acc += by[++i][0];
          return Math.abs(by[i][k]);
        };
        const s = Math.max(Math.min(median(1), median(2)) / 0.6745 * (e.length > 1 ? Math.sqrt(e.length / (e.length - 1)) : 1), 0.1), rho = (d) => Math.log(1 + (d / s) * (d / s));
        for (const [l, dp, dq] of e) { w += l; w2 += l * l; gain += l * (rho(dp) - rho(dq)); }
      }
      return gain * w / w2 > margin;
    };
    // The verticals' straightening and tilt (receding lines never cross them), or with too few the horizon's
    // straightening; then the pan, the camera turned about that upright, from the horizontals (only where verticals set
    // the upright: a horizon's lines can't tell a turn from waves receding); then straightening and tilt again from
    // every line, the pan held, so a level horizon tells a tilt from a turn where verticals stand on one side only;
    // then all three together. Each from two starts, the verticals' and every line's straightening (within the
    // horizon's 10°, so a roof's slope isn't taken for one), so a leaning pole doesn't outvote a level horizon; the
    // better kept.
    const pan = up && Hz.length > 0, flat = solve(all, [1, 0, 0], [0, 0, 0], true, [10, 30, 12]);
    const starts = (up ? [solve(V, [1, 1, 0]), flat] : [flat]).map((p) => (pan ? solve(Hz, [0, 0, 1], p) : p));
    if (starts.length > 1 && starts[0].every((x, i) => Math.abs(x - starts[1][i]) < 1)) starts.pop(); // one way, once
    let p = starts.map((p) => solve(all, [1, up, pan], p, false)).reduce((p, q) => (cost(all, q) < cost(all, p) ? q : p));
    // Each angle then stays only where it earns its place (better()), the others solved afresh without it: the pan
    // first (at a margin of 10: four horizontals jittered by tenths fit one too often below that), and only up to 10°
    // (more is a building's side receding, not a camera off square); then the tilt (8), judged on the verticals alone
    // against their own straightening, as only verticals across the frame converging show one (a lone pole's lean, or
    // one side's, is a straightening); then the straightening (5), only where it is a lone horizon's: verticals standing
    // a quarter of the frame set it to a tenth or two (a photo turned by known angles gives them back, test-auto.js), so
    // the test, which takes a 1° turn for level, is for a horizon's waves and a hillside's ridges alone.
    // Re-solved, the pan stays within the 10° it may keep, so a later step doesn't grow it back unchecked.
    const kept = [lim[0], lim[1], 10], without = (i) => {
      const free = p.map((x, j) => j !== i && x !== 0), from = p.map((x, j) => (j === i ? 0 : x));
      return solve(all, free, free[0] ? solve(all, [1, 0, 0], from, true, kept) : from, false, kept); // straightening afresh, the rest from where they were
    };
    let q;
    // A pan past 10° is a side receding: the verticals alone then set straightening and tilt, as that side's lines
    // would pull them.
    if (p[2] && Math.abs(pose(p)[2]) > 10) p = solve(V, [1, 1, 0], [p[0], p[1], 0], false);
    else if (p[2] && !better(q = without(2), p, 10)) p = q;
    if (p[1] && !better(solve(V, [1, 0, 0]), solve(V, [1, 1, 0], [p[0], p[1], 0], false), 8, [V])) p = without(1);
    if (p[0] && !up && !better(q = without(0), p, 5)) p = q;
    const [a, v, hz] = pose(p).map((x, i) => Math.round(clamp(x, -LIMIT[i], LIMIT[i]) * 10) / 10 || 0), m = warp(W, H, a, v, hz);
    // Too few lines agree, by their shares of the frame (so an upright photo needs no more of its horizon than a wide one).
    // Past 10°, half the width of its horizontals must too: more than a hand's tilt is more often lines on a slant of
    // their own (a table's grain from above), which stand one family up and leave the other askew.
    const agree = (set) => set.reduce((n, f) => n + (Math.abs(off(m, f)) < 2 ? f.w : 0), 0);
    return agree(all) < 0.5 || (Math.abs(a) > 10 && agree(Hz) < 0.5) ? null : { a, v, hz };
  }

  // ---- Layout and drawing ---------------------------------------------------

  // Every size is a % of the photo's width (up to a 16:9 photo's, WIDEST), so a frame looks the same at any resolution.
  // The border and corners were measured on the owner's reference frames; radius is the corner's arc, smooth how far its
  // curve eases in (smoothRect). The caption is the owner's Rows (layout()).
  const K = {
    name: 3.0, foot: 2.4, cap: 0.73, // type sizes: the camera's name (JetBrains Mono 500), the rest (400); capitals are 0.73 of the size
    inset: 1.33, // a line is cut short this far in from the photo's edges (and no nearer the paper's than `gap`)
    gap: 5.2, // photo to the first line's capitals
    row: 3.9, // baseline to baseline
    side: 4.0, // the least room between a row's two sides
    end: 5.4, // last baseline to the bottom edge
    radius: 5.4,
    smooth: 0.9,
  };
  // The paper's colours, each with its ink: the camera's name in ink, the rest in muted (4.5:1 at least on its paper).
  // One family around a pair: Sky (`blue`, Pantone 5445 C, #b7c9d3 exactly) and Mist (Pantone 5523 C), as light and as
  // greyed as each other, one leaning blue and one cyan. Slate (`black`) takes the hue halfway between them
  // (216): matte near-black paper as it prints, so a dark photo keeps its edge.
  const PAPERS = {
    white: { bg: '#ffffff', ink: '#0c0c0d', muted: '#5d5d5b' },
    black: { bg: '#20282a', ink: '#eaf0f1', muted: '#979ea0' },
    blue: { bg: '#b7c9d3', ink: '#141b20', muted: '#45535c' },
    mist: { bg: '#b6cfd0', ink: '#101818', muted: '#405859' },
  };
  // The print's face: JetBrains Mono, Persian falling to Vazirmatn (as in the app, app.css).
  const MONO = '"JetBrains Mono", Vazirmatn, "SF Mono", ui-monospace, Menlo, monospace';

  // A photo wider than 16:9 (a panorama) sizes its frame and caption as a 16:9 photo of its height would, so the
  // caption never grows as tall as the photo.
  const WIDEST = 16 / 9;
  // JetBrains Mono advances every character 0.6 of its size, so a mono line's width is known without a canvas.
  const ADVANCE = 0.6;

  // The most letters each part can hold and still print whole, on its one line, at any border (Border None leaves the least
  // room). The right side's: the place, beside the camera's name, and the byline (date · credit), beside the exposure.
  // `left`: the left side's, beside the place and the byline there are, or room kept for a date.
  // d: { camera, settings, location, line }.
  function limits(d, left) {
    const room = 100 - 2 * K.gap, n = (t) => Array.from(t || '').length;
    const fits = (other, size) => Math.max(0, Math.floor((room - (other ? other + K.side : 0)) / (ADVANCE * size)));
    if (left) return { camera: fits(Math.max(16, n(d.location)) * ADVANCE * K.foot, K.name), settings: fits(Math.max(16, n(d.line)) * ADVANCE * K.foot, K.foot) };
    return { place: fits(n(d.camera) * ADVANCE * K.name, K.foot), line: fits(n(d.settings) * ADVANCE * K.foot, K.foot) };
  }

  // Words too long for their line (a paste, say) cut at their last whole word, never inside a word or an emoji: Kreuzstraße,
  // Leipzig, not Kreuzstraße, Leip. One word longer than the line is cut where the line ends.
  function wordsTo(t, max) {
    const a = Array.from(t);
    if (a.length <= max) return t;
    const head = a.slice(0, max + 1).join(''), at = head.search(/[\s,،·]+[^\s,،·]*$/);
    return at > 0 ? head.slice(0, at) : a.slice(0, max).join('');
  }

  // The logos that can stand in place of a handle's @ (Settings' Social), on a 24 × 24 box: Font Awesome Free 7's brand icons
  // (fontawesome.com, CC BY 4.0), scaled to it.
  const LOGOS = {
    instagram: 'M11.97 5.87C8.61 5.87 5.84 8.59 5.84 12C5.84 15.36 8.56 18.13 11.97 18.13C15.33 18.13 18.11 15.41 18.11 12C18.11 8.64 15.39 5.87 11.97 5.87ZM11.97 8C14.16 8 15.92 9.76 15.97 12C15.97 14.19 14.21 15.95 11.97 16C9.79 16 8.03 14.24 7.97 12C7.97 9.81 9.73 8.05 11.97 8ZM16.93 5.6C16.93 4.8 17.57 4.21 18.37 4.21C19.17 4.21 19.81 4.8 19.81 5.6C19.81 6.4 19.17 7.04 18.37 7.04C17.57 7.04 16.93 6.4 16.93 5.6ZM23.87 7.09C23.76 5.17 23.33 3.47 21.95 2.08C20.51 0.64 18.85 0.21 16.93 0.11C14.96 0 9.04 0 7.07 0.11C5.15 0.21 3.44 0.64 2.05 2.08C0.67 3.47 0.24 5.17 0.13 7.04C0.03 9.01 0.03 14.93 0.13 16.91C0.19 18.83 0.67 20.53 2.05 21.92C3.44 23.31 5.15 23.79 7.07 23.84C9.04 24 14.96 24 16.93 23.84C18.85 23.79 20.51 23.36 21.95 21.92C23.33 20.53 23.76 18.83 23.87 16.91C23.97 14.93 23.97 9.07 23.87 7.09ZM21.31 19.04C20.88 20.11 20.08 20.91 19.01 21.33C17.47 21.92 13.73 21.81 11.97 21.81C10.27 21.81 6.53 21.92 4.93 21.33C3.92 20.91 3.12 20.11 2.69 19.04C2.05 17.49 2.21 13.76 2.21 12C2.21 10.24 2.05 6.51 2.69 4.96C3.07 3.89 3.92 3.09 4.93 2.67C6.53 2.08 10.27 2.19 11.97 2.19C13.73 2.19 17.47 2.08 19.01 2.67C20.08 3.09 20.88 3.89 21.31 4.96C21.95 6.51 21.79 10.24 21.79 12C21.79 13.76 21.95 17.49 21.31 19.04Z',
    x: 'M18.89 1.15L22.59 1.15L14.56 10.33L24 22.85L16.59 22.85L10.8 15.29L4.17 22.85L0.47 22.85L9.08 13.04L0 1.15L7.57 1.15L12.83 8.09ZM17.58 20.66L19.67 20.66L6.47 3.23L4.28 3.23Z',
    unsplash: 'M22.5 10.79l0 11.71l-21 0l0 -11.71l6.61 0l0 5.85l7.77 0l0 -5.85l6.61 0zM15.89 1.5l-7.77 0l0 5.85l7.77 0l0 -5.85z',
    vsco: 'M16.76 12c0 -1.27 -.5 -2.46 -1.39 -3.36s-2.09 -1.39 -3.36 -1.39l0 0c-1.27 0 -2.47 .5 -3.36 1.39s-1.39 2.09 -1.39 3.36c0 1.27 .5 2.46 1.39 3.36c.9 .9 2.09 1.39 3.36 1.39l0 0c1.27 0 2.47 -.5 3.36 -1.39c.9 -.9 1.39 -2.09 1.39 -3.36zM8.26 22.6c1.08 .38 2.2 .59 3.36 .63l0 -2.77c-.8 -.03 -1.57 -.18 -2.3 -.42l-1.06 2.56zm6.42 -2.56c-.73 .24 -1.5 .38 -2.3 .42l0 2.77c1.15 -.04 2.28 -.25 3.36 -.63l-1.06 -2.56zM4.34 20.21c.95 .89 2.03 1.59 3.22 2.11l1.05 -2.55c-.86 -.37 -1.65 -.88 -2.33 -1.5L4.34 20.21zm13.4 -1.94c-.68 .62 -1.47 1.12 -2.33 1.5l1.05 2.55c1.19 -.52 2.27 -1.22 3.22 -2.11l-1.94 -1.94zM6.82 17.73c.64 .57 1.36 1.03 2.15 1.36c.84 .36 1.74 .56 2.66 .6l0 -2.19c-1.24 -.08 -2.36 -.58 -3.24 -1.34l-1.57 1.57zm8.81 -1.57c-.88 .76 -2 1.26 -3.24 1.34l0 2.19c.92 -.04 1.81 -.25 2.66 -.6c.79 -.33 1.51 -.79 2.15 -1.36l-1.57 -1.57zM1.8 16.72c.5 1.09 1.17 2.08 1.99 2.96l1.94 -1.94c-.58 -.63 -1.07 -1.34 -1.45 -2.12L1.8 16.72zm17.92 -1.1c-.38 .78 -.87 1.5 -1.45 2.12l1.94 1.94c.82 -.88 1.49 -1.87 1.99 -2.96l-2.48 -1.1zm-15.52 -3.23c.05 .88 .25 1.74 .6 2.55c.35 .83 .84 1.59 1.46 2.26l1.57 -1.57c-.77 -.88 -1.26 -2.01 -1.35 -3.24l-2.29 0zm13.3 0c-.08 1.24 -.58 2.36 -1.35 3.24l1.57 1.57c.61 -.67 1.11 -1.42 1.46 -2.26c.34 -.82 .54 -1.67 .6 -2.55l-2.28 0zm-16.74 0c.04 1.25 .29 2.47 .73 3.63L3.98 14.92c-.3 -.8 -.48 -1.65 -.53 -2.53l-2.68 0zm19.79 0c-.05 .89 -.23 1.74 -.53 2.53l2.47 1.1c.45 -1.16 .69 -2.38 .73 -3.63l-2.68 0zM1.5 7.99c-.45 1.16 -.69 2.38 -.73 3.63l2.68 0c.05 -.89 .23 -1.74 .53 -2.53L1.5 7.99zm4.77 -1.18c-.61 .67 -1.11 1.42 -1.46 2.26c-.34 .82 -.54 1.67 -.6 2.55l2.29 0c.08 -1.24 .58 -2.36 1.35 -3.24l-1.57 -1.57zm9.9 1.57c.77 .88 1.26 2.01 1.35 3.24l2.28 0c-.05 -.88 -.25 -1.74 -.6 -2.55c-.35 -.83 -.84 -1.59 -1.46 -2.26l-1.57 1.57zm3.86 .71c.3 .8 .48 1.65 .53 2.53l2.68 0c-.04 -1.25 -.29 -2.47 -.73 -3.63l-2.47 1.1zM3.8 4.33C2.97 5.2 2.31 6.2 1.8 7.28l2.48 1.1c.38 -.78 .87 -1.5 1.45 -2.12L3.8 4.33zm14.48 1.94c.58 .63 1.07 1.34 1.45 2.12l2.48 -1.1c-.5 -1.09 -1.17 -2.08 -1.99 -2.96L18.28 6.27zM11.62 4.3c-.92 .04 -1.81 .25 -2.66 .6c-.79 .33 -1.51 .79 -2.15 1.36l1.57 1.57c.88 -.76 2 -1.26 3.24 -1.34l0 -2.19zm.76 2.19c1.24 .08 2.36 .58 3.24 1.34l1.57 -1.57c-.64 -.57 -1.36 -1.03 -2.15 -1.36c-.84 -.36 -1.74 -.56 -2.66 -.6l0 2.19zM7.56 1.68c-1.19 .52 -2.27 1.22 -3.22 2.11l1.94 1.94c.69 -.62 1.47 -1.12 2.33 -1.5L7.56 1.68zM15.4 4.23c.86 .37 1.65 .88 2.33 1.5l1.94 -1.94c-.95 -.89 -2.03 -1.59 -3.22 -2.11L15.4 4.23zM11.62 .77c-1.15 .04 -2.28 .25 -3.36 .63l1.06 2.56c.73 -.24 1.5 -.38 2.3 -.42l0 -2.77zm.76 2.77c.8 .03 1.57 .18 2.3 .42l1.06 -2.56c-1.08 -.38 -2.2 -.59 -3.36 -.63l0 2.77zM24.01 12.38l-.01 0C23.8 18.7 18.71 23.8 12.39 24l0 0l-.76 0l0 0C5.3 23.8 .21 18.7 .01 12.38l-.01 0l0 -.76l.01 0C.21 5.3 5.3 .2 11.62 0l0 0l.76 0l0 0C18.71 .2 23.8 5.3 24 11.62l.01 0l0 .76z',
  };
  // The byline as its line: with a logo ({ name, handle }), the handle's @ gives way to two letters' room, where draw() puts it
  // (`logo`, at: the letters before it). None where the handle isn't in it, or in a line written right to left.
  function byline(text, logo) {
    const at = logo ? (' ' + text + ' ').indexOf(' ' + logo.handle + ' ') : -1;
    if (at < 0 || RTL.test(text)) return { kind: 'foot', text };
    return { kind: 'foot', text: text.slice(0, at) + '  ' + text.slice(at + 1), logo: { name: logo.name, at } };
  }

  // Two rows at most, each a left and a right side (`row`, dropped once placed).
  function rowsOf(d, room, u) {
    const wide = (ln) => Array.from(ln.text).length * ADVANCE * K[ln.kind] * u, gap = K.side * u;
    const alone = !d.camera && !d.settings, lines = [];
    [[d.camera && { kind: 'name', text: d.camera }, d.location && { kind: 'foot', text: d.location }],
      [d.settings && { kind: 'foot', text: d.settings }, d.line && byline(d.line, d.logo)]]
      .filter(([l, r]) => l || r)
      .forEach(([l, r], row) => {
        [[l, 'left'], [r, alone ? 'left' : 'right']].forEach(([ln, align]) => { if (ln) lines.push(Object.assign(ln, { align, row, max: room })); });
        // Two sides too wide for their row (a camera's name no limit holds): the shorter keeps its width, up to half.
        if (l && r && wide(l) + gap + wide(r) > room) {
          const half = (room - gap) / 2;
          if (wide(l) <= half) r.max = room - gap - wide(l);
          else if (wide(r) <= half) l.max = room - gap - wide(r);
          else l.max = r.max = half;
        }
      });
    return lines;
  }

  // d: { camera, settings, location, line, logo }; empty strings are hidden and leave no gap. Each line comes out as
  // { kind, text, y, x, align, max }: its type (K[kind]), its baseline and edge, and its widest.
  // Every line stays one line: the app keeps the typed ones within limits() above.
  // The caption is the owner's Rows (P): all mono, two rows on the line's edges: the camera's name (500, larger, in ink)
  // and the place, then the exposure and the byline (400, muted). A side missing leaves its place empty, a row with
  // nothing goes, and with no camera details the right side starts at the left edge.
  // fit: [w, h], an Instagram shape. The paper grows to exactly that shape, the print centred on it.
  function layout(crop, border, d, radius = K.radius, fit = null) {
    const u = Math.min(crop.w, crop.h * WIDEST) / 100;
    const b = Math.round(border * u);
    // Lines stop 1.33% inside the photo's edges, and never nearer the paper's edge than the photo's gap to the first line.
    const inset = Math.max(b + Math.round(K.inset * u), Math.round(K.gap * u));
    const pw = crop.w + 2 * b, room = pw - 2 * inset;
    const lines = rowsOf(d, room, u);
    let y = b + crop.h + K.gap * u;
    lines.forEach((ln, i) => {
      // A row's lines share a baseline: the first row's under the capitals of its largest type.
      if (!i) y += K.cap * Math.max(...lines.filter((l) => !l.row).map((l) => K[l.kind])) * u;
      else if (ln.row !== lines[i - 1].row) y += K.row * u;
      ln.y = Math.round(y);
      ln.x = ln.align === 'left' ? inset : pw - inset;
    });
    lines.forEach((ln) => delete ln.row);
    const ph = lines.length ? Math.round(y + K.end * u) : crop.h + 2 * b;
    // The smallest whole multiple of the shape that holds the print, so the ratio is exact and never taller than asked.
    const n = fit ? Math.max(Math.ceil(pw / fit[0]), Math.ceil(ph / fit[1])) : 0;
    const W = fit ? fit[0] * n : pw, H = fit ? fit[1] * n : ph;
    return { W, H, ox: (W - pw) >> 1, oy: (H - ph) >> 1, pw, ph, b, u, inset, r: b ? radius * u : 0, crop, lines };
  }

  // A line written right to left (its first letter Persian, Arabic or Hebrew, as Unicode decides), so its punctuation
  // lands where its reader expects.
  const RTL = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u;

  // A rectangle with smooth corners, as iOS draws its own (Figma's corner smoothing): each corner eases off its edges
  // (1 + s)·r before the corner on a Bézier, into a short arc of radius r, and out again the same way. The owner's
  // reference corner fits s = 0.9 at its measured radius, four times closer than a circle (s = 0). Corners that would
  // overlap give up smoothing first, then radius.
  const rad = (deg) => (deg * Math.PI) / 180;
  function smoothRect(ctx, x, y, w, h, r, s) {
    r = Math.min(r, w / 2, h / 2);
    if (!(r > 0)) { ctx.rect(x, y, w, h); return; }
    const p = Math.min((1 + s) * r, w / 2, h / 2);
    s = p / r - 1;
    const arc = 90 * (1 - s), half = (90 - arc) / 2; // the arc's sweep, and what each easing takes of the 90°
    const len = Math.sin(rad(arc / 2)) * r * Math.SQRT2;
    const c = r * Math.tan(rad(half / 2)) * Math.cos(rad(45 * s)), d = c * Math.tan(rad(45 * s));
    const b = (p - len - c - d) / 3, a = 2 * b;
    ctx.moveTo(x + w / 2, y);
    // Each corner drawn as the top right one, turned a quarter clockwise per corner.
    [[x + w, y], [x + w, y + h], [x, y + h], [x, y]].forEach(([cx, cy], i) => {
      const at = (dx, dy) => { for (let k = 0; k < i; k++) [dx, dy] = [-dy, dx]; return [cx + dx, cy + dy]; };
      ctx.lineTo(...at(-p, 0));
      ctx.bezierCurveTo(...at(-p + a, 0), ...at(-p + a + b, 0), ...at(-p + a + b + c, d));
      ctx.arc(...at(-r, r), r, rad(-90 + half + 90 * i), rad(-half + 90 * i));
      ctx.bezierCurveTo(...at(0, p - a - b), ...at(0, p - a), ...at(0, p));
    });
    ctx.closePath();
  }

  function fit(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    const chars = Array.from(text); // whole characters, so an emoji is never cut in half
    while (chars.length && ctx.measureText(chars.join('') + '…').width > maxW) chars.pop();
    return chars.length ? chars.join('').trimEnd() + '…' : '';
  }

  // The photo's part under rect, a rect of the turned photo, ctx at its pixels.
  function plain(ctx, src, sf, rect, m) {
    const s = unturn(rect, m);
    ctx.transform(...m);
    ctx.drawImage(src, s.x * sf, s.y * sf, s.w * sf, s.h * sf, s.x, s.y, s.w, s.h);
  }

  // src may be a downscaled copy of the photo; sf = src width / photo width. Export uses sf = 1, a 1:1 pixel copy.
  // m: the photo turned or mirrored (turn() above); L.crop is a rect of the turned photo. paint, when given, draws the
  // photo instead (a warped export's tiles, a blurred one's rows), ctx then at the turned photo's pixels. bw: a BW tone, the photo in black and
  // white; grain: grainFor()'s, over it. glow: { maps (diffusion()'s, halation()'s), W, H (the turned photo's size) }, under both.
  // shortcut: a see-through PNG's paper is toned with the photo (Hard turns Sky white); draw the photo on its own layer first if one ever shows it.
  function draw(ctx, src, sf, L, paper, m = UPRIGHT, paint = null, grain = null, bw = null, glow = null) {
    const c = PAPERS[paper] || PAPERS.white;
    const { crop, b, u } = L;
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, L.W, L.H);
    ctx.save();
    ctx.translate(L.ox, L.oy); // the print on its sheet
    // The photo's clip, and ctx at its pixels (the turned photo's).
    const onPhoto = () => { ctx.beginPath(); smoothRect(ctx, b, b, crop.w, crop.h, L.r, K.smooth); ctx.clip(); ctx.translate(b - crop.x, b - crop.y); };
    ctx.save();
    onPhoto();
    ctx.save();
    if (paint) paint(ctx, crop);
    else plain(ctx, src, sf, crop, m); // turns ctx
    ctx.restore();
    if (glow) { // each whole map, clipped: cut to each strip it would be stretched anew, and show the joins
      ctx.globalCompositeOperation = 'screen';
      for (const map of glow.maps) ctx.drawImage(map, 0, 0, glow.W, glow.H);
    }
    ctx.restore();
    if (bw) bwOver(ctx, crop, bw, onPhoto, c.bg);
    if (grain) grainOver(ctx, crop, grain, onPhoto);
    ctx.textBaseline = 'alphabetic';
    L.lines.forEach((ln) => {
      const name = ln.kind === 'name';
      ctx.fillStyle = name ? c.ink : c.muted;
      ctx.font = (name ? 500 : 400) + ' ' + K[ln.kind] * u + 'px ' + MONO;
      ctx.textAlign = ln.align;
      const t = fit(ctx, ln.text, ln.max);
      ctx.direction = RTL.test(t) ? 'rtl' : 'ltr';
      ctx.fillText(t, ln.x, ln.y);
      if (ln.logo && t === ln.text) { // as tall as the type, centred on its capitals
        const size = 0.95 * K[ln.kind] * u, w = (s) => ctx.measureText(s).width;
        ctx.save();
        ctx.translate(ln.x - (ln.align === 'right' ? w(t) : 0) + w(t.slice(0, ln.logo.at)), ln.y - (K.cap * K[ln.kind] * u + size) / 2);
        ctx.scale(size / 24, size / 24);
        ctx.fill(new Path2D(LOGOS[ln.logo.name]));
        ctx.restore();
      }
    });
    ctx.restore();
  }

  // Working layers, kept for each canvas drawn on (the preview, each tile, an export's strip), so each keeps its size
  // from frame to frame: grain's two (0, the weight; 1, the noise) and black and white's (2), each made at first use,
  // read back (in memory) as its canvas is.
  const layers = new WeakMap();
  const layer = (ctx, i) => {
    const all = layers.get(ctx.canvas) || layers.set(ctx.canvas, []).get(ctx.canvas);
    return all[i] = all[i] || document.createElement('canvas').getContext('2d', { willReadFrequently: !!(ctx.getContextAttributes && ctx.getContextAttributes().willReadFrequently) });
  };
  const sized = (c, w, h) => {
    if (c.canvas.width !== w || c.canvas.height !== h) { c.canvas.width = w; c.canvas.height = h; } // else as left: every step covers it
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    return c;
  };
  const op = (c, mode, paint) => { c.globalCompositeOperation = mode; paint(); };
  const fill = (c, mode, style) => op(c, mode, () => { c.fillStyle = style; c.fillRect(0, 0, c.canvas.width, c.canvas.height); });

  // ---- Motion blur ------------------------------------------------------------

  // The photo as a camera swept level through the exposure takes it: each pixel the mean of its row's over a length, in
  // light, not in the file's gamma (bright lamps streak bright). Fitted to the owner's reference against its own original
  // (Berlin Cathedral, December 2026): a plain box 44px long at 1170px wide in light is within a level of it, 9 off in
  // gamma. Medium is that one, a share of the photo's longer side, so a turn or a crop keeps it; Light is about a
  // quarter (at half, None to Light was the largest change of the three, by mean difference), Heavy twice. Theirs trails
  // to one side; ours is centred, so a step up doesn't slide the photo in its frame.
  const BLUR = { light: 0.01, medium: 0.038, heavy: 0.076 };
  // How far the blur reaches to each side for the step chosen, in the photo's pixels (pic: its turned size); 0 for None.
  const blurFor = (step, pic) => (BLUR[step] ? Math.round(BLUR[step] * Math.max(pic.W, pic.H) / 2) : 0);
  let light = null; // sRGB's curve (P3's too), each way in 16 bits: [a level's light, a light's level]
  // RGBA rows blurred in place, reach pixels to each side. Past the photo's edge there is nothing, so the mean there takes
  // what is left, as at a straightened photo's empty corners: each pixel weighs by its alpha, and keeps its own.
  // shortcut: so a see-through PNG's shape stays sharp; blur the alpha too if one ever shows it.
  // keep (RGBA too, its red): how much of each pixel stays sharp, the subject's. The mean leaves that much of it out, so a
  // subject's colours don't streak into the background around it, and the pixel itself keeps that much of its own.
  // moves: the subject is what blurs, and the rest stays sharp: its mean is the subject's alone, and it trails over the
  // background past its outline, as thick as the share of the length it fills there, as a thing that moved does.
  function streak(px, w, h, reach, keep = null, moves = false) {
    if (!light) {
      const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), gam = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
      light = [Float64Array.from({ length: 256 }, (_, i) => Math.round(lin(i / 255) * 65535)), Uint8Array.from({ length: 65536 }, (_, i) => Math.round(gam(i / 65535) * 255))];
    }
    const [up, down] = light, row = new Float64Array(4 * w); // a row's light, times its alpha
    for (let y = 0; y < h; y++) {
      const o = 4 * w * y;
      for (let i = 0; i < 4 * w; i += 4) {
        const a = row[i + 3] = px[o + i + 3] * (!keep ? 255 : moves ? keep[o + i] : 255 - keep[o + i]);
        row[i] = up[px[o + i]] * a; row[i + 1] = up[px[o + i + 1]] * a; row[i + 2] = up[px[o + i + 2]] * a;
      }
      let r = 0, g = 0, b = 0, a = 0; // the window's sums: whole numbers, so nothing drifts along a row
      for (let x = -reach; x < w; x++) {
        const next = 4 * (x + reach), last = 4 * (x - reach - 1), i = o + 4 * x;
        if (next < 4 * w) { r += row[next]; g += row[next + 1]; b += row[next + 2]; a += row[next + 3]; }
        if (last >= 0) { r -= row[last]; g -= row[last + 1]; b -= row[last + 2]; a -= row[last + 3]; }
        if (x < 0 || !px[i + 3] || !a) continue; // nothing there, or nothing around that blurs
        const k = !keep ? 0 : moves ? 1 - Math.max(keep[i] / 255, a / (65025 * (2 * reach + 1))) : keep[i] / 255; // 65025: 255 twice, solid and all subject
        px[i] = down[(r / a + 0.5) | 0] * (1 - k) + px[i] * k;
        px[i + 1] = down[(g / a + 0.5) | 0] * (1 - k) + px[i + 1] * k;
        px[i + 2] = down[(b / a + 0.5) | 0] * (1 - k) + px[i + 2] * k;
      }
    }
  }
  // Everything on ctx's canvas blurred, its pixels read and put back in its own colour space. kept: a ctx as large, white
  // where the subject is, or null; moves, as streak's.
  function streakAll(ctx, colorSpace, reach, kept = null, moves = false) {
    const { width, height } = ctx.canvas, d = ctx.getImageData(0, 0, width, height, { colorSpace });
    streak(d.data, width, height, reach, kept && kept.getImageData(0, 0, width, height, { colorSpace }).data, moves);
    ctx.putImageData(d, 0, 0);
  }
  // draw()'s painter for a blurred export: the part of the crop on ctx's canvas (a strip's rows), painted by `paint` on
  // sc's canvas with what the blur reaches beside it, slices and crops included, then blurred and laid down. keep, on kc's
  // canvas, paints the same part of the subject's mask, or is null; moves, as streak's.
  const blurred = (paint, pic, reach, sc, colorSpace, keep, kc, moves) => (ctx, crop) => {
    const { x0, x1, y0, y1 } = onCanvas(ctx, crop), a0 = Math.max(0, x0 - reach), a1 = Math.min(pic.W, x1 + reach);
    if (x1 <= x0 || y1 <= y0) return; // a strip of paper alone
    const on = (c, by) => {
      c.canvas.width = a1 - a0; c.canvas.height = y1 - y0; // cleared too
      c.translate(-a0, -y0);
      by(c, { x: a0, y: y0, w: a1 - a0, h: y1 - y0 });
      return c;
    };
    streakAll(on(sc, paint), colorSpace, reach, keep && on(kc, keep), moves);
    ctx.drawImage(sc.canvas, x0 - a0, 0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  };

  // ---- Highlight diffusion ----------------------------------------------------

  // A diffusion filter over the lens, as Ricoh's HDF: bright areas glow into what is around them, the rest keeps its look.
  // Fitted to Ricoh's own HDF off and on pair (a sunlit floor, 460px wide, the two aligned; December 2026): the photo's
  // highlights (each channel to the fifth, so a midtone gives next to nothing; up to six times that where a pixel nears
  // the photo's white, as the light there was brighter than the file can say), blurred to a close halo and a wide veil, each a
  // share of the photo's longer side (its sigma), laid on by screen, the photo itself unchanged. Within 8 levels RMS of
  // the pair (10.9 with the exposure alone matched; the hand moved between the two). A lamp at night is further past
  // the limit than a sunlit floor, which no daylight pair can show: a photo darker than the pair (a mean of 0.5) counts
  // its burnt-out pixels brighter in proportion, up to three times, set by eye on the owner's photos. Light is Ricoh's
  // filter; Medium is two of them, one over the other, and Heavy four, as one is subtle.
  const HDF = { light: 1, medium: 2, heavy: 4 };
  const GLOW = { near: { sigma: 0.0087, amount: 0.153 }, far: { sigma: 0.139, amount: 0.053 } };
  // How burnt out each of the n RGBA pixels is, 0 to 1 at the photo's own white (which its brightest 0.2% reach: an edit
  // often sets it short of 255), and how much brighter than a sunlit floor's such light counts (night, above).
  function highlights(px, n) {
    const near = new Float32Array(n), levels = new Uint32Array(256);
    let light = 0, all = 0; // the photo's mean luminance, by alpha
    for (let i = 0; i < 4 * n; i += 4) {
      const a = px[i + 3] / 255, y = (0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]) / 255;
      light += a * y; all += a;
      near[i / 4] = (y + Math.max(px[i], px[i + 1], px[i + 2]) / 255) / 2;
      if (a) levels[Math.round(near[i / 4] * 255)]++;
    }
    let top = 255;
    for (let over = levels[255]; over < 0.002 * n && top > 204; over += levels[top]) top--;
    for (let i = 0; i < n; i++) near[i] = Math.min(1, Math.max(0, (near[i] - top / 255) / 0.085 + 1));
    return { near, night: Math.min(3, Math.max(1, 0.5 * all / (light || 1))) };
  }
  // value (of each pixel, by its place in px) spread over w × h pixels, sigma a share of the longer side: three boxes each
  // way, a bell, near enough. Past the photo's edge there is nothing, so near it the caller divides by the spread alpha.
  function spread(value, w, h, sigma) {
    const n = w * h, a = new Float32Array(n), b = new Float32Array(n);
    const r = Math.max(1, Math.round((Math.sqrt(4 * (sigma * Math.max(w, h)) ** 2 + 1) - 1) / 2)); // a box's reach
    const across = (from, to) => {
      for (let o = 0; o < n; o += w) {
        let s = 0;
        for (let i = -r; i < w; i++) {
          if (i + r < w) s += from[o + i + r];
          if (i - r - 1 >= 0) s -= from[o + i - r - 1];
          if (i >= 0) to[o + i] = s / (2 * r + 1);
        }
      }
    };
    // Every column's sum at once, a row at a time: a column at a time jumps through memory, slow on a map as large as Halation's.
    const down = (from, to) => {
      const s = new Float64Array(w);
      for (let y = -r; y < h; y++) {
        const next = (y + r) * w, last = (y - r - 1) * w, o = y * w;
        if (y + r < h) for (let x = 0; x < w; x++) s[x] += from[next + x];
        if (last >= 0) for (let x = 0; x < w; x++) s[x] -= from[last + x];
        if (y >= 0) for (let x = 0; x < w; x++) to[o + x] = s[x] / (2 * r + 1);
      }
    };
    for (let i = 0; i < n; i++) a[i] = value(4 * i);
    for (let k = 0; k < 3; k++) {
      across(a, b);
      down(b, a);
    }
    return a;
  }
  // The light that many filters spread, from w × h RGBA pixels of the whole photo: the same size, opaque, to screen over it.
  function glowOf(px, w, h, filters) {
    const n = w * h, out = new Uint8ClampedArray(4 * n), sum = new Float32Array(3 * n), { near, night } = highlights(px, n);
    const pow = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 5);
    for (const { sigma, amount } of [GLOW.near, GLOW.far]) {
      const there = spread((i) => px[i + 3] / 255, w, h, sigma);
      for (let c = 0; c < 3; c++) {
        const a = spread((i) => pow[px[i + c]] * (1 + 5 * night * near[i / 4]) * px[i + 3] / 255, w, h, sigma);
        for (let i = 0; i < n; i++) if (there[i] > 1e-4) sum[3 * i + c] += amount * a[i] / there[i];
      }
    }
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) out[4 * i + c] = 255 * (1 - (1 - Math.min(1, sum[3 * i + c])) ** filters);
      out[4 * i + 3] = 255;
    }
    return out;
  }
  // A map of src (the turned photo, W × H or a copy of it), made on cv by of(px, w, h, step) from a copy `side` px long.
  // Smooth, so a small copy does for any size of print.
  function mapped(cv, src, W, H, colorSpace, side, of, step) {
    const k = side / Math.max(W, H);
    cv.width = Math.max(1, Math.round(W * k)); cv.height = Math.max(1, Math.round(H * k));
    const c = cv.getContext('2d', { colorSpace });
    c.imageSmoothingQuality = 'medium'; // else a small lamp falls between the pixels
    c.drawImage(src, 0, 0, cv.width, cv.height);
    const d = c.getImageData(0, 0, cv.width, cv.height, { colorSpace });
    d.data.set(of(d.data, cv.width, cv.height, step));
    c.putImageData(d, 0, 0);
  }
  const diffusion = (cv, src, W, H, colorSpace, filters) => mapped(cv, src, W, H, colorSpace, 480, glowOf, filters);

  // ---- Halation ---------------------------------------------------------------

  // Film's halation, as on a stock without its anti-halation layer: light bright enough to pass through the film comes back
  // off its base into the red layer, the deepest, and where it is strongest into the green one too. So a burnt-out light
  // wears a close ring, orange against it and red farther out, whatever its own colour; light with no red in it gives
  // none, nor does anything short of burnt out, and a burnt-out pixel itself keeps its colour (a white sky stays white).
  // It shows on the dark side of an edge: what lands on a pixel fades with that pixel's own brightness, by (1 − Y²)², as
  // film near its limit takes little more (unfaded, it turned a bright sky pink), and still rings a lamp on a lit wall.
  // By eye, no reference yet (December 2026): the ring's spread, a share of the photo's longer side, and how much of the light
  // each layer takes. Each step is twice the last.
  const HALATION = { light: 1.2, medium: 2.4, heavy: 4.8 };
  const RING = { sigma: 0.006, layers: [1, 0.15, 0.02] };
  function halationOf(px, w, h, amount) {
    const n = w * h, out = new Uint8ClampedArray(4 * n), { near, night } = highlights(px, n);
    const there = spread((i) => px[i + 3] / 255, w, h, RING.sigma);
    const back = spread((i) => px[i] * near[i / 4] * px[i + 3] / 65025, w, h, RING.sigma);
    for (let i = 0; i < n; i++) {
      const e = there[i] > 1e-4 ? amount * night * back[i] / there[i] : 0;
      const y = (0.3 * px[4 * i] + 0.59 * px[4 * i + 1] + 0.11 * px[4 * i + 2]) / 255, room = (1 - near[i]) * (1 - y * y) ** 2;
      for (let c = 0; c < 3; c++) out[4 * i + c] = 255 * room * (1 - Math.exp(-e * RING.layers[c])); // film's own shoulder
      out[4 * i + 3] = 255;
    }
    return out;
  }
  const halation = (cv, src, W, H, colorSpace, amount) => mapped(cv, src, W, H, colorSpace, 1024, halationOf, amount); // finer: the ring is close

  // ---- Black and white --------------------------------------------------------

  // The photo in black and white, as the owner's references have it (three photos of Prague, December 2026): neutral
  // grey, the sky white, the shadows black, the midtones lifted, so the facades read grey with all their grit. Its
  // luminance (canvas's own, 0.3 R + 0.59 G + 0.11 B), stretched from black to white (each a share of 1), then lifted:
  // x + lift·x(1 − x), screen of the tone on itself, as strong as lift. Hard was fitted to one reference against its
  // colour original, on its smooth areas (the two were never drawn from the same pixels, so texture can't be matched;
  // its strength, at every scale, is the curve's own, within 5%): black 0.112, white 0.774, lift 0.74, 15 levels RMS,
  // and the reference's percentiles (5th to 90th: 1, 9, 52, 138, 254, 254) come out 0, 11, 50, 128, 255, 255. Soft
  // is half of it.
  const BW = { soft: { black: 0.056, white: 0.887, lift: 0.37 }, hard: { black: 0.112, white: 0.774, lift: 0.74 } };
  // The tone for a luminance y (0 to 1), as bwOver() draws it (it in 8 bits, within a level or two).
  const bwTone = (bw, y) => {
    const x = Math.min(1, Math.max(0, (y - bw.black) / (bw.white - bw.black)));
    return x + bw.lift * x * (1 - x);
  };
  // The photo on ctx in black and white, by canvas's own blending, so a preview redraws as fast while a finger moves
  // it. onPhoto sets ctx's clip and moves it to the photo's pixels, where rect is the photo (ctx is scaled and moved
  // there, never turned). Every pixel the photo touches is copied onto a layer: grey, then its luminosity; less black
  // (inverted, black added, inverted back: canvas has no subtract), times 1 / (white − black) (added to itself), then
  // lifted (screen on itself). The paper (under) is laid again where the layer goes, so the photo's antialiased edge,
  // half paper and half colour, keeps none of its colour, and the layer is drawn back through the clip, so the paper
  // keeps its own. With nothing under it (the crop view's photo, alone on its canvas), the layer goes
  // atop the photo: each pixel takes its grey and keeps its alpha, so a warped photo's empty corners stay empty.
  function bwOver(ctx, rect, bw, onPhoto, under = null) {
    ctx.save();
    onPhoto();
    const t = ctx.getTransform();
    ctx.restore();
    const cv = ctx.canvas, x0 = Math.max(0, Math.floor(t.a * rect.x + t.e)), x1 = Math.min(cv.width, Math.ceil(t.a * (rect.x + rect.w) + t.e));
    const y0 = Math.max(0, Math.floor(t.d * rect.y + t.f)), y1 = Math.min(cv.height, Math.ceil(t.d * (rect.y + rect.h) + t.f));
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) return;
    const c = sized(layer(ctx, 2), w, h), grey = (v) => { const g = Math.round(v * 255); return 'rgb(' + g + ',' + g + ',' + g + ')'; };
    fill(c, 'copy', '#808080');
    op(c, 'luminosity', () => c.drawImage(cv, x0, y0, w, h, 0, 0, w, h));
    fill(c, 'difference', '#fff');
    fill(c, 'lighter', grey(bw.black));
    fill(c, 'difference', '#fff');
    c.globalAlpha = 1 / (bw.white - bw.black) - 1; // under 1: added once
    op(c, 'lighter', () => c.drawImage(c.canvas, 0, 0));
    c.globalAlpha = bw.lift;
    op(c, 'screen', () => c.drawImage(c.canvas, 0, 0));
    c.globalAlpha = 1;
    ctx.save();
    if (under) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = under;
      ctx.fillRect(x0, y0, w, h);
      ctx.restore();
      ctx.save();
      onPhoto();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = under ? 'source-over' : 'source-atop';
    ctx.drawImage(c.canvas, x0, y0);
    ctx.restore();
  }

  // ---- Grain ------------------------------------------------------------------

  // Film's grain, over the photo alone (the paper and its caption stay clean), as the owner's reference has it (a GR III
  // photo, December 2026): grey (the same in red, green and blue), added, strongest in the midtones (grainOver()), crisp
  // at its size. One step sets both, as a faster film is grainier and coarser (the owner's ask for one control, December
  // 2026). amount: how strong, the noise's standard deviation in 255ths of 64; size: a texel of the tile as a % of the
  // photo's width (u, as the frame's sizes), so the grain looks the same at any resolution. Medium is the reference's:
  // about 17 levels in the midtones of a 6000px photo seen 2000px wide, its specks a pixel across there.
  const GRAIN = { light: { amount: 0.32, size: 0.015 }, medium: { amount: 0.46, size: 0.02 }, heavy: { amount: 0.6, size: 0.03 } };
  // draw()'s grain for the step chosen, in the photo's pixels, or null (None).
  const grainFor = (step, u) => (GRAIN[step] ? { size: GRAIN[step].size * u, amount: GRAIN[step].amount } : null);
  const NOISE = 512; // the tile's side, in texels
  // The tile's noise: n × n values, mean 0 and standard deviation 1, the same every time (a seeded generator) and seamless.
  // Laplacian, its tails a little heavier than a bell's (the reference's stray specks), blurred by [1 2 1] each way across
  // the wrapped edges: crisp, but round, so it shows no grid when a texel spans pixels.
  function grainNoise(n = NOISE, seed = 1) {
    let s = seed >>> 0;
    const rnd = () => { // mulberry32
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), s | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let a = Float64Array.from({ length: n * n }, () => Math.log(1 - rnd()) * (rnd() < 0.5 ? -1 : 1));
    const at = (x, y) => ((y + n) % n) * n + (x + n) % n;
    for (const across of [true, false]) {
      const b = new Float64Array(n * n);
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) b[y * n + x] = a[y * n + x] / 2 + (across ? a[at(x - 1, y)] + a[at(x + 1, y)] : a[at(x, y - 1)] + a[at(x, y + 1)]) / 4;
      }
      a = b;
    }
    const mean = a.reduce((m, v) => m + v, 0) / a.length, sd = Math.sqrt(a.reduce((m, v) => m + (v - mean) ** 2, 0) / a.length);
    return Float32Array.from(a, (v) => (v - mean) / sd);
  }
  // The grain added to the photo on ctx (draw()'s, onPhoto its clip), all by canvas's own blending, with no pixels read
  // back. Its strength follows the photo's luminance Y as the reference's does, 4Y(1 − Y): full in the midtones, a
  // third in deep shadows, three quarters in a light sky, none at black and white. That weight is a grey layer the
  // photo's size (`w`): the photo's luminosity on grey, then 1 − (2Y − 1)², which needs only difference, add and
  // multiply. The noise, times the amount, is multiplied by it on a second layer (`g`), the noise's positive part added
  // to the photo ('lighter'), then its negative part added to the photo inverted ('difference' with white, exact) and
  // the photo inverted back: canvas has no subtract. Only whole pixels inside the photo take part: an edge pixel half
  // paper, inverted twice through an antialiased clip, would come back grey. Grain finer than half a canvas pixel (a
  // preview) is drawn at half of one, weaker by as much as it was enlarged, as an export looks at that size: at a whole
  // pixel the tile's own blur made it coarser than the export. The tile is laid twice, the second turned a radian, each
  // at 1/√2 of the amount: alone, its brightest specks showed repeating.
  let noiseTiles = null; // the noise's positive part and its negative part, as grey tiles (64 levels a standard deviation)
  function grainOver(ctx, crop, g, onPhoto) {
    if (!noiseTiles) {
      const z = grainNoise();
      noiseTiles = [1, -1].map((sign) => {
        const c = document.createElement('canvas'), d = new ImageData(NOISE, NOISE);
        c.width = c.height = NOISE;
        z.forEach((v, i) => { d.data[4 * i] = d.data[4 * i + 1] = d.data[4 * i + 2] = Math.max(0, sign * v) * 64; d.data[4 * i + 3] = 255; });
        c.getContext('2d').putImageData(d, 0, 0);
        return c;
      });
    }
    ctx.save();
    onPhoto();
    const t = ctx.getTransform(), s = Math.hypot(t.a, t.b), px = Math.max(g.size, 0.5 / s); // s: canvas px per photo px
    ctx.restore();
    // The whole pixels inside the photo (ctx is scaled and moved here, never turned).
    const cv = ctx.canvas, x0 = Math.max(0, Math.ceil(t.a * crop.x + t.e)), x1 = Math.min(cv.width, Math.floor(t.a * (crop.x + crop.w) + t.e));
    const y0 = Math.max(0, Math.ceil(t.d * crop.y + t.f)), y1 = Math.min(cv.height, Math.floor(t.d * (crop.y + crop.h) + t.f));
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) return;
    const [wc, gc] = [0, 1].map((i) => sized(layer(ctx, i), w, h));
    // The weight, 4Y(1 − Y) = 1 − (2Y − 1)².
    fill(wc, 'copy', '#808080');
    op(wc, 'luminosity', () => wc.drawImage(cv, x0, y0, w, h, 0, 0, w, h));
    fill(wc, 'difference', '#808080');
    op(wc, 'lighter', () => wc.drawImage(wc.canvas, 0, 0));
    op(wc, 'multiply', () => wc.drawImage(wc.canvas, 0, 0));
    fill(wc, 'difference', '#fff');
    const invert = () => {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'difference';
      fill(gc, 'copy', '#fff'); // drawn, not filled: with a multisampled canvas a fill left the photo's outer pixels half inverted
      ctx.drawImage(gc.canvas, x0, y0);
      ctx.restore();
    };
    const add = (tile) => {
      fill(gc, 'copy', '#000');
      gc.setTransform(t.a, t.b, t.c, t.d, t.e - x0, t.f - y0); // the photo's pixels, as on ctx
      gc.globalAlpha = g.amount * g.size / px / Math.SQRT2;
      gc.imageSmoothingQuality = 'low'; // bilinear, as on the export's canvas, so the preview's grain is the export's
      for (const [cos, sin] of [[1, 0], [Math.cos(1), Math.sin(1)]]) {
        const p = gc.createPattern(tile, 'repeat');
        p.setTransform(new DOMMatrix([px * cos, px * sin, -px * sin, px * cos, 0, 0]));
        op(gc, 'lighter', () => { gc.fillStyle = p; gc.fillRect(crop.x, crop.y, crop.w, crop.h); });
      }
      gc.setTransform(1, 0, 0, 1, 0, 0);
      gc.globalAlpha = 1;
      op(gc, 'multiply', () => gc.drawImage(wc.canvas, 0, 0));
      ctx.save();
      onPhoto(); // its clip: a rounded corner takes its share
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(gc.canvas, x0, y0);
      ctx.restore();
    };
    add(noiseTiles[0]);
    invert();
    add(noiseTiles[1]);
    invert();
  }

  // ---- Warped drawing (WebGL) -------------------------------------------------

  // Canvas 2D can't draw a perspective, so a straightened or corrected photo is drawn by WebGL: each output pixel found
  // in the source through one matrix, its 4×4 nearest pixels blended (bicubic, Catmull-Rom: sharper than bilinear's 2×2,
  // and a pixel landing on a pixel keeps its value). The source is always a 2D canvas, so orientation and colour are what
  // the 2D path gives, and the result goes back into a 2D canvas 1:1.
  // shortcut: no mipmaps (WebGL1), so where a correction shrinks the photo (up to 1.75× at ±30) fine detail aliases a
  // little; a WebGL2 mip chain if that shows.
  // Rows go up as WebGL's do, so readPixels() gives them back top first, as the photo's.
  // S: the source's size. Each tap reads one pixel at its centre (NEAREST); the edges repeat (CLAMP_TO_EDGE). L: bilinear
  // weights instead, for the shrunk copy drawn while a ruler is held, where Catmull-Rom flickered (the owner's choice).
  const FRAG = 'precision highp float; uniform sampler2D t; uniform mat3 M; uniform vec2 S; uniform float L;'
    + 'vec4 cr(float x) { return L > 0.5 ? vec4(0.0, 1.0 - x, x, 0.0) : vec4(x * (-0.5 + x * (1.0 - 0.5 * x)), 1.0 + x * x * (1.5 * x - 2.5), x * (0.5 + x * (2.0 - 1.5 * x)), x * x * (0.5 * x - 0.5)); }'
    + 'vec4 tap(vec2 i, float x, float y) { return texture2D(t, (i + vec2(x, y)) / S); }'
    + 'vec4 row(vec2 i, float y, vec4 w) { return w.x * tap(i, -0.5, y) + w.y * tap(i, 0.5, y) + w.z * tap(i, 1.5, y) + w.w * tap(i, 2.5, y); }'
    + 'void main() { vec3 q = M * vec3(gl_FragCoord.xy, 1.0); vec2 uv = q.xy / q.z;'
    // Outside the photo, or behind the camera (a mirrored copy would show there): nothing.
    + 'if (!(q.z > 0.0 && uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0)) { gl_FragColor = vec4(0.0); return; }'
    + 'vec2 p = uv * S - 0.5, i = floor(p), f = p - i; vec4 wx = cr(f.x), wy = cr(f.y);'
    + 'gl_FragColor = wy.x * row(i, -0.5, wx) + wy.y * row(i, 0.5, wx) + wy.z * row(i, 1.5, wx) + wy.w * row(i, 2.5, wx); }';
  const GL = {};
  // The renderer for a colour space, made at first use: { render(src, M, w, h, keep, into) }, a 2D canvas (into, else its
  // own; w × h) holding src (a 2D canvas) drawn through M (row-major, from the output's pixels, top-left origin, to src
  // as fractions of its size). Only numbers pass through WebGL: src's pixels go in as bytes (getImageData) and come back as bytes
  // (readPixels, putImageData), so no colour is converted on the way, whatever the browser's WebGL manages (iOS's draws
  // and uploads in sRGB only, so a P3 photo failed the probe there). As fast as drawImage() of the WebGL canvas in
  // Chromium. null where it can't be trusted: no WebGL, no full-precision floats (Apple's medium is several pixels off
  // at 8000px), or a probe whose pixels don't come back exactly. Lost (iOS frees it in the background), it is made again.
  function gl(colorSpace) {
    if (!(colorSpace in GL)) { try { GL[colorSpace] = makeGL(colorSpace); } catch (e) { GL[colorSpace] = null; } }
    return GL[colorSpace];
  }
  function makeGL(colorSpace) {
    const cv = document.createElement('canvas');
    const g = cv.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: false, depth: false, stencil: false });
    const hp = g && g.getShaderPrecisionFormat(g.FRAGMENT_SHADER, g.HIGH_FLOAT);
    if (!hp || hp.precision < 23) return null;
    const pr = g.createProgram();
    [[g.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'], [g.FRAGMENT_SHADER, FRAG]].forEach(([type, text]) => {
      const s = g.createShader(type);
      g.shaderSource(s, text); g.compileShader(s); g.attachShader(pr, s);
    });
    g.bindAttribLocation(pr, 0, 'p');
    g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS)) return null;
    g.useProgram(pr);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.bindTexture(g.TEXTURE_2D, g.createTexture());
    [[g.TEXTURE_MIN_FILTER, g.NEAREST], [g.TEXTURE_MAG_FILTER, g.NEAREST], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]].forEach(([k, v]) => g.texParameteri(g.TEXTURE_2D, k, v));
    g.disable(g.DITHER);
    const uM = g.getUniformLocation(pr, 'M'), uS = g.getUniformLocation(pr, 'S'), uL = g.getUniformLocation(pr, 'L'), out = document.createElement('canvas');
    let up = null; // the source last sent up, when kept (the preview, every frame of a drag)
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); delete GL[colorSpace]; up = null; });
    // shortcut: pixels are filtered as they are, not premultiplied, so a see-through PNG's edges can darken slightly
    // where they are straightened; premultiply on the way in if one ever shows it.
    function render(src, M, w, h, keep = false, into = out, linear = false) {
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      if (g.drawingBufferWidth !== w || g.drawingBufferHeight !== h) throw new Error('WebGL can’t draw ' + w + ' × ' + h);
      g.viewport(0, 0, w, h);
      if (!keep || up !== src) {
        const px = src.getContext('2d', { colorSpace }).getImageData(0, 0, src.width, src.height, { colorSpace });
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, src.width, src.height, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(px.data.buffer));
        up = keep ? src : null;
      }
      g.uniformMatrix3fv(uM, false, [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]); // WebGL's are column-major
      g.uniform2f(uS, src.width, src.height);
      g.uniform1f(uL, linear ? 1 : 0);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      if (g.isContextLost()) throw new Error('WebGL context lost');
      const bytes = new Uint8Array(w * h * 4);
      g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, bytes);
      if (into.width !== w || into.height !== h) { into.width = w; into.height = h; }
      into.getContext('2d', { colorSpace }).putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer), w, h, { colorSpace }), 0, 0);
      return into;
    }
    // The probe: four different pixels (a P3 red where P3), drawn 1:1, must read back exactly, which also catches
    // which way up and the matrix's order.
    const src = document.createElement('canvas');
    src.width = src.height = 2;
    const sc = src.getContext('2d', { colorSpace });
    [colorSpace === 'srgb' ? '#ff0000' : 'color(display-p3 1 0 0)', '#00ff80', '#2040c0', '#808080'].forEach((c, i) => { sc.fillStyle = c; sc.fillRect(i & 1, i >> 1, 1, 1); });
    const want = sc.getImageData(0, 0, 2, 2, { colorSpace }).data, got = render(src, [0.5, 0, 0, 0, 0.5, 0, 0, 0, 1], 2, 2).getContext('2d', { colorSpace }).getImageData(0, 0, 2, 2, { colorSpace }).data;
    return want.every((v, i) => v === got[i]) ? { render } : null;
  }
  // The turn (turn()'s m) undone: from the turned photo's pixels back to the photo's own, as a 3×3.
  const unturnM = ([a, b, c, d, e, f]) => [a, b, -(a * e + b * f), c, d, -(c * e + d * f), 0, 0, 1];
  // The whole turned photo corrected (pic: turn()'s { W, H, m } with h, warp()'s), drawn from src (the photo, W × H,
  // unturned, at any size) into out, a 2D canvas at src's scale times `scale`: what the previews draw, as they draw an
  // upright photo. Straight into out, with no copy in between (one less photo-sized canvas held on iOS). part: only this
  // rect of it, out then as large as that.
  function correct(out, src, W, H, pic, colorSpace, scale = 1, part = { x: 0, y: 0, w: pic.W, h: pic.H }) {
    const r = gl(colorSpace);
    if (!r) throw new Error('No WebGL');
    const sf = src.width / W * scale, ow = Math.max(1, Math.round(part.w * sf)), oh = Math.max(1, Math.round(part.h * sf));
    const M = mul(mul(mul([1 / W, 0, 0, 0, 1 / H, 0, 0, 0, 1], unturnM(pic.m)), invert(pic.h)), [part.w / ow, 0, part.x, 0, part.h / oh, part.y, 0, 0, 1]);
    return r.render(src, M, ow, oh, true, out, scale < 1); // shrunk only while a ruler is held: bilinear, as FRAG says
  }
  // A close look at rect of the turned (and corrected) photo, w pixels wide, from img, the photo itself: the crop view's,
  // where the preview's copy is too coarse. Only the photo's pixels under rect are drawn, at about the size they show at.
  function closeUp(img, pic, rect, w, colorSpace) {
    const k = w / rect.w, out = document.createElement('canvas'), h = Math.max(1, Math.round(rect.h * k));
    const on = (cv, r, cw, ch) => {
      cv.width = cw; cv.height = ch;
      const c = cv.getContext('2d', { colorSpace });
      c.imageSmoothingQuality = 'high';
      c.scale(cw / r.w, ch / r.h); c.translate(-r.x, -r.y);
      plain(c, img, 1, r, pic.m);
      return cv;
    };
    if (!pic.h) return on(out, rect, w, h);
    const r = gl(colorSpace), back = invert(pic.h);
    if (!r) throw new Error('No WebGL');
    const c = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => project(back, rect.x + u * rect.w, rect.y + v * rect.h)), pad = 2 + 2 / k;
    const [x0, x1] = [0, 1].map((i) => clamp(i ? Math.ceil(Math.max(...c.map((p) => p[0])) + pad) : Math.floor(Math.min(...c.map((p) => p[0])) - pad), 0, pic.W));
    const [y0, y1] = [0, 1].map((i) => clamp(i ? Math.ceil(Math.max(...c.map((p) => p[1])) + pad) : Math.floor(Math.min(...c.map((p) => p[1])) - pad), 0, pic.H));
    const s = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, z = Math.min(1, k), src = on(document.createElement('canvas'), s, Math.ceil(s.w * z), Math.ceil(s.h * z));
    const M = mul(mul([1 / s.w, 0, -s.x / s.w, 0, 1 / s.h, -s.y / s.h, 0, 0, 1], back), [rect.w / w, 0, rect.x, 0, rect.h / h, rect.y, 0, 0, 1]);
    r.render(src, M, w, h, false, out);
    src.width = 0; // freed at once, as iOS frees late
    return out;
  }
  // The part of rect on ctx's canvas, ctx moved there by whole pixels.
  function onCanvas(ctx, rect) {
    const { e, f } = ctx.getTransform(), cv = ctx.canvas;
    return {
      x0: Math.max(rect.x, Math.floor(-e)), x1: Math.min(rect.x + rect.w, Math.ceil(cv.width - e)),
      y0: Math.max(rect.y, Math.floor(-f)), y1: Math.min(rect.y + rect.h, Math.ceil(cv.height - f)),
    };
  }
  // draw()'s painter for a warped export: the part of the crop on ctx's canvas (a strip's rows), in 512px tiles, each
  // from only the photo pixels under it (drawn turned, 1:1, into a small 2D canvas), so nothing holds the whole photo.
  // sf: img's width / the photo's.
  function tiles(img, pic, colorSpace, sf = 1) {
    const r = gl(colorSpace), back = invert(pic.h), tile = document.createElement('canvas'), tc = tile.getContext('2d', { colorSpace });
    if (!r) throw new Error('No WebGL');
    return (ctx, crop) => {
      const { x0, x1, y0, y1 } = onCanvas(ctx, crop);
      for (let y = y0; y < y1; y += 512) {
        for (let x = x0; x < x1; x += 512) {
          const w = Math.min(512, x1 - x), h = Math.min(512, y1 - y);
          const c = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([u, v]) => project(back, u, v));
          // The photo pixels under the tile, with 2 to spare for the 4×4 blend at its edges.
          const fx = Math.max(0, Math.floor(Math.min(...c.map((p) => p[0])) - 2)), fy = Math.max(0, Math.floor(Math.min(...c.map((p) => p[1])) - 2));
          const fw = Math.min(pic.W, Math.ceil(Math.max(...c.map((p) => p[0])) + 2)) - fx, fh = Math.min(pic.H, Math.ceil(Math.max(...c.map((p) => p[1])) + 2)) - fy;
          if (tile.width !== fw || tile.height !== fh) { tile.width = fw; tile.height = fh; }
          tc.setTransform(1, 0, 0, 1, 0, 0);
          tc.clearRect(0, 0, fw, fh);
          tc.translate(-fx, -fy);
          plain(tc, img, sf, { x: fx, y: fy, w: fw, h: fh }, pic.m);
          const M = mul(mul([1 / fw, 0, -fx / fw, 0, 1 / fh, -fy / fh, 0, 0, 1], back), [1, 0, x, 0, 1, y, 0, 0, 1]);
          ctx.drawImage(r.render(tile, M, w, h), x, y);
        }
      }
    };
  }

  // ---- Colour ---------------------------------------------------------------

  const join = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); parts.reduce((o, p) => (out.set(p, o), o + p.length), 0); return out; };

  // The ICC profile embedded in a JPEG (APP2 "ICC_PROFILE" segments, joined in sequence order), or null.
  function jpegICC(buf) {
    const seq = [];
    for (const [m, i, end] of root.JPEG.segments(buf)) {
      if (m === 0xe2 && root.JPEG.ascii(buf, i + 4, i + 16) === 'ICC_PROFILE\0') seq[buf[i + 16]] = buf.subarray(i + 18, end);
    }
    const parts = seq.filter(Boolean);
    return parts.length ? join(parts) : null;
  }

  // Bytes through a CompressionStream or DecompressionStream.
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

  // The ICC profile embedded in a PNG (its iCCP chunk, inflated), or null.
  async function pngICC(buf) {
    if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
    const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    for (let i = 8; i + 8 <= buf.length; i += 12 + v.getUint32(i)) {
      const type = root.JPEG.ascii(buf, i + 4, i + 8);
      if (type === 'IDAT') return null; // iCCP comes before the image data
      if (type === 'iCCP') { // the profile's name, NUL, the method byte, then the zlib data
        const data = buf.subarray(i + 8, i + 8 + v.getUint32(i));
        return pipe(data.subarray(data.indexOf(0) + 2), new DecompressionStream('deflate')).catch(() => null);
      }
    }
    return null;
  }

  // An ICC profile's description ('desc' tag: v2 ASCII, or v4 'mluc' and its first record's UTF-16), e.g. 'Display P3';
  // '' when it can't be read. exifr gives it for a JPEG, but for a PNG only in Node.
  function iccName(icc) {
    try {
      const v = new DataView(icc.buffer, icc.byteOffset, icc.byteLength), DESC = 0x64657363, MLUC = 0x6d6c7563;
      for (let i = 0, n = v.getUint32(128); i < n; i++) {
        if (v.getUint32(132 + 12 * i) !== DESC) continue;
        const o = v.getUint32(136 + 12 * i), type = v.getUint32(o);
        if (type === DESC) return root.JPEG.ascii(icc, o + 12, o + 11 + v.getUint32(o + 8)); // the count includes the NUL
        if (type === MLUC) return String.fromCharCode(...Array.from({ length: v.getUint32(o + 20) >> 1 }, (_, k) => v.getUint16(o + v.getUint32(o + 24) + 2 * k)));
      }
    } catch (e) { /* a short or damaged profile */ }
    return '';
  }

  // Lossless metadata removal for a JPEG: the image data is kept byte for byte, with what decoding needs (tables,
  // frame header, colour profile, Adobe colour transform). EXIF, XMP, IPTC, comments, other APP blocks and anything
  // after the image's end (cameras append preview images there, with their own EXIF) are dropped. Null if not a JPEG.
  // shortcut: APP/COM blocks between the scans of a progressive JPEG are kept; cameras don't write them.
  function cleanJPEG(buf) {
    const parts = [buf.subarray(0, 2)];
    for (const [m, i, end] of root.JPEG.segments(buf)) {
      if (m === 0xda) { // the scans: up to the first EOI (inside the data an FF is always followed by 00 or RSTn)
        let e = end;
        while (e + 1 < buf.length && !(buf[e] === 0xff && buf[e + 1] === 0xd9)) e++;
        return e + 1 < buf.length ? join([...parts, buf.subarray(i, e + 2)]) : null;
      }
      const meta = (m >= 0xe0 && m <= 0xef) || m === 0xfe;
      const needed = (m === 0xe2 && root.JPEG.ascii(buf, i + 4, i + 16) === 'ICC_PROFILE\0') || (m === 0xee && root.JPEG.ascii(buf, i + 4, i + 9) === 'Adobe');
      if (!meta || needed) parts.push(buf.subarray(i, end));
    }
    return null; // no image data: malformed or cut short
  }

  // ---- RAW (DNG) --------------------------------------------------------------

  // Browsers can't decode RAW files, but a DNG carries the camera's own JPEG rendering. This finds the
  // largest embedded JPEG preview and the RAW's orientation; null when the file isn't TIFF-based or has none.
  // shortcut: reads single-strip and JPEGInterchangeFormat previews only; tiled previews are skipped.
  function rawPreview(buf) {
    const le = buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 42;
    if (!le && !(buf[0] === 0x4d && buf[1] === 0x4d && buf[3] === 42)) return null;
    const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const u16 = (o) => v.getUint16(o, le), u32 = (o) => v.getUint32(o, le);
    const first = u32(4), seen = new Set();
    let best = null, orientation = 1;
    (function walk(off, depth) {
      if (!off || off + 2 > buf.length || seen.has(off) || depth > 4) return;
      seen.add(off);
      const n = u16(off), t = {};
      for (let i = 0; i < n && off + 14 + i * 12 <= buf.length; i++) {
        const p = off + 2 + i * 12, type = u16(p + 2), cnt = u32(p + 4);
        t[u16(p)] = { cnt, val: type === 3 && cnt === 1 ? u16(p + 8) : u32(p + 8) };
      }
      const g = (k) => t[k] && t[k].val;
      if (off === first && t[274]) orientation = g(274);
      const lossy = (g(259) === 6 || g(259) === 7) && g(262) !== 32803 && g(262) !== 34892; // not the CFA or linear raw data
      const [start, len] = t[513] ? [g(513), g(514)] : lossy && t[273] && t[273].cnt === 1 ? [g(273), g(279)] : [0, 0];
      if (len && start + len <= buf.length && buf[start] === 0xff && buf[start + 1] === 0xd8 && (!best || len > best.length)) best = buf.subarray(start, start + len);
      if (t[330]) for (let i = 0; i < t[330].cnt; i++) walk(t[330].cnt === 1 ? g(330) : u32(g(330) + 4 * i), depth + 1);
      if (off + 6 + n * 12 <= buf.length) walk(u32(off + 2 + n * 12), depth);
    })(first, 0);
    return best && { jpeg: best, orientation };
  }

  // The preview has no orientation of its own: a minimal EXIF block with the RAW's lets the browser turn it upright.
  function withOrientation(jpeg, o) {
    if (!(o > 1 && o <= 8)) return jpeg;
    const app1 = Uint8Array.of(0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8,
      0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0);
    return join([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
  }

  // The JPEG with exif ('Exif\0\0' + TIFF) as its EXIF: any it had leaves, and it goes first (after a JFIF header, which
  // must lead), so before the colour profile, as encode() writes it. The image data is untouched.
  function withExif(jpeg, exif) {
    const head = [jpeg.subarray(0, 2), Uint8Array.of(0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255), exif], rest = [];
    for (const [m, i, end] of root.JPEG.segments(jpeg)) {
      if (m === 0xda) return join([...head, ...rest, jpeg.subarray(i)]);
      if (m === 0xe1 && root.JPEG.ascii(jpeg, i + 4, i + 10) === 'Exif\0\0') continue;
      if (m === 0xe0 && !rest.length && head.length === 3 && root.JPEG.ascii(jpeg, i + 4, i + 9) === 'JFIF\0') head.splice(1, 0, jpeg.subarray(i, end));
      else rest.push(jpeg.subarray(i, end));
    }
    return jpeg; // no image data: left as it is
  }

  // ---- PNG ------------------------------------------------------------------

  const CRC = new Int32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  function crc32(bytes) {
    let c = -1;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  }
  function chunk(type, data) {
    const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  }

  // Lossless 8-bit RGB PNG from RGBA strips (whole rows each). It writes only IHDR, the colour tag, eXIf when exif is
  // given, IDAT and IEND: no XMP, text or time. The colour tag stays on purpose, without it the colours shift.
  // icc: raw profile bytes to embed (iCCP), or null for sRGB.
  // exif: an 'Exif\0\0' + TIFF payload to keep the photo's metadata (eXIf chunk), or null for none.
  async function encodePNG(width, height, strips, icc, exif = null) {
    const hdr = new Uint8Array(13), hv = new DataView(hdr.buffer);
    hv.setUint32(0, width); hv.setUint32(4, height);
    hdr[8] = 8; hdr[9] = 2; // 8-bit truecolour; compression, filter and interlace stay 0
    const name = new TextEncoder().encode('ICC profile');
    const colour = icc
      ? chunk('iCCP', Uint8Array.from([...name, 0, 0, ...(await pipe(icc, new CompressionStream('deflate')))]))
      : chunk('sRGB', Uint8Array.of(0));
    const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', hdr), colour];
    if (exif) parts.push(chunk('eXIf', exif.subarray(6)));
    const z = new CompressionStream('deflate'), writer = z.writable.getWriter();
    const reading = (async () => {
      const r = z.readable.getReader();
      for (;;) { const { value, done } = await r.read(); if (done) break; parts.push(chunk('IDAT', value)); }
    })();
    const stride = width * 3, row = width * 4;
    let above = new Uint8ClampedArray(row), rows = 0; // the RGBA row above the strip: none (zeros) above the first
    for await (const rgba of strips) {
      const n = rgba.length / row, out = new Uint8Array(n * (stride + 1));
      for (let r = 0, o = 0; r < n; r++) {
        out[o++] = 2; // "Up" filter: smaller files for photos, still lossless
        const up = r ? rgba : above, d = r ? -row : -r * row; // read straight from the row above, in one pass
        for (let s = r * row, end = s + row; s < end; s += 4) {
          out[o++] = rgba[s] - up[s + d]; out[o++] = rgba[s + 1] - up[s + 1 + d]; out[o++] = rgba[s + 2] - up[s + 2 + d];
        }
      }
      above = rgba.slice(rgba.length - row); // a copy: the caller may reuse its strip
      rows += n;
      await writer.write(out);
    }
    await writer.close();
    await reading;
    if (rows !== height) throw new Error('PNG: got ' + rows + ' rows, expected ' + height);
    parts.push(chunk('IEND', new Uint8Array(0)));
    return new Blob(parts, { type: 'image/png' });
  }

  // Full-resolution export of L, drawn in strips (iOS caps a canvas near 16.7 MP; exports reach 35) and encoded as they come.
  // o: { format: 'png' | 'jpeg', quality, full (JPEG 4:4:4), exif, pic, blur (blurFor()'s), keep ({ src, sf, moves }, the
  // subject's mask over the photo, white on it, and whether it is what blurs, or null), grain, bw and glow (as draw's), onProgress(done 0..1),
  // stopped() (asked between pieces: true ends the export with an error) }
  async function exportImage(img, L, paper, colorSpace, icc, o = {}) {
    // Multiples of 64, a piece's rows. A filter works through each strip with the page held still, half a second for 512 rows
    // with all of them on, so a filtered export draws the fewest it can, for no more time in all. A warped one takes twice
    // that, as its WebGL tiles, read back one by one, made it over twice as long at 64.
    const filters = o.blur || o.grain || o.bw || o.glow, STRIP = !filters ? 512 : o.pic && o.pic.h ? 128 : 64;
    const cv = document.createElement('canvas');
    cv.width = L.W;
    cv.height = Math.min(STRIP, L.H);
    const ctx = cv.getContext('2d', { colorSpace, willReadFrequently: true });
    // Lets the UI paint between pieces. Not setTimeout: Chrome slows a page's timers to one a second when it isn't
    // focused, which made an export of a second take seven.
    const pause = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
    // o.pic: the photo as turned, flipped and warped (turn()'s, with h, warp()'s or null).
    const pic = o.pic || { m: UPRIGHT, h: null };
    let paint = pic.h ? tiles(img, pic, colorSpace) : null;
    const [side, mask] = [0, 1].map(() => document.createElement('canvas')); // the blur's
    if (o.blur) paint = blurred(paint || ((c, r) => plain(c, img, 1, r, pic.m)), pic, o.blur, side.getContext('2d', { colorSpace, willReadFrequently: true }), colorSpace,
      // The whole mask, clipped by the canvas: cut to each strip it would be stretched anew, and show the joins.
      o.keep && (pic.h ? tiles(o.keep.src, pic, colorSpace, o.keep.sf) : (c) => { c.transform(...pic.m); c.drawImage(o.keep.src, 0, 0, o.keep.src.width / o.keep.sf, o.keep.src.height / o.keep.sf); }),
      mask.getContext('2d', { colorSpace, willReadFrequently: true }), o.keep && o.keep.moves);
    async function* strips() {
      for (let y = 0; y < L.H; y += STRIP) {
        ctx.setTransform(1, 0, 0, 1, 0, -y);
        draw(ctx, img, 1, L, paper, pic.m, paint, o.grain, o.bw, o.glow);
        const rgba = ctx.getImageData(0, 0, L.W, Math.min(STRIP, L.H - y), { colorSpace }).data;
        // To the encoder 64 rows at a time: a whole strip held the page still for over 100ms (the progress ring stalled).
        for (let s = 0, n = 64 * 4 * L.W; s < rgba.length; s += n) {
          yield rgba.subarray(s, s + n);
          await pause();
          if (o.stopped && o.stopped()) throw new Error('Export stopped');
        }
        if (o.onProgress && o.format !== 'jpeg') o.onProgress(Math.min(1, (y + STRIP) / L.H));
      }
    }
    try {
      return o.format === 'jpeg' // its progress: rows encoded, as its workers finish them
        ? await root.JPEG.encode(L.W, L.H, strips(), { quality: o.quality || 92, full: !!o.full, icc, exif: o.exif || null, onProgress: o.onProgress })
        : await encodePNG(L.W, L.H, strips(), icc, o.exif || null);
    } finally { // free the strip's memory, and its layers', on iOS
      for (const c of [cv, side, mask].concat((layers.get(cv) || []).filter(Boolean).map((l) => l.canvas))) c.width = c.height = 0;
    }
  }

  // What an export carries and what it is called: the one place Remove (remove: 'all', 'location' or 'none' of the photo's metadata)
  // applies. src: the original file;
  // jpeg: its bytes when the export reuses them (the lossless path), else null and the export is drawn; framed: paper
  // around the photo; n: how many images (slices). Gives the lossless path's bytes, or the EXIF a drawn export embeds,
  // either way with the app's mark (MARK, below) and, with 'all', nothing else; with 'location', its EXIF but the GPS (XMP and
  // IPTC can name the place too, so the bytes lose them); and one name per image, without its extension: "-clean" only on
  // a file that carries none of the photo's metadata.
  function output({ name, src, jpeg, remove, framed, n }) {
    const clean = remove === 'all', exif = root.JPEG.exifFrom(clean ? null : src, MARK, remove !== 'location');
    if (jpeg) return { bytes: withExif(remove === 'none' ? jpeg : cleanJPEG(jpeg), exif), names: [name + (clean ? '-clean' : '')] };
    return { exif, names: Array.from({ length: n }, (_, i) => name + (n > 1 ? '-' + String(i + 1).padStart(String(n).length, '0') + 'of' + n : framed ? '-frame' : clean ? '-clean' : '')) };
  }
  // The app's mark, every export's EXIF Software: its name and address. A clean file carries it and nothing of the photo.
  const MARK = 'Frame (https://aefmr.app)';

  // How many slices, 2 to 20, bring each nearest to 3:4, a carousel's tallest, of a crop `ratio` wide to its height: a 3:2 is
  // two of exactly that.
  function slicesFor(ratio) {
    const off = (n) => Math.abs(Math.log(ratio / n / 0.75));
    let n = 2;
    while (n < 20 && off(n + 1) < off(n)) n++;
    return n;
  }

  // A shape drawn by hand (Custom's corner), as the two sides its field shows: a whole-number ratio within 1.5% (4:3, 16:9),
  // else to two places against 1 (1.37:1), and never past 10:1.
  function sidesOf(w, h) {
    const wide = w >= h, r = clamp(wide ? w / h : h / w, 1, 10);
    const whole = [[1, 1], [5, 4], [4, 3], [3, 2], [16, 9], [2, 1], [3, 1]].find(([a, b]) => Math.abs(a / b / r - 1) <= 0.015);
    const [a, b] = (whole || [Math.round(r * 100) / 100, 1]).map(String);
    return wide ? [a, b] : [b, a];
  }

  // Slices: the crop cut into cols x rows equal parts, in reading order, edges on whole pixels.
  function sliceRects(rect, cols, rows) {
    const out = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x0 = Math.round(rect.w * i / cols), x1 = Math.round(rect.w * (i + 1) / cols);
        const y0 = Math.round(rect.h * j / rows), y1 = Math.round(rect.h * (j + 1) / rows);
        out.push({ x: rect.x + x0, y: rect.y + y0, w: x1 - x0, h: y1 - y0 });
      }
    }
    return out;
  }

  root.Frame = { MONO, smoothRect, str, fmtCamera, fmtArtist, fmtSettings, fmtDate, fmtTime, fmtWhen, fmtWhere, middot, taken, ratios, ratioName, cropRect, clamp, turn, unturn, warp, rotation, angles, repose, project, invert, lines, level, layout, limits, LOGOS, wordsTo, draw, BLUR, blurFor, streak, streakAll, HDF, glowOf, diffusion, HALATION, halationOf, halation, BW, bwTone, bwOver, GRAIN, grainFor, grainNoise, gl, correct, closeUp, jpegICC, pngICC, iccName, cleanJPEG, withExif, rawPreview, withOrientation, crc32, encodePNG, exportImage, output, MARK, slicesFor, sidesOf, sliceRects, fit, K, PAPERS };
})(typeof window !== 'undefined' ? window : globalThis);
