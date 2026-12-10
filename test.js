// Self-check for frame.js: node test.js
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
require('./frame.js');
require('./jpeg.js'); // frame.js reads JPEG segments with JPEG.segments
const F = globalThis.Frame;

// A line too wide for the print ends in an ellipsis, cut between characters, never inside an emoji's two halves.
{
  const ctx = { measureText: (t) => ({ width: t.length * 10 }) };
  assert.equal(F.fit(ctx, 'Tehran', 60), 'Tehran');
  assert.equal(F.fit(ctx, '\u{1F600}\u{1F600}\u{1F600}\u{1F600}', 45), '\u{1F600}…');
}

// Formatting
assert.equal(F.fmtSettings({ FocalLength: 18.3, FocalLengthIn35mmFormat: 28, FNumber: 2.8, ExposureTime: 1 / 60, ISO: 160 }), '28mm   ƒ/2.8   1/60s   ISO 160');
assert.equal(F.fmtSettings({ FNumber: 8, ExposureTime: 2, ISO: [1600] }), 'ƒ/8   2s   ISO 1600');
assert.equal(F.fmtSettings({ ExposureTime: 0.0003125 }), '1/3200s');
assert.deepEqual([0.8, 0.6, 0.4, 1 / 3, 0.5, 10 / 13, 826 / 1e5, 1].map((t) => F.fmtSettings({ ExposureTime: t })), ['0.8s', '0.6s', '0.4s', '1/3s', '1/2s', '0.8s', '1/121s', '1s']);
assert.equal(F.fmtSettings({}), '');
assert.equal(F.fmtCamera({ Make: 'RICOH IMAGING COMPANY, LTD.', Model: 'RICOH GR III' }), 'RICOH GR III');
assert.equal(F.fmtCamera({ Make: 'FUJIFILM', Model: 'X100V' }), 'FUJIFILM X100V');
// The artist: EXIF Artist first, else the name in the Copyright, without the ©, the year or the rights
assert.equal(F.fmtArtist({ Artist: 'Ana Lima ', Copyright: 'Someone' }), 'Ana Lima');
assert.equal(F.fmtArtist({ Artist: null, Copyright: 'Majid Rouhi' }), 'Majid Rouhi');
assert.equal(F.fmtArtist({ Artist: '\0\0', Copyright: '© 2026 Ana Lima. All rights reserved.' }), 'Ana Lima');
assert.equal(F.fmtArtist({ Copyright: 'Copyright (c) 2020-2026 Ana Lima, all rights reserved' }), 'Ana Lima');
assert.equal(F.fmtArtist({}), '');
const d = new Date(2026, 11, 2, 16, 8);
assert.deepEqual(['mdy', 'my', 'md', 'iso', 'nope'].map((f) => F.fmtDate(d, f)), ['Dec 02, 2026', 'Dec 2026', 'December 02', '2026-12-02', 'Dec 02, 2026']);
assert.equal(F.fmtTime(d, 'h'), '4 PM');
assert.equal(F.fmtTime(new Date(2026, 0, 1, 0, 5), 'h'), '12 AM');
assert.equal(F.fmtTime(d, '12'), '4:08 PM');
assert.equal(F.fmtTime(d, '24'), '16:08');
assert.equal(F.fmtTime(new Date(2026, 0, 1, 0, 5), '12'), '12:05 AM');
assert.equal(F.fmtTime(new Date(2026, 0, 1, 12, 0), '12'), '12:00 PM');

// Crop
assert.deepEqual(F.cropRect(6000, 4000, 0, 1, 3000, 2000), { x: 0, y: 0, w: 6000, h: 4000 });
assert.deepEqual(F.cropRect(6000, 4000, 1, 1, 0, 0), { x: 0, y: 0, w: 4000, h: 4000 });
assert.deepEqual(F.cropRect(6000, 4000, 1, 2, 9999, 9999), { x: 4000, y: 2000, w: 2000, h: 2000 });
assert.deepEqual(F.ratios(true).map((r) => r.label), ['1:1', '4:5', '2:3', '9:16']);
assert.deepEqual(F.ratios(false).map((r) => r.label), ['1:1', '5:4', '3:2', '16:9']);
assert.equal(F.ratios(true)[1].value, 4 / 5);

