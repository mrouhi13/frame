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
  // The border and corners were measured on the owner's reference frames; radius is the corner's arc, smooth how far its
  // curve eases in (smoothRect). The caption is the owner's Label or Rows (layout()).
  const K = {
    title: 3.4, words: 2.6, foot: 2.4, cap: 0.73, // type sizes; capitals are 0.73 of the size in Inter and JetBrains Mono alike
    name: 3.0, // Rows: the camera's name, in JetBrains Mono 500 (the rest at `foot`)
    track: -0.06, // the title's letter-spacing
    inset: 1.33, // a line is cut short this far in from the photo's edges (and no nearer the paper's than `gap`)
    gap: 5.2, // photo to the first line's capitals
    under: 4.0, // the title's baseline to the words'
    apart: 5.0, // to the foot's baseline
    row: 3.9, // Rows: baseline to baseline
    side: 4.0, // Rows: the least room between a row's two sides
    end: 5.4, // last baseline to the bottom edge
    radius: 5.4,
    smooth: 0.9,
  };
  // The paper's colours, each with its ink: the caption's first line in ink, the rest in muted (4.5:1 at least on its paper).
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
  // The print's faces: Inter for the label's words, Persian falling to Vazirmatn (as in the app, app.css), and JetBrains
  // Mono for what the camera reports.
  const SANS = 'Inter, Vazirmatn, "SF Pro Text", system-ui, sans-serif';
  const MONO = '"JetBrains Mono", "SF Mono", ui-monospace, Menlo, monospace';

  // A photo wider than 16:9 (a panorama) sizes its frame and caption as a 16:9 photo of its height would, so the
  // caption never grows as tall as the photo.
  const WIDEST = 16 / 9;
  // JetBrains Mono advances every character 0.6 of its size, so a mono line's width is known without a canvas.
  const ADVANCE = 0.6;
  // Inter's capitals, A to Z, average 0.68 of its size (600 with the title's tracking, and 400); a line in capitals
  // measures 0.55 to 0.65, in lower case about 0.5. Counted at 0.68, a line in capitals fits its room.
  const INTER = 0.68;

  // The most letters the two typed lines can hold and still print whole, each on its one line, in either style and at
  // any border (Border None leaves the least room): the place (Label's title; in Rows beside the camera's name) and the
  // byline (date · credit: Label's words, or its title with no place; in Rows beside the exposure). d: { camera,
  // settings }, the photo's own, shown or not, so a later choice never pushes a line out.
  // shortcut: counted, not measured; a run of the widest letters (MMM…, WWW…) in Inter could still be cut. Measure the
  // typed words against the room if that matters.
  function limits(d) {
    const room = 100 - 2 * K.gap, n = (t) => Array.from(t || '').length;
    const beside = (t, k) => (t ? n(t) * ADVANCE * K[k] + K.side : 0);
    const fits = (left, lk) => Math.max(0, Math.floor(Math.min(room / (INTER * K.title), (room - beside(left, lk)) / (ADVANCE * K.foot))));
    return { place: fits(d.camera, 'name'), line: fits(d.settings, 'foot') };
  }

  // Label: the title (the place, else the byline), the words (the byline under a place), the foot; each one line, centred.
  function labelOf(d, room) {
    const said = [d.location, d.line].filter(Boolean);
    return [['title', said[0]], ['words', said[1]], ['foot', [d.camera, d.settings].filter(Boolean).join(SEP)]]
      .filter(([, text]) => text).map(([kind, text], i) => ({ kind, text, align: 'center', ink: !i, max: room }));
  }
  // Rows: two rows at most, each a left and a right side (`row`, dropped once placed).
  function rowsOf(d, room, u) {
    const wide = (ln) => Array.from(ln.text).length * ADVANCE * K[ln.kind] * u, gap = K.side * u;
    const alone = !d.camera && !d.settings, lines = [], led = {};
    [[d.camera && { kind: 'name', text: d.camera }, d.location && { kind: 'foot', text: d.location }],
      [d.settings && { kind: 'foot', text: d.settings }, d.line && { kind: 'foot', text: d.line }]]
      .filter(([l, r]) => l || r)
      .forEach(([l, r], row) => {
        [[l, 'left'], [r, alone ? 'left' : 'right']].forEach(([ln, align], side) => {
          if (ln) lines.push(Object.assign(ln, { align, row, ink: !led[side], max: room })), (led[side] = true);
        });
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

  // d: { camera, settings, location, line }; empty strings are hidden and leave no gap. Each line comes out as
  // { kind, text, y, x, align, ink, max }: its type (K[kind]), its baseline and edge, in ink or muted, and its widest.
  // Every line stays one line: the app keeps the typed ones within limits() above.
  // style 'label' (the owner's design, December 2026): every line centred under the photo, the words a person would say
  // over what the camera reports: the title, the place (Inter 600); the words, the byline, "December 2, 2026 · @majid"
  // (Inter), the title itself with no place; the foot, the camera's name and its exposure (mono). Whatever is missing,
  // the lines close up and the first one left leads, in ink.
  // style 'rows' (the owner's P): all mono, two rows on the line's edges: the camera's name (500, larger) and the place,
  // then the exposure and the byline. A side missing leaves its place empty, a row with nothing goes, each side's first line
  // is in ink, and with no camera details the right side starts at the left edge.
  // fit: [w, h], an Instagram shape. The paper grows to exactly that shape, the print centred on it.
  function layout(crop, border, d, radius = K.radius, fit = null, style = 'label') {
    const u = Math.min(crop.w, crop.h * WIDEST) / 100;
    const b = Math.round(border * u);
    // Lines stop 1.33% inside the photo's edges, and never nearer the paper's edge than the photo's gap to the first line.
    const inset = Math.max(b + Math.round(K.inset * u), Math.round(K.gap * u));
    const pw = crop.w + 2 * b, room = pw - 2 * inset;
    const lines = style === 'rows' ? rowsOf(d, room, u) : labelOf(d, room);
    let y = b + crop.h + K.gap * u;
    lines.forEach((ln, i) => {
      const prev = lines[i - 1];
      if (style === 'rows') {
        // A row's lines share a baseline: the first row's under the capitals of its largest type.
        if (!i) y += K.cap * Math.max(...lines.filter((l) => !l.row).map((l) => K[l.kind])) * u;
        else if (ln.row !== prev.row) y += K.row * u;
      } else y += (!i ? K.cap * K[ln.kind] : ln.kind === 'words' ? K.under : K.apart) * u;
      ln.y = Math.round(y);
      ln.x = ln.align === 'left' ? inset : ln.align === 'right' ? pw - inset : pw / 2;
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
    L.lines.forEach((ln) => {
      const title = ln.kind === 'title', mono = ln.kind === 'foot' || ln.kind === 'name';
      ctx.fillStyle = ln.ink ? c.ink : c.muted;
      ctx.font = (title ? 600 : ln.kind === 'name' ? 500 : 400) + ' ' + K[ln.kind] * u + 'px ' + (mono ? MONO : SANS);
      ctx.letterSpacing = title ? K.track * u + 'px' : '0px';
      ctx.textAlign = ln.align;
      const t = fit(ctx, ln.text, ln.max);
      ctx.direction = RTL.test(t) ? 'rtl' : 'ltr';
      ctx.fillText(t, ln.x, ln.y);
    });
    ctx.restore();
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

  // What an export carries and what it is called: the one place Remove metadata (clean) applies. src: the original file;
  // jpeg: its bytes when the export reuses them (the lossless path), else null and the export is drawn; framed: paper
  // around the photo; n: how many images (slices). Gives the lossless path's bytes, or the EXIF a drawn export embeds
  // (null for none), and one name per image, without its extension: "-clean" only on a file that carries no metadata.
  function output({ name, src, jpeg, clean, framed, n }) {
    if (jpeg) return { bytes: clean ? cleanJPEG(jpeg) : jpeg, names: [name + (clean ? '-clean' : '')] };
    return {
      exif: clean ? null : root.JPEG.exifFrom(src),
      names: Array.from({ length: n }, (_, i) => name + (n > 1 ? '-' + (i + 1) + 'of' + n : framed ? '-frame' : clean ? '-clean' : '')),
    };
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

  root.Frame = { MONO, SANS, smoothRect, str, fmtCamera, fmtArtist, fmtSettings, fmtDate, fmtTime, fmtWhen, taken, ratios, cropRect, clamp, turn, unturn, layout, limits, draw, jpegICC, pngICC, iccName, cleanJPEG, rawPreview, withOrientation, crc32, encodePNG, exportImage, output, sliceRects, fit, K, PAPERS };
})(typeof window !== 'undefined' ? window : globalThis);
