// Self-check for frame.js: node test.js
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
require('./frame.js');
const F = globalThis.Frame;

// Formatting
assert.equal(F.fmtSettings({ FocalLength: 18.3, FocalLengthIn35mmFormat: 28, FNumber: 2.8, ExposureTime: 1 / 60, ISO: 160 }), '28mm   ƒ/2.8   1/60s   ISO 160');
assert.equal(F.fmtSettings({ FNumber: 8, ExposureTime: 2, ISO: [1600] }), 'ƒ/8   2s   ISO 1600');
assert.equal(F.fmtSettings({ ExposureTime: 0.0003125 }), '1/3200s');
assert.equal(F.fmtSettings({}), '');
assert.equal(F.fmtCamera({ Make: 'RICOH IMAGING COMPANY, LTD.', Model: 'RICOH GR III' }), 'RICOH GR III');
assert.equal(F.fmtCamera({ Make: 'FUJIFILM', Model: 'X100V' }), 'FUJIFILM X100V');
const d = new Date(2026, 11, 2, 16, 8);
assert.equal(F.fmtDate(d), 'Dec 2, 2026');
assert.equal(F.fmtTime(d), '4:08 PM');

// Crop
assert.deepEqual(F.cropRect(6000, 4000, 0, 1, 3000, 2000), { x: 0, y: 0, w: 6000, h: 4000 });
assert.deepEqual(F.cropRect(6000, 4000, 1, 1, 0, 0), { x: 0, y: 0, w: 4000, h: 4000 });
assert.deepEqual(F.cropRect(6000, 4000, 1, 2, 9999, 9999), { x: 4000, y: 2000, w: 2000, h: 2000 });
assert.equal(F.ratios(4000, 6000)[2].label, '4:5');
assert.equal(F.ratios(6000, 4000)[2].label, '5:4');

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

// JPEG ICC: APP2 segments are joined in sequence order, even when stored out of order
const seg = (seq, bytes) => { const body = [...Buffer.from('ICC_PROFILE\0'), seq, 2, ...bytes]; return [0xff, 0xe2, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]; };
const jpeg = Uint8Array.from([0xff, 0xd8, ...seg(2, [3, 4]), ...seg(1, [1, 2]), 0xff, 0xda, 0, 2]);
assert.deepEqual([...F.jpegICC(jpeg)], [1, 2, 3, 4]);
assert.equal(F.jpegICC(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0, 2])), null);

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
  const p3 = readPNG(Buffer.from(await (await F.encodePNG(w, h, strips(), icc)).arrayBuffer()));
  assert.deepEqual(p3.types, ['IHDR', 'iCCP', 'IDAT', 'IEND']);
  const iccp = p3.chunks[1].data, nul = iccp.indexOf(0);
  assert.deepEqual([...zlib.inflateSync(iccp.subarray(nul + 2))], [...icc]);

  await assert.rejects(F.encodePNG(w, h + 1, strips(), null), /rows/);
  console.log('frame.js: all checks pass');
})().catch((e) => { console.error(e); process.exit(1); });