// Turned and mirrored: the size swaps on a quarter turn, and a rect of the turned photo maps back onto the photo's own
// pixels, which the matrix carries back onto that rect.
{
  const at = ([a, b, c, d, e, f], x, y) => [a * x + c * y + e, b * x + d * y + f];
  for (let q = 0; q < 4; q++) {
    for (const flip of [false, true]) {
      const t = F.turn(400, 300, q, flip), r = { x: 10, y: 20, w: 100, h: 50 }, s = F.unturn(r, t.m);
      assert.deepEqual([t.W, t.H], q & 1 ? [300, 400] : [400, 300]);
      assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.w <= 400 && s.y + s.h <= 300 && s.w * s.h === 5000);
      const [x0, y0] = at(t.m, s.x, s.y), [x1, y1] = at(t.m, s.x + s.w, s.y + s.h);
      assert.deepEqual([Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)], [10, 20, 100, 50]);
    }
  }
  // A quarter turn clockwise puts the photo's top-left corner at the top right; a mirror, at the top right too.
  assert.deepEqual(at(F.turn(400, 300, 1).m, 0, 0), [300, 0]);
  assert.deepEqual(at(F.turn(400, 300, 0, true).m, 0, 0), [400, 0]);
  assert.deepEqual(F.unturn({ x: 10, y: 20, w: 100, h: 50 }, F.turn(400, 300, 1).m), { x: 20, y: 190, w: 50, h: 100 });
}

// Layout: no details means an even border; details add rows below the photo
const crop = { x: 0, y: 0, w: 1000, h: 800 };
const none = F.layout(crop, 4, {});
assert.deepEqual([none.W, none.H, none.b], [1080, 880, 40]);
const one = F.layout(crop, 4, { settings: '28mm' });
const two = F.layout(crop, 4, { camera: 'GR', settings: '28mm' });
assert.equal(one.lines.length, 1);
assert.equal(two.lines.length, 2);
assert.ok(two.H > one.H && one.H > none.H);
assert.equal(F.layout(crop, 0, {}).H, 800);
// As the reference: the camera name alone on top, the place stacked over the date on the bottom row's right
const ref = F.layout(crop, 6, { camera: 'RICOH GR III', location: 'Inselstraße, Leipzig', settings: '28mm', when: 'Dec 2, 2026 · 4:08 PM' });
assert.deepEqual(ref.lines.map((l) => [l.left || '', l.right || '', l.y]),
  [['RICOH GR III', '', 925], ['', 'Inselstraße, Leipzig', 983], ['28mm', 'Dec 2, 2026 · 4:08 PM', 1014]]);
assert.deepEqual([ref.inset, ref.H], [73, 1066]);
// Corners: the reference's 5.4% by default, adjustable, square when there's no border
assert.deepEqual([ref.r, F.layout(crop, 6, {}, 2).r, F.layout(crop, 0, {}, 8).r], [54, 20, 0]);
// Smooth corners: straight edges, each arc picking up where its easing leaves off, the curve starting (1 + s)·r from
// the corner; a box too small for that gives up smoothing first, then radius.
function corners(w, h, r, s) {
  const out = { lines: [], gaps: [], cur: null };
  F.smoothRect({
    moveTo: (x, y) => { out.cur = [x, y]; },
    lineTo: (x, y) => { out.lines.push([out.cur, [x, y]]); out.cur = [x, y]; },
    bezierCurveTo: (a, b, c, d, x, y) => { out.cur = [x, y]; },
    arc: (x, y, rr, t0, t1) => { out.gaps.push(Math.hypot(x + rr * Math.cos(t0) - out.cur[0], y + rr * Math.sin(t0) - out.cur[1])); out.cur = [x + rr * Math.cos(t1), y + rr * Math.sin(t1)]; },
    closePath: () => {},
  }, 0, 0, w, h, r, s);
  return out;
}
for (const [w, h, r, s, p] of [[1000, 800, 54, 0.9, 102.6], [1000, 800, 54, 0, 54], [100, 60, 20, 0.9, 30], [10, 10, 8, 0.9, 5]]) {
  const c = corners(w, h, r, s);
  assert.ok(c.gaps.length === 4 && c.gaps.every((g) => g < 1e-9));
  assert.ok(c.lines.every(([[x0, y0], [x1, y1]]) => Math.abs(x0 - x1) < 1e-9 || Math.abs(y0 - y1) < 1e-9));
  assert.ok(Math.abs(c.lines[0][1][0] - (w - p)) < 1e-9 && Math.abs(c.cur[0] - p) < 1e-9); // in at w - p, out at p
}
// Fit: the paper grows to exactly the shape, never taller, with the print centred and its own size unchanged
for (const [fw, fh] of [[1, 1], [4, 5], [3, 4], [9, 16]]) {
  const f = F.layout(crop, 6, { camera: 'GR', settings: '28mm' }, undefined, [fw, fh]), p = F.layout(crop, 6, { camera: 'GR', settings: '28mm' });
  assert.equal(f.W * fh, f.H * fw);
  assert.ok(f.W >= p.W && f.H >= p.H && (f.W - p.W < fw || f.H - p.H < fh)); // tight on one side
  assert.deepEqual([f.pw, f.ph, f.ox, f.oy, f.lines], [p.W, p.H, (f.W - p.W) >> 1, (f.H - p.H) >> 1, p.lines]);
}
assert.deepEqual([none.ox, none.oy, none.pw], [0, 0, none.W]);

