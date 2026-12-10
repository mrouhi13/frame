// Frame core: EXIF formatting, crop, layout, drawing and PNG encoding. No UI; used by app.js and test.js (Node).
(function (root) {
  'use strict';

  // ---- Formatting ---------------------------------------------------------

  function fmtCamera(e) {
    const model = (e.Model || '').trim();
    const make = (e.Make || '').trim().split(/[\s,]+/)[0];
    if (!model) return make;
    return make && !model.toLowerCase().includes(make.toLowerCase()) ? make + ' ' + model : model;
  }

  // Who took the photo: its EXIF Artist, or else the name in its Copyright (where a camera such as the GR III writes
  // its owner), without the ©, the year or "All rights reserved".
  function fmtArtist(e) {
    const str = (v) => (v == null ? '' : String(v).replace(/\0/g, '').trim());
    return str(e.Artist) || str(e.Copyright).replace(/^(?:(?:©|\(c\)|copyright)\s*)+(?:\d{4}(?:\s*[-–]\s*\d{4})?\s*)?/i, '').replace(/[,.]?\s*all rights reserved\.?$/i, '').trim();
  }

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
    return parts.join('   ');
  }

  // Built from parts, so they never depend on the device's locale (and never get ICU's narrow space before AM/PM).
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTHS = MONTH_NAMES.map((m) => m.slice(0, 3));
  const p2 = (n) => String(n).padStart(2, '0');
  const DATE_FORMATS = {
    mdy: (d) => MONTHS[d.getMonth()] + ' ' + p2(d.getDate()) + ', ' + d.getFullYear(), // Dec 02, 2026
    my: (d) => MONTHS[d.getMonth()] + ' ' + d.getFullYear(), // Dec 2026
    md: (d) => MONTH_NAMES[d.getMonth()] + ' ' + p2(d.getDate()), // December 02
    iso: (d) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()), // 2026-12-02 (Photo info's list)
  };
  const fmtDate = (d, f) => (DATE_FORMATS[f] || DATE_FORMATS.mdy)(d);
  // clock: '24' (16:08), '12' (4:08 PM) or 'h', the hour alone (4 PM).
  const fmtTime = (d, clock) => {
    const h12 = (d.getHours() + 11) % 12 + 1, ap = d.getHours() < 12 ? ' AM' : ' PM';
    return clock === '24' ? p2(d.getHours()) + ':' + p2(d.getMinutes()) : clock === 'h' ? h12 + ap : h12 + ':' + p2(d.getMinutes()) + ap;
  };

  // ---- Crop ---------------------------------------------------------------

  // Preset ratios in the chosen orientation: landscape 5:4, 3:2, 16:9; portrait 4:5, 2:3, 9:16.
  function ratios(portrait) {
    return [[1, 1], [5, 4], [3, 2], [16, 9]].map(([a, b]) => {
      const [x, y] = portrait ? [b, a] : [a, b];
      return { id: a + ':' + b, label: x + ':' + y, value: x / y };
    });
  }

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // Integer source rectangle: the largest `ratio` rect that fits, shrunk by `zoom`, centred on (cx, cy), kept inside the photo.
  function cropRect(W, H, ratio, zoom, cx, cy) {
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

  // ---- Layout and drawing ---------------------------------------------------

  // Every size is a % of the photo's width (up to a 16:9 photo's, WIDEST), so a frame looks the same at any resolution.
  // Measured on the owner's reference frames; radius is the corner's arc, smooth how far its curve eases in (smoothRect).
  const K = {
    name: 3.0, meta: 2.37, cap: 0.73, // type sizes; capitals are 0.73 of the size in JetBrains Mono
    inset: 1.33, // text starts this far in from the photo's edges
    gap: 4.3, // photo to the first line's capitals
    line: 5.8, // camera name's baseline to the next line's
    tight: 3.15, // between the lines stacked on the right (place over date)
    foot: 5.2, // last baseline to the bottom edge
    radius: 5.4,
    smooth: 0.9,
  };
  // The paper's colours, each with its ink: the camera name in ink, the rest in muted (4.5:1 at least on its paper).
  // One family around a pair: Sky (`blue`, Pantone 5445 C, #b7c9d3 exactly) and Mist (Pantone 5523 C), as light and as
  // greyed as each other, one leaning blue and one cyan. Frost (`paper`) and Slate (`black`) take the hue halfway between
  // them (216): Frost a cool white a step under White; Slate matte near-black paper as it prints, so a dark photo keeps
  // its edge.
  const PAPERS = {
    white: { bg: '#ffffff', ink: '#0c0c0d', muted: '#5d5d5b' },
    black: { bg: '#20282a', ink: '#eaf0f1', muted: '#979ea0' },
    paper: { bg: '#e9f1f3', ink: '#121718', muted: '#656d6f' },
    blue: { bg: '#b7c9d3', ink: '#141b20', muted: '#45535c' },
    mist: { bg: '#b6cfd0', ink: '#101818', muted: '#405859' },
  };
  // The print's face. Persian falls to Jomhuria, whose one face covers only the Arabic script, before any system font
  // (the app's own fields set Persian in Vazirmatn, app.css).
  const MONO = '"JetBrains Mono", Jomhuria, "SF Mono", ui-monospace, Menlo, monospace';

  // A photo wider than 16:9 (a panorama) sizes its frame and caption as a 16:9 photo of its height would, so the
  // caption never grows as tall as the photo.
  const WIDEST = 16 / 9;
  // JetBrains Mono advances every character 0.6 of its size, so a line's width is known without a canvas. Persian, in
  // Jomhuria (at its size-adjust, vendor/fonts.css), runs narrower (0.41 to 0.54 measured on real words), so 0.6 holds
  // for it too; a line that still runs over is cut short when drawn (fit).
  const ADVANCE = 0.6;

  // d: { camera, artist, settings, location, when }; empty strings are hidden and leave no gap.
  // The reference: the camera name alone on top; the settings on the bottom row's left, the date on its right with the
  // place stacked just above. Any other set of details keeps that grid, so no line is left stranded on one side:
  // - under the camera name, the left column's small lines (the artist over the settings), each beside a line of the
  //   right column (the place over the date) from the bottom row up, as far as the right column goes;
  // - the camera name, the settings and the artist all on: the artist moves up beside the camera name;
  // - no small line on the left: the place takes the left when the date is on too, or with nothing else on the left;
  //   the camera name takes a lone right line beside it, as one row;
  // - a right line too long to share its row (a long place) moves up a row, or to its own.
  // fit: [w, h], an Instagram shape. The paper grows to exactly that shape, the print centred on it.
  function layout(crop, border, d, radius = K.radius, fit = null) {
    const u = Math.min(crop.w, crop.h * WIDEST) / 100;
    const b = Math.round(border * u);
    // Text sits 1.33% inside the photo's edges; with no border, as far from the paper's edge as from the photo.
    const inset = Math.max(b + Math.round(K.inset * u), Math.round(K.gap * u));
    const room = crop.w + 2 * b - 2 * inset;
    const fits = (row, t) => (row.left.length * (row.big ? K.name : K.meta) + t.length * K.meta) * ADVANCE * u + 2 * u <= room;
    let cam = d.camera ? { left: d.camera, big: true } : null;
    const small = [d.artist, d.settings].filter(Boolean).map((t) => ({ left: t }));
    const right = [d.location, d.when].filter(Boolean);
    if (cam && small.length > 1 && fits(cam, d.artist)) cam.right = small.shift().left;
    if (!small.length && (right.length > 1 || (!cam && right.length))) small.push({ left: right.shift() });
    // Bottom row first: each with the right column's lowest line still unplaced, if it fits beside.
    const rows = [];
    const pair = (row) => { if (right.length && fits(row, right[right.length - 1])) row.right = right.pop(); rows.push(row); };
    while (small.length) pair(small.pop());
    if (!rows.length && cam) { pair(cam); cam = null; }
    while (right.length) rows.push({ right: right.pop() });
    if (cam) rows.push(cam);
    rows.reverse();
    let y = b + crop.h + K.gap * u;
    const lines = rows.map((row, i) => {
      y += i ? (rows[i - 1].big ? K.line : K.tight) * u : K.cap * (row.big ? K.name : K.meta) * u;
      return Object.assign(row, { y: Math.round(y) });
    });
    const pw = crop.w + 2 * b, ph = lines.length ? Math.round(y + K.foot * u) : crop.h + 2 * b;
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

  // src may be a downscaled copy of the photo; sf = src width / photo width. Export uses sf = 1, a 1:1 pixel copy.
  // m: the photo turned or mirrored (turn() above); L.crop is a rect of the turned photo.
  function draw(ctx, src, sf, L, paper, m = UPRIGHT) {
    const c = PAPERS[paper] || PAPERS.white;
    const { crop, b, u } = L;
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, L.W, L.H);
    ctx.save();
    ctx.translate(L.ox, L.oy); // the print on its sheet
    ctx.save();
    ctx.beginPath();
    smoothRect(ctx, b, b, crop.w, crop.h, L.r, K.smooth);
    ctx.clip();
    const s = unturn(crop, m);
    ctx.translate(b - crop.x, b - crop.y);
    ctx.transform(...m);
    ctx.drawImage(src, s.x * sf, s.y * sf, s.w * sf, s.h * sf, s.x, s.y, s.w, s.h);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
    const xL = L.inset, xR = L.pw - L.inset;
    for (const ln of L.lines) {
      let used = 0;
      if (ln.left) {
        ctx.font = (ln.big ? 500 : 400) + ' ' + (ln.big ? K.name : K.meta) * u + 'px ' + MONO;
        ctx.fillStyle = ln.big ? c.ink : c.muted;
        ctx.textAlign = 'left';
        const t = fit(ctx, ln.left, xR - xL);
        ctx.direction = RTL.test(t) ? 'rtl' : 'ltr';
        ctx.fillText(t, xL, ln.y);
        used = ctx.measureText(t).width + 2 * u;
      }
      if (ln.right) {
        ctx.font = '400 ' + K.meta * u + 'px ' + MONO;
        ctx.fillStyle = c.muted;
        ctx.textAlign = 'right';
        ctx.direction = RTL.test(ln.right) ? 'rtl' : 'ltr';
        ctx.fillText(fit(ctx, ln.right, xR - xL - used), xR, ln.y);
      }
    }
    ctx.restore();
  }

  // ---- Colour ---------------------------------------------------------------

  const join = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); parts.reduce((o, p) => (out.set(p, o), o + p.length), 0); return out; };

  // The ICC profile embedded in a JPEG (APP2 "ICC_PROFILE" segments, joined in sequence order), or null.
  function jpegICC(buf) {
    const seq = [];
    for (const [m, i, end] of root.JPEG.segments(buf)) {
      if (m === 0xe2 && String.fromCharCode.apply(null, buf.subarray(i + 4, i + 16)) === 'ICC_PROFILE\0') seq[buf[i + 16]] = buf.subarray(i + 18, end);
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
      const type = String.fromCharCode.apply(null, buf.subarray(i + 4, i + 8));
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
        if (type === DESC) return String.fromCharCode.apply(null, icc.subarray(o + 12, o + 11 + v.getUint32(o + 8))); // the count includes the NUL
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
    const ascii = (a, b) => String.fromCharCode.apply(null, buf.subarray(a, b));
    const parts = [buf.subarray(0, 2)];
    for (const [m, i, end] of root.JPEG.segments(buf)) {
      if (m === 0xda) { // the scans: up to the first EOI (inside the data an FF is always followed by 00 or RSTn)
        let e = end;
        while (e + 1 < buf.length && !(buf[e] === 0xff && buf[e + 1] === 0xd9)) e++;
        return e + 1 < buf.length ? join([...parts, buf.subarray(i, e + 2)]) : null;
      }
      const meta = (m >= 0xe0 && m <= 0xef) || m === 0xfe;
      const needed = (m === 0xe2 && ascii(i + 4, i + 16) === 'ICC_PROFILE\0') || (m === 0xee && ascii(i + 4, i + 9) === 'Adobe');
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
  // o: { format: 'png' | 'jpeg', quality, exif, m (the photo turned, as draw's), onProgress(done 0..1) }
  async function exportImage(img, L, paper, colorSpace, icc, o = {}) {
    const STRIP = 512; // a multiple of 16, a JPEG's band
    const cv = document.createElement('canvas');
    cv.width = L.W;
    cv.height = Math.min(STRIP, L.H);
    const ctx = cv.getContext('2d', { colorSpace, willReadFrequently: true });
    // Lets the UI paint between pieces. Not setTimeout: Chrome slows a page's timers to one a second when it isn't
    // focused, which made an export of a second take seven.
    const pause = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
    async function* strips() {
      for (let y = 0; y < L.H; y += STRIP) {
        ctx.setTransform(1, 0, 0, 1, 0, -y);
        draw(ctx, img, 1, L, paper, o.m);
        const rgba = ctx.getImageData(0, 0, L.W, Math.min(STRIP, L.H - y), { colorSpace }).data;
        // To the encoder 64 rows at a time: a whole strip held the page still for over 100ms (the progress ring stalled).
        for (let s = 0, n = 64 * 4 * L.W; s < rgba.length; s += n) {
          yield rgba.subarray(s, s + n);
          await pause();
        }
        if (o.onProgress && o.format !== 'jpeg') o.onProgress(Math.min(1, (y + STRIP) / L.H));
      }
    }
    try {
      return o.format === 'jpeg' // its progress: rows encoded, as its workers finish them
        ? await root.JPEG.encode(L.W, L.H, strips(), { quality: o.quality || 92, icc, exif: o.exif || null, onProgress: o.onProgress })
        : await encodePNG(L.W, L.H, strips(), icc, o.exif || null);
    } finally { cv.width = cv.height = 0; } // free the strip's memory on iOS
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

  root.Frame = { MONO, smoothRect, fmtCamera, fmtArtist, fmtSettings, fmtDate, fmtTime, ratios, cropRect, clamp, turn, unturn, layout, draw, jpegICC, pngICC, iccName, cleanJPEG, rawPreview, withOrientation, crc32, encodePNG, exportImage, sliceRects, fit, K, PAPERS };
})(typeof window !== 'undefined' ? window : globalThis);
