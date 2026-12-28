// Self-check for jpeg.js: node test-jpeg.js
// Decoding uses test/jpeg-decoder.js, jpeg-js 0.4.4's lib/decoder.js as published (Apache-2.0; tests only, never shipped).
// The real-photo checks read every file in samples/ (git ignores it: put your own camera JPEGs and DNGs there).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
require('./jpeg.js');
const J = globalThis.JPEG;
const exifr = require('./vendor/exifr.umd.js');
const SAMPLES = __dirname + '/samples', REAL = fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES).map((f) => SAMPLES + '/' + f).filter((f) => fs.statSync(f).isFile()) : []; // not samples/auto/ (test-auto.js's)
const decode = require('./test/jpeg-decoder.js');

const bytesOf = async (blob) => Buffer.from(await (await blob).arrayBuffer());
const stripsOf = (rgba, w, heights) => async function* () { let o = 0; for (const h of heights) { yield rgba.subarray(o, o + w * h * 4); o += w * h * 4; } };
const grey = (w, h) => stripsOf(new Uint8ClampedArray(w * h * 4).fill(128), w, [h])();

// Segments up to and including SOS as [marker, body]; also checks the scan's byte stuffing, its restart markers (RST0..7
// in turn, one after each MCU row but the last; segments.rst counts them) and the final EOI.
function segments(buf) {
  const out = [];
  assert.deepEqual([...buf.subarray(0, 2)], [0xff, 0xd8]);
  let i = 2;
  for (;;) {
    assert.equal(buf[i], 0xff);
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    out.push([m, buf.subarray(i + 4, i + 2 + len)]);
    i += 2 + len;
    if (m === 0xda) break;
  }
  let rst = 0;
  for (; i < buf.length - 2; i++) {
    if (buf[i] !== 0xff) continue;
    if (buf[i + 1] === 0xd0 + (rst & 7)) rst++;
    else assert.equal(buf[i + 1], 0, 'unstuffed FF at ' + i);
    i++;
  }
  assert.deepEqual([...buf.subarray(-2)], [0xff, 0xd9]);
  segments.rst = rst;
  return out;
}