// No place: settings and date share the row under the camera name
assert.deepEqual(F.layout(crop, 6, { camera: 'GR', settings: '28mm', when: 'Dec 2' }).lines.map((l) => l.y), [925, 983]);

// Every set of details keeps the reference's grid: [left, right] by row, top to bottom
{
  const D = { camera: 'GR', artist: '@me', settings: '28mm', location: 'Leipzig', when: 'Dec 2' };
  const rows = (keys, d = D) => F.layout(crop, 6, Object.fromEntries(keys.map((k) => [k, d[k]]))).lines.map((l) => [l.left || '', l.right || '']);
  // The artist beside the camera name, over the reference's rows
  assert.deepEqual(rows(['camera', 'artist', 'settings', 'location', 'when']), [['GR', '@me'], ['', 'Leipzig'], ['28mm', 'Dec 2']]);
  // Without the settings, the artist takes their place
  assert.deepEqual(rows(['camera', 'artist', 'location', 'when']), [['GR', ''], ['', 'Leipzig'], ['@me', 'Dec 2']]);
  // Without a camera, the two columns pair up
  assert.deepEqual(rows(['artist', 'settings', 'location', 'when']), [['@me', 'Leipzig'], ['28mm', 'Dec 2']]);
  // Nothing small on the left: the place moves left under the camera name; a lone right line shares the camera's row
  assert.deepEqual(rows(['camera', 'location', 'when']), [['GR', ''], ['Leipzig', 'Dec 2']]);
  assert.deepEqual(rows(['camera', 'when']), [['GR', 'Dec 2']]);
  // Nothing on the left: no line sits alone on the right
  assert.deepEqual(rows(['location', 'when']), [['Leipzig', 'Dec 2']]);
  assert.deepEqual(rows(['when']), [['Dec 2', '']]);
  // A place too long to share the settings' row gets its own, as the reference's
  const long = Object.assign({}, D, { settings: '120mm   ƒ/22   1/8000s   ISO 102400', location: 'Avenida de los Insurgentes Sur, Ciudad' });
  assert.deepEqual(rows(['camera', 'settings', 'location'], long), [['GR', ''], ['', long.location], [long.settings, '']]);
}
// A panorama is framed as a 16:9 photo of its height; with no border the text keeps the photo-to-text gap from the edge
assert.equal(F.layout({ x: 0, y: 0, w: 3000, h: 1000 }, 6, {}).b, Math.round(6 * 1000 * 16 / 9 / 100));
assert.deepEqual([F.layout(crop, 0, { camera: 'GR' }).inset, F.layout(crop, 3, { camera: 'GR' }).inset], [43, 43]);

// Slices: equal parts in reading order, covering the crop exactly on whole pixels
{
  const parts = F.sliceRects({ x: 10, y: 20, w: 1000, h: 400 }, 3, 2);
  assert.equal(parts.length, 6);
  assert.deepEqual(parts.slice(0, 3).map((r) => [r.x, r.w]), [[10, 333], [343, 334], [677, 333]]);
  assert.deepEqual([parts[3].y, parts[3].h, parts[0].h], [220, 200, 200]);
  assert.equal(parts.slice(0, 3).reduce((n, r) => n + r.w, 0), 1000);
  assert.deepEqual(F.sliceRects({ x: 0, y: 0, w: 5, h: 5 }, 1, 1), [{ x: 0, y: 0, w: 5, h: 5 }]);
}

