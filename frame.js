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

  function fmtSettings(e) {
    const parts = [];
    const focal = e.FocalLengthIn35mmFormat || e.FocalLength; // 35mm equivalent first: the GR III's 18.3mm reads as 28mm
    const iso = [].concat(e.ISO || [])[0];
    if (focal) parts.push(Math.round(focal) + 'mm');
    if (e.FNumber) parts.push('ƒ/' + +e.FNumber.toFixed(1));
    if (e.ExposureTime) parts.push(e.ExposureTime >= 1 ? +e.ExposureTime.toFixed(1) + 's' : '1/' + Math.round(1 / e.ExposureTime) + 's');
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
    iso: (d) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()), // 2026-12-02 (the Metadata tool's list)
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

  // ---- Layout and drawing ---------------------------------------------------

  // Every size is a % of the photo's width, so a frame looks the same at any resolution.
  // radius: measured on the reference frames, a circular corner of 5.4% of the photo's width.
  // Measured on the reference frames (a GR III's own), in % of the photo's width.
  const K = {
    name: 3.0, meta: 2.37, cap: 0.73, // type sizes; capitals are 0.73 of the size in JetBrains Mono
    inset: 1.33, // text starts this far in from the photo's edges
    gap: 4.3, // photo to the first line's capitals
    line: 5.8, // camera name's baseline to the next line's
    tight: 3.15, // between the lines stacked on the right (place over date)
    foot: 5.2, // last baseline to the bottom edge
    radius: 5.4,
  };
  const THEMES = {
    light: { bg: '#ffffff', ink: '#0c0c0d', muted: '#5d5d5b' },
    dark: { bg: '#0e0e0e', ink: '#ededed', muted: '#9a9a98' },
  };
  const MONO = '"JetBrains Mono", "SF Mono", ui-monospace, Menlo, monospace';

  // d: { camera, location, settings, when }; empty strings are hidden and leave no gap.
  // As the reference: the camera name alone on top; settings and the date share the bottom row, with the place
  // stacked just above the date on the right.
  function layout(crop, border, d, radius = K.radius) {
    const u = crop.w / 100;
    const b = Math.round(border * u);
    const right = [d.location, d.when].filter(Boolean);
    const lines = [];
    let y = b + crop.h + K.gap * u;
    if (d.camera) lines.push({ y: (y += K.cap * K.name * u), left: d.camera, big: true });
    if (d.settings || right.length) {
      y = d.camera ? y + K.line * u : y + K.cap * K.meta * u;
      for (const t of right.slice(0, -1)) { lines.push({ y, right: t }); y += K.tight * u; }
      lines.push({ y, left: d.settings, right: right[right.length - 1] });
    }
    lines.forEach((ln) => { ln.y = Math.round(ln.y); });
    const H = lines.length ? Math.round(y + K.foot * u) : crop.h + 2 * b;
    return { W: crop.w + 2 * b, H, b, u, inset: b + Math.round(K.inset * u), r: b ? radius * u : 0, crop, lines };
  }

  function fit(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    while (text && ctx.measureText(text + '…').width > maxW) text = text.slice(0, -1);
    return text ? text.trimEnd() + '…' : '';
  }

  // src may be a downscaled copy of the photo; sf = src width / photo width. Export uses sf = 1, a 1:1 pixel copy.
  function draw(ctx, src, sf, L, theme) {
    const c = THEMES[theme] || THEMES.light;
    const { crop, b, u } = L;
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, L.W, L.H);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(b, b, crop.w, crop.h, L.r);
    ctx.clip();
    ctx.drawImage(src, crop.x * sf, crop.y * sf, crop.w * sf, crop.h * sf, b, b, crop.w, crop.h);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
    const xL = L.inset, xR = L.W - L.inset;
    for (const ln of L.lines) {
      let used = 0;
      if (ln.left) {
        ctx.font = (ln.big ? 500 : 400) + ' ' + (ln.big ? K.name : K.meta) * u + 'px ' + MONO;
        ctx.fillStyle = ln.big ? c.ink : c.muted;
        ctx.textAlign = 'left';
        const t = fit(ctx, ln.left, xR - xL);
        ctx.fillText(t, xL, ln.y);
        used = ctx.measureText(t).width + 2 * u;
      }
      if (ln.right) {
        ctx.font = '400 ' + K.meta * u + 'px ' + MONO;
        ctx.fillStyle = c.muted;
        ctx.textAlign = 'right';
        ctx.fillText(fit(ctx, ln.right, xR - xL - used), xR, ln.y);
      }
    }
  }

  // ---- Colour ---------------------------------------------------------------

  // The ICC profile embedded in a JPEG (APP2 "ICC_PROFILE" segments, joined in sequence order), or null.
  function jpegICC(buf) {
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    const parts = [];
    let i = 2;
    while (i + 4 <= buf.length && buf[i] === 0xff) {
      const m = buf[i + 1];
      if (m === 0xda || m === 0xd9) break; // image data starts: no more headers
      const len = (buf[i + 2] << 8) | buf[i + 3];
      if (m === 0xe2 && String.fromCharCode.apply(null, buf.subarray(i + 4, i + 16)) === 'ICC_PROFILE\0') parts[buf[i + 16]] = buf.subarray(i + 18, i + 2 + len);
      i += 2 + len;
    }
    const seq = parts.filter(Boolean);
    if (!seq.length) return null;
    const out = new Uint8Array(seq.reduce((n, p) => n + p.length, 0));
    seq.reduce((o, p) => (out.set(p, o), o + p.length), 0);
    return out;
  }

  // Lossless metadata removal for a JPEG: the image data is kept byte for byte, with what decoding needs (tables,
  // frame header, colour profile, Adobe colour transform). EXIF, XMP, IPTC, comments, other APP blocks and anything
  // after the image's end (cameras append preview images there, with their own EXIF) are dropped. Null if not a JPEG.
  // shortcut: APP/COM blocks between the scans of a progressive JPEG are kept; cameras don't write them.
  function cleanJPEG(buf) {
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    const ascii = (a, b) => String.fromCharCode.apply(null, buf.subarray(a, b));
    const parts = [buf.subarray(0, 2)];
    let i = 2;
    for (;;) {
      if (i + 4 > buf.length || buf[i] !== 0xff) return null;
      const m = buf[i + 1];
      if (m === 0xff) { i++; continue; } // fill byte
      if (m === 0xda) { // the scans: up to the first EOI (inside the data an FF is always followed by 00 or RSTn)
        let end = i + 2;
        while (end + 1 < buf.length && !(buf[end] === 0xff && buf[end + 1] === 0xd9)) end++;
        if (end + 1 >= buf.length) return null;
        parts.push(buf.subarray(i, end + 2));
        break;
      }
      const len = (buf[i + 2] << 8) | buf[i + 3];
      const meta = (m >= 0xe0 && m <= 0xef) || m === 0xfe;
      const needed = (m === 0xe2 && ascii(i + 4, i + 16) === 'ICC_PROFILE\0') || (m === 0xee && ascii(i + 4, i + 9) === 'Adobe');
      if (!meta || needed) parts.push(buf.subarray(i, i + 2 + len));
      i += 2 + len;
    }
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((o, p) => (out.set(p, o), o + p.length), 0);
    return out;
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
    const out = new Uint8Array(jpeg.length + app1.length);
    out.set(jpeg.subarray(0, 2));
    out.set(app1, 2);
    out.set(jpeg.subarray(2), 2 + app1.length);
    return out;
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
  async function deflate(bytes) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  }

  // Lossless 8-bit RGB PNG from RGBA strips (whole rows each). It writes only IHDR, the colour tag, IDAT and IEND:
  // no EXIF, GPS, XMP, text or time. The colour tag stays on purpose, without it the colours shift.
  // icc: raw profile bytes to embed (iCCP), or null for sRGB.
  // exif: an 'Exif\0\0' + TIFF payload to keep the photo's metadata (eXIf chunk), or null for none.
  async function encodePNG(width, height, strips, icc, exif = null) {
    const hdr = new Uint8Array(13), hv = new DataView(hdr.buffer);
    hv.setUint32(0, width); hv.setUint32(4, height);
    hdr[8] = 8; hdr[9] = 2; // 8-bit truecolour; compression, filter and interlace stay 0
    const name = new TextEncoder().encode('ICC profile');
    const colour = icc
      ? chunk('iCCP', Uint8Array.from([...name, 0, 0, ...(await deflate(icc))]))
      : chunk('sRGB', Uint8Array.of(0));
    const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', hdr), colour];
    if (exif) parts.push(chunk('eXIf', exif.subarray(6)));
    const z = new CompressionStream('deflate'), writer = z.writable.getWriter();
    const reading = (async () => {
      const r = z.readable.getReader();
      for (;;) { const { value, done } = await r.read(); if (done) break; parts.push(chunk('IDAT', value)); }
    })();
    const stride = width * 3;
    let prev = new Uint8Array(stride), cur = new Uint8Array(stride), rows = 0;
    for await (const rgba of strips) {
      const n = rgba.length / (width * 4), out = new Uint8Array(n * (stride + 1));
      for (let r = 0; r < n; r++) {
        for (let x = 0, s = r * width * 4; x < stride; x += 3, s += 4) { cur[x] = rgba[s]; cur[x + 1] = rgba[s + 1]; cur[x + 2] = rgba[s + 2]; }
        const o = r * (stride + 1);
        out[o] = 2; // "Up" filter: smaller files for photos, still lossless
        for (let x = 0; x < stride; x++) out[o + 1 + x] = cur[x] - prev[x];
        [prev, cur] = [cur, prev];
      }
      rows += n;
      await writer.write(out);
    }
    await writer.close();
    await reading;
    if (rows !== height) throw new Error('PNG: got ' + rows + ' rows, expected ' + height);
    parts.push(chunk('IEND', new Uint8Array(0)));
    return new Blob(parts, { type: 'image/png' });
  }

  // Full-resolution export, drawn in strips so no canvas exceeds iOS Safari's size limit.
  // Renders L in strips (iOS caps a canvas near 16.7 MP; exports reach 35) and encodes them as they come.
  // o: { format: 'png' | 'jpeg', quality, exif, onProgress(done 0..1) }
  async function exportImage(img, L, theme, colorSpace, icc, o = {}) {
    const STRIP = 512; // a multiple of 16, a JPEG's band
    const cv = document.createElement('canvas');
    cv.width = L.W;
    cv.height = Math.min(STRIP, L.H);
    const ctx = cv.getContext('2d', { colorSpace, willReadFrequently: true });
    async function* strips() {
      for (let y = 0; y < L.H; y += STRIP) {
        ctx.setTransform(1, 0, 0, 1, 0, -y);
        draw(ctx, img, 1, L, theme);
        yield ctx.getImageData(0, 0, L.W, Math.min(STRIP, L.H - y), { colorSpace }).data;
        if (o.onProgress) o.onProgress(Math.min(1, (y + STRIP) / L.H));
        // Let the UI paint the progress between strips. Not setTimeout: Chrome slows a page's timers to one a second
        // when it isn't focused, which made an export of a second take seven.
        await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
      }
    }
    try {
      return o.format === 'jpeg'
        ? await root.JPEG.encode(L.W, L.H, strips(), { quality: o.quality || 92, icc, exif: o.exif || null })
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

  root.Frame = { fmtCamera, fmtSettings, fmtDate, fmtTime, DATE_FORMATS, ratios, cropRect, clamp, layout, draw, jpegICC, cleanJPEG, rawPreview, withOrientation, crc32, encodePNG, exportImage, sliceRects, THEMES, K };
})(typeof window !== 'undefined' ? window : globalThis);
