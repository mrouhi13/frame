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

  // en-US to match the reference frames; ICU puts U+202F before AM/PM, which the mono font has no glyph for.
  const fmtDate = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const fmtTime = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/[  ]/g, ' ');

  // ---- Crop ---------------------------------------------------------------

  // Ratios follow the photo's orientation: a portrait photo gets 4:5, 2:3, 9:16.
  function ratios(W, H) {
    const portrait = H > W;
    return [{ id: 'orig', label: 'Original', value: 0 }].concat([[1, 1], [5, 4], [3, 2], [16, 9]].map(([a, b]) => {
      const [x, y] = portrait ? [b, a] : [a, b];
      return { id: a + ':' + b, label: x + ':' + y, value: x / y };
    }));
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
  const K = { name: 2.8, meta: 2.2, line: 4.4, radius: 2.5, minInset: 3, cap: 0.73 };
  const THEMES = {
    light: { bg: '#ffffff', ink: '#111111', muted: 'rgba(17,17,17,.55)' },
    dark: { bg: '#0e0e0e', ink: '#ededed', muted: 'rgba(237,237,237,.55)' },
  };
  const MONO = '"JetBrains Mono", "SF Mono", ui-monospace, Menlo, monospace';

  // d: { camera, location, settings, when }; empty strings are hidden and leave no gap.
  function layout(crop, border, d) {
    const u = crop.w / 100;
    const b = Math.round(border * u);
    const inset = Math.max(b, Math.round(K.minInset * u)); // text lines up with the photo, but never touches the edge
    const rows = [[d.camera, d.location, true], [d.settings, d.when, false]].filter((r) => r[0] || r[1]);
    let y = b + crop.h;
    const lines = rows.map(([left, right, top], i) => {
      const big = top && !!left;
      y += i === 0 ? inset + K.cap * (big ? K.name : K.meta) * u : K.line * u;
      return { y: Math.round(y), left, right, big };
    });
    y += lines.length ? Math.round(inset * 1.5) : b;
    return { W: crop.w + 2 * b, H: Math.round(y), b, u, inset, r: b ? K.radius * u : 0, crop, lines };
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
  async function encodePNG(width, height, strips, icc) {
    const hdr = new Uint8Array(13), hv = new DataView(hdr.buffer);
    hv.setUint32(0, width); hv.setUint32(4, height);
    hdr[8] = 8; hdr[9] = 2; // 8-bit truecolour; compression, filter and interlace stay 0
    const name = new TextEncoder().encode('ICC profile');
    const colour = icc
      ? chunk('iCCP', Uint8Array.from([...name, 0, 0, ...(await deflate(icc))]))
      : chunk('sRGB', Uint8Array.of(0));
    const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', hdr), colour];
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
  async function exportPNG(img, L, theme, colorSpace, icc) {
    const STRIP = 512;
    const cv = document.createElement('canvas');
    cv.width = L.W;
    cv.height = Math.min(STRIP, L.H);
    const ctx = cv.getContext('2d', { colorSpace, willReadFrequently: true });
    async function* strips() {
      for (let y = 0; y < L.H; y += STRIP) {
        ctx.setTransform(1, 0, 0, 1, 0, -y);
        draw(ctx, img, 1, L, theme);
        yield ctx.getImageData(0, 0, L.W, Math.min(STRIP, L.H - y), { colorSpace }).data;
        await new Promise((r) => setTimeout(r)); // let the UI breathe between strips
      }
    }
    try { return await encodePNG(L.W, L.H, strips(), icc); }
    finally { cv.width = cv.height = 0; } // free the strip's memory on iOS
  }

  root.Frame = { fmtCamera, fmtSettings, fmtDate, fmtTime, ratios, cropRect, clamp, layout, draw, jpegICC, crc32, encodePNG, exportPNG, THEMES };
})(typeof window !== 'undefined' ? window : globalThis);