// JPEG ICC: APP2 segments are joined in sequence order, even when stored out of order
const seg = (seq, bytes) => { const body = [...Buffer.from('ICC_PROFILE\0'), seq, 2, ...bytes]; return [0xff, 0xe2, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]; };
const jpeg = Uint8Array.from([0xff, 0xd8, ...seg(2, [3, 4]), ...seg(1, [1, 2]), 0xff, 0xda, 0, 2]);
assert.deepEqual([...F.jpegICC(jpeg)], [1, 2, 3, 4]);
assert.equal(F.jpegICC(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0, 2])), null);
assert.deepEqual([...F.jpegICC(Uint8Array.from([0xff, 0xd8, 0xff, ...seg(1, [5]), 0xff, 0xda, 0, 2]))], [5]); // a fill byte before the marker

// ICC descriptions: a v2 'desc' (ASCII) and a v4 'mluc' (UTF-16, as Apple's Display P3 profile)
{
  const profile = (tag) => { const b = Buffer.alloc(144 + tag.length); b.writeUInt32BE(1, 128); b.write('desc', 132, 'latin1'); b.writeUInt32BE(144, 136); b.writeUInt32BE(tag.length, 140); tag.copy(b, 144); return new Uint8Array(b); };
  const v2 = Buffer.concat([Buffer.from('desc\0\0\0\0', 'latin1'), Buffer.from([0, 0, 0, 5]), Buffer.from('sRGB\0', 'latin1')]);
  const text = Buffer.from('Display P3', 'utf16le').swap16();
  const v4 = Buffer.concat([Buffer.from('mluc\0\0\0\0', 'latin1'), Buffer.from([0, 0, 0, 1, 0, 0, 0, 12]), Buffer.from('enUS', 'latin1'), Buffer.from([0, 0, 0, text.length, 0, 0, 0, 28]), text]);
  assert.deepEqual([F.iccName(profile(v2)), F.iccName(profile(v4)), F.iccName(Uint8Array.of(1, 2))], ['sRGB', 'Display P3', '']);
}

// JPEG cleaning: drops EXIF, XMP, comments and what follows the image; keeps tables, ICC, Adobe and the data
{
  const seg = (m, text, extra = []) => { const body = [...Buffer.from(text, 'latin1'), ...extra]; return [0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]; };
  const kept = [...seg(0xdb, 'Q'), ...seg(0xe2, 'ICC_PROFILE\0', [1, 1, 9]), ...seg(0xee, 'Adobe', [0]), ...seg(0xc0, 'F'), ...seg(0xc4, 'H')];
  const scan = [0xff, 0xda, 0, 3, 1, 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd9];
  const jpeg = Uint8Array.from([0xff, 0xd8, ...seg(0xe0, 'JFIF\0'), ...seg(0xe1, 'Exif\0\0GPS'), ...kept.slice(0, 5), ...seg(0xfe, 'comment'),
    ...seg(0xe1, 'http://ns.adobe.com/xap/1.0/\0'), ...kept.slice(5), ...seg(0xe2, 'MPF\0'), ...scan, 0xff, 0xd8, 0xff, 0xe1, 0, 4, 1, 2, 0xff, 0xd9]);
  assert.deepEqual([...F.cleanJPEG(jpeg)], [0xff, 0xd8, ...kept, ...scan]);
  assert.equal(F.cleanJPEG(Uint8Array.from([0x89, 0x50])), null);
  assert.equal(F.cleanJPEG(Uint8Array.from([0xff, 0xd8, ...seg(0xe1, 'Exif'), 0xff, 0xda, 0, 2, 1])), null); // no end: refuse, don't guess
}