// Tiny TIFF writer and reader for the EXIF checks. An entry is [tag, type, values]: a string for ASCII, numbers
// (a rational as two), or { ifd: k } for IFD k's offset. ifds[1] is IFD0's next IFD (the thumbnail).
const TYPES = { 1: ['Uint8', 1], 2: ['Uint8', 1], 3: ['Uint16', 2], 4: ['Uint32', 4], 5: ['Uint32', 4], 6: ['Int8', 1], 7: ['Uint8', 1], 8: ['Int16', 2], 9: ['Int32', 4], 10: ['Int32', 4], 11: ['Float32', 4], 12: ['Float64', 8] };
const per = (type) => (type === 5 || type === 10 ? 2 : 1);
function buildTIFF(le, ifds) {
  const b = new Uint8Array(4096), v = new DataView(b.buffer), offs = [];
  b.set(le ? [0x49, 0x49, 42, 0] : [0x4d, 0x4d, 0, 42]);
  v.setUint32(4, 8, le);
  let end = 8;
  for (const e of ifds) { offs.push(end); end += 6 + 12 * e.length; }
  ifds.forEach((entries, k) => {
    v.setUint16(offs[k], entries.length, le);
    entries.forEach(([tag, type, val], i) => {
      const p = offs[k] + 2 + 12 * i, [name, n] = TYPES[type];
      const vals = typeof val === 'string' ? [...Buffer.from(val + '\0', 'latin1')] : val.map((x) => (typeof x === 'object' ? offs[x.ifd] : x));
      let at = p + 8;
      v.setUint16(p, tag, le); v.setUint16(p + 2, type, le); v.setUint32(p + 4, vals.length / per(type), le);
      if (vals.length * n > 4) { v.setUint32(p + 8, end, le); at = end; end += (vals.length * n + 1) & ~1; }
      vals.forEach((x, j) => v['set' + name](at + j * n, x, le));
    });
    v.setUint32(offs[k] + 2 + 12 * entries.length, k === 0 && ifds.length > 1 ? offs[1] : 0, le);
  });
  return b.slice(0, end);
}
function readTIFF(t) { // { ifd0, exif, gps }, each { tag: [type, ...values], next }
  const le = t[0] === 0x49, v = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const ifd = (o) => {
    const out = {}, n = v.getUint16(o, le);
    for (let i = 0; i < n; i++) {
      const p = o + 2 + 12 * i, type = v.getUint16(p + 2, le);
      if (!TYPES[type]) continue;
      const [name, size] = TYPES[type], cnt = v.getUint32(p + 4, le) * per(type), at = cnt * size > 4 ? v.getUint32(p + 8, le) : p + 8;
      out[v.getUint16(p, le)] = [type, ...Array.from({ length: cnt }, (_, j) => v['get' + name](at + j * size, le))];
    }
    out.next = v.getUint32(o + 2 + 12 * n, le);
    return out;
  };
  const ifd0 = ifd(v.getUint32(4, le));
  return { ifd0, exif: ifd0[0x8769] ? ifd(ifd0[0x8769][1]) : {}, gps: ifd0[0x8825] ? ifd(ifd0[0x8825][1]) : {} };
}
const tiffOf = (buf) => (buf[0] === 0xff ? segments(Buffer.from(buf.buffer, buf.byteOffset, buf.length)).find(([m, b]) => m === 0xe1 && b.toString('latin1', 0, 6) === 'Exif\0\0')[1].subarray(6) : buf);
const pick = (o, keep = () => true) => Object.fromEntries(Object.entries(o).filter(([k, v]) => k !== 'next' && keep(+k, v)));
// What exifFrom must keep: the named IFD0 tags plus Orientation 1, the Exif IFD bar MakerNote, Interop and big UNDEFINEDs, all of GPS.
function expected(src) {
  return {
    ifd0: { ...pick(src.ifd0, (k) => [0x010e, 0x010f, 0x0110, 0x0131, 0x0132, 0x013b, 0x8298].includes(k)), 0x0112: [3, 1] },
    exif: pick(src.exif, (k, [type, ...vals]) => k !== 0x927c && k !== 0xa005 && !(type === 7 && vals.length > 64)),
    gps: pick(src.gps),
  };
}
function checkRebuilt(src, ex) {
  assert.equal(Buffer.from(ex.subarray(0, 8)).toString('latin1'), 'Exif\0\0MM');
  const out = readTIFF(ex.subarray(6)), want = expected(readTIFF(tiffOf(src)));
  assert.equal(out.ifd0.next, 0, 'no thumbnail IFD');
  assert.deepEqual(pick(out.ifd0, (k) => k !== 0x8769 && k !== 0x8825), want.ifd0);
  assert.deepEqual(pick(out.exif), want.exif);
  assert.deepEqual(pick(out.gps), want.gps);
}
// exifr reads the same camera, settings, time and place from our export as from the original, and Orientation 1.
async function checkExifr(src, icc) {
  const jpg = await bytesOf(J.encode(16, 16, grey(16, 16), { exif: J.exifFrom(src), icc }));
  const opts = { translateValues: false };
  const a = await exifr.parse(Buffer.from(src), opts), b = await exifr.parse(jpg, opts);
  for (const k of ['Make', 'Model', 'DateTimeOriginal', 'ExposureTime', 'FNumber', 'ISO', 'FocalLength', 'LensModel', 'latitude', 'longitude']) assert.deepEqual(b[k], a[k], k);
  assert.equal(b.Orientation, 1);
  return a;
}