// DNG: picks the embedded JPEG preview (not the CFA raw data) and the RAW's orientation
{
  const b = Buffer.alloc(182);
  const entry = (p, tag, type, cnt, val) => { b.writeUInt16LE(tag, p); b.writeUInt16LE(type, p + 2); b.writeUInt32LE(cnt, p + 4); type === 3 ? b.writeUInt16LE(val, p + 8) : b.writeUInt32LE(val, p + 8); };
  b.write('II', 0, 'latin1'); b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4);
  b.writeUInt16LE(2, 8); entry(10, 274, 3, 1, 6); entry(22, 330, 4, 2, 38); // IFD0: orientation, two SubIFDs
  b.writeUInt32LE(46, 38); b.writeUInt32LE(100, 42);
  const sub = (off, photometric, start, len) => { b.writeUInt16LE(4, off); entry(off + 2, 259, 3, 1, 7); entry(off + 14, 262, 3, 1, photometric); entry(off + 26, 273, 4, 1, start); entry(off + 38, 279, 4, 1, len); };
  sub(46, 6, 154, 8); // the preview
  sub(100, 32803, 162, 20); // the CFA raw data: bigger, but must be skipped
  Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 2, 0xff, 0xd9]).copy(b, 154);
  Buffer.from([0xff, 0xd8]).copy(b, 162);
  const raw = F.rawPreview(new Uint8Array(b));
  assert.equal(raw.orientation, 6);
  assert.deepEqual([...raw.jpeg], [0xff, 0xd8, 0xff, 0xdb, 0, 2, 0xff, 0xd9]);
  const turned = F.withOrientation(raw.jpeg, 6);
  assert.deepEqual([...turned.subarray(0, 4)], [0xff, 0xd8, 0xff, 0xe1]);
  assert.equal(turned[2 + 29], 6);
  assert.deepEqual([...turned.subarray(38)], [0xff, 0xdb, 0, 2, 0xff, 0xd9]);
  assert.equal(F.withOrientation(raw.jpeg, 1), raw.jpeg);
  assert.equal(F.rawPreview(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])), null);
}

// PNG: decodes back to the exact pixels, and holds no chunk but IHDR, the colour tag, IDAT and IEND
function readPNG(buf) {
  const chunks = [];
  for (let i = 8; i < buf.length;) {
    const len = buf.readUInt32BE(i), type = buf.toString('latin1', i + 4, i + 8), data = buf.subarray(i + 8, i + 8 + len);
    assert.equal(buf.readUInt32BE(i + 8 + len), F.crc32(buf.subarray(i + 4, i + 8 + len)), 'CRC of ' + type);
    chunks.push({ type, data });
    i += 12 + len;
  }
  const w = chunks[0].data.readUInt32BE(0), h = chunks[0].data.readUInt32BE(4);
  const raw = zlib.inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const px = Buffer.alloc(w * h * 3), stride = w * 3;
  for (let y = 0; y < h; y++) {
    assert.equal(raw[y * (stride + 1)], 2);
    for (let x = 0; x < stride; x++) px[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + (y ? px[(y - 1) * stride + x] : 0)) & 255;
  }
  return { w, h, px, types: [...new Set(chunks.map((c) => c.type))], chunks };
}

(async () => {
  const w = 5, h = 7, rgba = new Uint8ClampedArray(w * h * 4).map((_, i) => (i * 37 + (i >> 3)) & 255);
  const strips = async function* () { yield rgba.subarray(0, w * 4 * 3); yield rgba.subarray(w * 4 * 3); };
  const png = Buffer.from(await (await F.encodePNG(w, h, strips(), null)).arrayBuffer());
  const out = readPNG(png);
  assert.deepEqual([out.w, out.h], [w, h]);
  assert.deepEqual(out.types, ['IHDR', 'sRGB', 'IDAT', 'IEND']);
  assert.deepEqual([...out.px], [...rgba].filter((_, i) => i % 4 !== 3));

  const icc = Uint8Array.from({ length: 300 }, (_, i) => i & 255);
  const p3png = Buffer.from(await (await F.encodePNG(w, h, strips(), icc)).arrayBuffer()), p3 = readPNG(p3png);
  assert.deepEqual(p3.types, ['IHDR', 'iCCP', 'IDAT', 'IEND']);
  const iccp = p3.chunks[1].data, nul = iccp.indexOf(0);
  assert.deepEqual([...zlib.inflateSync(iccp.subarray(nul + 2))], [...icc]);
  // Reading a PNG's profile back: the one embedded, null without one
  assert.deepEqual([...await F.pngICC(new Uint8Array(p3png))], [...icc]);
  assert.equal(await F.pngICC(new Uint8Array(png)), null);

  // Keeping metadata: an eXIf chunk with the TIFF, before the image data
  const kept = readPNG(Buffer.from(await (await F.encodePNG(w, h, strips(), null, Uint8Array.from([...Buffer.from('Exif\0\0', 'latin1'), 77, 77, 0, 42]))).arrayBuffer()));
  assert.deepEqual(kept.types, ['IHDR', 'sRGB', 'eXIf', 'IDAT', 'IEND']);
  assert.deepEqual([...kept.chunks[2].data], [77, 77, 0, 42]);

  await assert.rejects(F.encodePNG(w, h + 1, strips(), null), /rows/);
  console.log('frame.js: all checks pass');
})().catch((e) => { console.error(e); process.exit(1); });