(async () => {
  // Encoding: odd size, uneven strips; decodes to the right size and close to the source
  const w = 37, h = 23, rgba = new Uint8ClampedArray(w * h * 4);
  let seed = 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const i = (y * w + x) * 4, noise = ((seed >>> 16) / 65536 - 0.5) * 6;
      rgba.set([40 + x * 4 + noise, 60 + y * 6 + noise, 200 - x * 2 - y * 2 + noise, 255], i);
    }
  }
  const jpg = await bytesOf(J.encode(w, h, stripsOf(rgba, w, [10, 7, 6])()));
  const sof = segments(jpg).find(([m]) => m === 0xc0)[1];
  assert.equal(segments.rst, 1, 'a restart marker between the two MCU rows');
  assert.deepEqual([sof.readUInt16BE(1), sof.readUInt16BE(3), sof[7], sof[10], sof[13]], [h, w, 0x22, 0x11, 0x11]);
  const img = decode(jpg, { useTArray: true });
  assert.deepEqual([img.width, img.height], [w, h]);
  let se = 0;
  for (let i = 0; i < rgba.length; i++) if (i % 4 !== 3) se += (img.data[i] - rgba[i]) ** 2;
  const psnr = 10 * Math.log10(255 * 255 / (se / (w * h * 3)));
  assert.ok(psnr > 38, 'PSNR ' + psnr.toFixed(2));
  console.log('jpeg.js: PSNR at q92, 37x23 in strips of 10, 7 and 6 rows: ' + psnr.toFixed(2) + ' dB');
  // 4:4:4 (full): one 8x8 block each of Y, Cb and Cr per MCU, so 3 MCU rows here and 2 markers; closer to the source
  const jpg4 = await bytesOf(J.encode(w, h, stripsOf(rgba, w, [10, 7, 6])(), { full: true }));
  const sof4 = segments(jpg4).find(([m]) => m === 0xc0)[1];
  assert.equal(segments.rst, 2);
  assert.deepEqual([sof4.readUInt16BE(1), sof4.readUInt16BE(3), sof4[7], sof4[10], sof4[13]], [h, w, 0x11, 0x11, 0x11]);
  assert.equal(segments(jpg4).find(([m]) => m === 0xdd)[1].readUInt16BE(0), Math.ceil(w / 8));
  const psnrOf = (buf, src, wd, ht) => {
    const d = decode(buf, { useTArray: true });
    assert.deepEqual([d.width, d.height], [wd, ht]);
    let e = 0;
    for (let i = 0; i < src.length; i++) if (i % 4 !== 3) e += (d.data[i] - src[i]) ** 2;
    return 10 * Math.log10(255 * 255 / (e / (wd * ht * 3)));
  };
  assert.ok(psnrOf(jpg4, rgba, w, h) > psnr, '4:4:4 ' + psnrOf(jpg4, rgba, w, h).toFixed(2) + ' dB');
  // Colour detail 4:2:0 averages away: 1px red and blue stripes keep their colour at 4:4:4
  const sw = 32, stripes = new Uint8ClampedArray(sw * sw * 4).map((_, i) => [x => (x & 1 ? 255 : 0), () => 0, x => (x & 1 ? 0 : 255), () => 255][i & 3]((i >> 2) % sw));
  const p420 = psnrOf(await bytesOf(J.encode(sw, sw, stripsOf(stripes, sw, [sw])())), stripes, sw, sw);
  const p444 = psnrOf(await bytesOf(J.encode(sw, sw, stripsOf(stripes, sw, [sw])(), { full: true })), stripes, sw, sw);
  assert.ok(p444 > p420 + 15, 'stripes: 4:2:0 ' + p420.toFixed(2) + ' dB, 4:4:4 ' + p444.toFixed(2) + ' dB');
  console.log('jpeg.js: 1px red and blue stripes at q92: ' + p420.toFixed(2) + ' dB at 4:2:0, ' + p444.toFixed(2) + ' dB at 4:4:4');
  await assert.rejects(J.encode(w, h + 1, stripsOf(rgba, w, [10, 7, 6])()), /rows/);
  await assert.rejects(J.encode(w, h - 1, stripsOf(rgba, w, [10, 7, 6])()), /rows/);
  await assert.rejects(J.encode(w, h, stripsOf(rgba, w, [10.5])()), /whole rows/);

  // Restart markers: every MCU row encodes on its own (the workers' pieces), so however the rows come, the bytes are the
  // same; 300 rows are 19 MCU rows, 18 markers, RST0..7 round twice and more, and the interval (DRI) is one MCU row
  const tall = new Uint8ClampedArray(w * 300 * 4).map((_, i) => (i * 2654435761) >>> 24);
  const once = await bytesOf(J.encode(w, 300, stripsOf(tall, w, [300])()));
  assert.deepEqual(once, await bytesOf(J.encode(w, 300, stripsOf(tall, w, [5, 64, 100, 1, 130])())));
  assert.equal(segments(once).find(([m]) => m === 0xdd)[1].readUInt16BE(0), Math.ceil(w / 16));
  assert.equal(segments.rst, 18);
  assert.deepEqual([decode(once, { useTArray: true })].map((d) => [d.width, d.height]), [[w, 300]]);
  const seen = []; await J.encode(w, 300, stripsOf(tall, w, [300])(), { onProgress: (p) => seen.push(p) });
  assert.deepEqual(seen, [64, 128, 192, 256, 300].map((n) => n / 300));
  // ... and at 4:4:4: 38 MCU rows of 8, 37 markers, an interval of ceil(37 / 8) MCUs
  const once4 = await bytesOf(J.encode(w, 300, stripsOf(tall, w, [300])(), { full: true }));
  assert.deepEqual(once4, await bytesOf(J.encode(w, 300, stripsOf(tall, w, [5, 64, 100, 1, 130])(), { full: true })));
  assert.equal(segments(once4).find(([m]) => m === 0xdd)[1].readUInt16BE(0), Math.ceil(w / 8));
  assert.equal(segments.rst, 37);
  assert.ok(psnrOf(once4, tall, w, 300) > 0);

  // Workers: a fresh jpeg.js that sees a page (document.currentScript) and a Worker hires fakes. Fakes running jpeg.js's
  // own worker handler, answering late and out of order, give the page's bytes, at 4:2:0 and 4:4:4. A worker of a deploy
  // before 4:4:4 (its handler read an array, and knew no full) fails on today's message: that export fails, the next is
  // encoded on the page; it never writes 4:2:0 under a 4:4:4 header. Fakes whose script can't load fail at once, as a browser's do, before any job
  // (the page encodes it all) or after the first jobs went out (the export fails, never waits forever, and the next is
  // encoded on the page). An export the fakes left waiting fails after 2s here.
  {
    const withWorkers = (Fake) => {
      delete require.cache[require.resolve('./jpeg.js')];
      globalThis.document = { currentScript: { src: 'jpeg.js' } };
      require('./jpeg.js');
      const K = globalThis.JPEG;
      globalThis.JPEG = J; delete globalThis.document;
      globalThis.Worker = Fake; // read at the first encode
      return K;
    };
    const within = (p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('encode still waiting after 2s')), 2000); })]).finally(() => clearTimeout(t)); };
    const later = (rgba, w, rows) => async function* () { for (let y = 0; y < rows; y += 50) { await new Promise((r) => setTimeout(r, 5)); yield rgba.subarray(y * w * 4, Math.min(rows, y + 50) * w * 4); } };
    let hired = 0;
    const SRC = fs.readFileSync(__dirname + '/jpeg.js', 'utf8');
    const workerOf = (old) => class {
      constructor() {
        hired++;
        const g = { WorkerGlobalScope: { [Symbol.hasInstance]: () => true }, Uint8Array, Float64Array, Int32Array };
        g.postMessage = (out) => setTimeout(() => this.onmessage({ data: out }), (out.length * 7) % 5);
        vm.runInNewContext(SRC, g);
        if (old) g.onmessage = ({ data: [wd, rgba, first, q] }) => { const out = g.JPEG.scan(wd, rgba, first, q); g.postMessage(out, [out.buffer]); };
        this.g = g;
      }
      postMessage(data) { try { this.g.onmessage({ data }); } catch (err) { setTimeout(() => this.onerror({ message: err.message, preventDefault() {} })); } } // as a browser reports a worker's throw
      terminate() {}
    };
    const Late = workerOf(false);
    assert.deepEqual(await bytesOf(within(withWorkers(Late).encode(w, 300, stripsOf(tall, w, [300])()))), once);
    assert.deepEqual(await bytesOf(within(withWorkers(Late).encode(w, 300, stripsOf(tall, w, [300])(), { full: true }))), once4);
    assert.ok(hired > 0, 'the workers were hired');
    const Old = withWorkers(workerOf(true));
    await assert.rejects(within(Old.encode(w, 300, stripsOf(tall, w, [300])(), { full: true })), /iterable/);
    assert.deepEqual(await bytesOf(within(Old.encode(w, 300, stripsOf(tall, w, [300])(), { full: true }))), once4);
    const Dead = class { constructor() { setTimeout(() => this.onerror && this.onerror({ preventDefault() {} })); } postMessage() {} terminate() {} };
    assert.deepEqual(await bytesOf(within(withWorkers(Dead).encode(w, 300, later(tall, w, 300)()))), once);
    const K = withWorkers(Dead);
    await assert.rejects(within(K.encode(w, 300, stripsOf(tall, w, [300])())), /a worker failed/);
    assert.deepEqual(await bytesOf(within(K.encode(w, 300, stripsOf(tall, w, [300])()))), once);
    delete globalThis.Worker;
  }

  // Segments: nothing but tables without metadata; APP1 as given, first; ICC split into APP2 chunks
  const markers = (buf) => segments(buf).map(([m]) => m);
  assert.deepEqual(markers(await bytesOf(J.encode(w, h, grey(w, h)))), [0xdb, 0xc0, 0xc4, 0xdd, 0xda]);
  const icc = Uint8Array.from({ length: 70000 }, (_, i) => (i * 7) & 255);
  const exif = Uint8Array.from(Buffer.from('Exif\0\0MM\0\x2a\0\0\0\x08\0\0\0\0\0\0', 'latin1'));
  const both = segments(await bytesOf(J.encode(w, h, grey(w, h), { icc, exif })));
  assert.deepEqual(both.map(([m]) => m), [0xe1, 0xe2, 0xe2, 0xdb, 0xc0, 0xc4, 0xdd, 0xda]);
  const app2 = both.filter(([m]) => m === 0xe2).map(([, b]) => b);
  assert.deepEqual(app2.map((b) => [b.toString('latin1', 0, 12), b[12], b[13]]), [['ICC_PROFILE\0', 1, 2], ['ICC_PROFILE\0', 2, 2]]);
  assert.deepEqual(Buffer.concat(app2.map((b) => b.subarray(14))), Buffer.from(icc));
  assert.deepEqual(both[0][1], Buffer.from(exif));
  assert.deepEqual(markers(await bytesOf(J.encode(w, h, grey(w, h), { exif }))), [0xe1, 0xdb, 0xc0, 0xc4, 0xdd, 0xda]);
  await assert.rejects(J.encode(w, h, grey(w, h), { exif: Uint8Array.of(1, 2, 3, 4, 5, 6, 7) }), /Exif/);

  // EXIF: rebuilt big-endian, with each kept tag's type and values; the same from LE, BE and inside a JPEG
  const ifds = [
    [[0x0100, 3, [160]], [0x010e, 2, 'A stair tower'], [0x010f, 2, 'RICOH IMAGING COMPANY, LTD.'], [0x0110, 2, 'RICOH GR III'], [0x0112, 3, [6]], [0x0131, 2, 'GR III Ver. 2.10'],
      [0x0132, 2, '2026:12:02 16:08:00'], [0x013b, 2, 'Someone'], [0x8298, 2, 'Someone 2026'], [0x8769, 4, [{ ifd: 2 }]], [0x8825, 4, [{ ifd: 3 }]], [0xc634, 1, new Array(300).fill(9)]],
    [[0x0201, 4, [0]], [0x0202, 4, [0]]], // the thumbnail
    [[0x829a, 5, [1, 60]], [0x829d, 5, [28, 10]], [0x8827, 3, [160]], [0x9000, 7, [0x30, 0x32, 0x33, 0x32]], [0x9003, 2, '2026:12:02 16:08:00'],
      [0x9204, 10, [-1, 3]], [0x920a, 5, [183, 10]], [0x9214, 3, [1, 2, 3, 4]], [0x927c, 7, new Array(100).fill(1)], [0x9286, 7, new Array(65).fill(2)],
      [0xa002, 4, [6000]], [0xa005, 4, [{ ifd: 4 }]], [0xa40b, 7, new Array(64).fill(3)], [0xa434, 2, 'GR LENS 18.3mm F2.8'],
      [0xc000, 6, [-1, 2, -3]], [0xc001, 8, [-2, 3, -4]], [0xc002, 9, [-5, 70000]], [0xc003, 10, [-7, 2, 9, -4]], [0xc004, 1, [1, 2, 3, 4, 5]]],
    [[0x0000, 1, [2, 3, 0, 0]], [0x0001, 2, 'N'], [0x0002, 5, [51, 1, 20, 1, 4776, 100]], [0x0003, 2, 'E'], [0x0004, 5, [12, 1, 23, 1, 1176, 100]]],
    [[0x0001, 2, 'R98']], // Interop
  ];
  const le = buildTIFF(true, ifds), ex = J.exifFrom(le);
  checkRebuilt(le, ex);
  assert.deepEqual(J.exifFrom(buildTIFF(false, ifds)), ex);
  const app1 = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), le]);
  const inJPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xe1, (app1.length + 2) >> 8, (app1.length + 2) & 255]), app1, Buffer.from([0xff, 0xda, 0, 2, 0xff, 0xd9])]);
  assert.deepEqual(J.exifFrom(new Uint8Array(inJPEG)), ex);
  assert.deepEqual(le, buildTIFF(true, ifds), 'the source is left as it was');
  assert.ok((await checkExifr(le, icc)).latitude);
  assert.equal(J.exifFrom(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 0, 2])), null); // a JPEG without EXIF
  assert.equal(J.exifFrom(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])), null);
  assert.equal(J.exifFrom(buildTIFF(true, [[[0x0100, 3, [160]]]])), null); // nothing worth keeping
  for (let n = 0; n < le.length; n += 7) J.exifFrom(le.subarray(0, n)); // truncated: never throws
  // The app's mark as Software, in place of the camera's, with the rest kept; or alone, for a file with nothing of the photo.
  const SW = 'Frame (https://aefmr.app)', marked = await exifr.parse(await bytesOf(J.encode(16, 16, grey(16, 16), { exif: J.exifFrom(le, SW), icc })), { translateValues: false });
  const bare = await exifr.parse(await bytesOf(J.encode(16, 16, grey(16, 16), { exif: J.exifFrom(null, SW), icc })), { translateValues: false });
  assert.deepEqual([marked.Software, marked.Make, bare.Software, bare.Make, bare.latitude], [SW, 'RICOH IMAGING COMPANY, LTD.', SW, undefined, undefined]);

  // Remove at Location: the GPS leaves, whole, and nothing else does.
  const placeless = await exifr.parse(await bytesOf(J.encode(16, 16, grey(16, 16), { exif: J.exifFrom(le, SW, false), icc })), { translateValues: false });
  const { latitude, longitude, ...rest } = marked;
  assert.ok(latitude && longitude);
  assert.deepEqual(placeless, Object.fromEntries(Object.entries(rest).filter(([k]) => !k.startsWith('GPS'))));

  // Real files, when present
  if (!REAL.length) console.log('jpeg.js: skipped the real-photo checks, no files in samples/');
  for (const f of REAL) {
    const src = new Uint8Array(fs.readFileSync(f));
    checkRebuilt(src, J.exifFrom(src));
    const a = await checkExifr(src, null);
    assert.ok(a.Make && a.ExposureTime && a.DateTimeOriginal && (a.latitude || /\.dng$/i.test(f)), f);
  }
  console.log('jpeg.js: all checks pass');
})().catch((e) => { console.error(e); process.exit(1); });
