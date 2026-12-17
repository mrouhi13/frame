// Auto's measure on real photos: node test-auto.js
// Each JPEG in samples/auto/ (git ignores it; any photos, edited ones too) is turned by known angles, the same centre cut from each, and drawn at 640px
// as the app's copy is; Auto should give back the turn: a + θ the same at every θ. A report, not a test (photos differ
// per machine): a row per photo (— is no answer; a, or a/v/hz), then how often Auto gave none and how far it was off.
const fs = require('node:fs');
require('./frame.js');
const F = globalThis.Frame, exifr = require('./vendor/exifr.umd.js'), decode = require('./test/jpeg-decoder.js');
const SAMPLES = __dirname + '/samples/auto', TURNS = [-4, -1.5, 0, 1.5, 4], CUT = 0.76;
const files = fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES).filter((f) => /\.jpe?g$/i.test(f)).sort() : [];
if (!files.length) { console.log('test-auto: skipped (no JPEGs in samples/auto/)'); process.exit(0); }

// RGBA w × h shrunk by a whole factor k (a box each), then turned upright as its EXIF orientation says.
function small({ data, width: W, height: H }, k, o) {
  const w = Math.floor(W / k), h = Math.floor(H / k), out = new Float32Array(w * h * 3);
  for (let y = 0; y < h * k; y++) for (let x = 0; x < w * k; x++) {
    const s = (y * W + x) * 4, t = (Math.floor(y / k) * w + Math.floor(x / k)) * 3;
    out[t] += data[s]; out[t + 1] += data[s + 1]; out[t + 2] += data[s + 2];
  }
  const side = o >= 5, ow = side ? h : w, oh = side ? w : h, up = new Float32Array(ow * oh * 3);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    // Where the upright pixel (x, y) is in the stored image (orientations 1–8).
    const [sx, sy] = [[x, y], [x, y], [w - 1 - x, y], [w - 1 - x, h - 1 - y], [x, h - 1 - y], [y, x], [y, h - 1 - x], [w - 1 - y, h - 1 - x], [w - 1 - y, x]][o] || [x, y];
    for (let c = 0; c < 3; c++) up[(y * ow + x) * 3 + c] = out[(sy * w + sx) * 3 + c] / (k * k);
  }
  return { d: up, w: ow, h: oh };
}
// The photo turned θ° clockwise, its centre CUT kept, at 640px on its long side (2 × 2 bilinear samples a pixel).
function view({ d, w: W, h: H }, th) {
  const k = 640 / (CUT * Math.max(W, H)), w = Math.round(CUT * W * k), h = Math.round(CUT * H * k), px = new Uint8ClampedArray(w * h * 4);
  const c = Math.cos(th * Math.PI / 180), s = Math.sin(th * Math.PI / 180), at = (x, y, ch) => d[(y * W + x) * 3 + ch];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const acc = [0, 0, 0];
    for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const px0 = (x + dx - w / 2) / k, py0 = (y + dy - h / 2) / k;
      const sx = Math.min(W - 1.001, Math.max(0, c * px0 + s * py0 + W / 2 - 0.5)), sy = Math.min(H - 1.001, Math.max(0, -s * px0 + c * py0 + H / 2 - 0.5));
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
      for (let ch = 0; ch < 3; ch++) acc[ch] += (at(x0, y0, ch) * (1 - fx) + at(x0 + 1, y0, ch) * fx) * (1 - fy) + (at(x0, y0 + 1, ch) * (1 - fx) + at(x0 + 1, y0 + 1, ch) * fx) * fy;
    }
    const i = (y * w + x) * 4;
    px[i] = acc[0] / 4; px[i + 1] = acc[1] / 4; px[i + 2] = acc[2] / 4; px[i + 3] = 255;
  }
  return { px, w, h };
}

(async () => {
  let n = 0, none = 0;
  const off = [];
  for (const f of files) {
    const buf = fs.readFileSync(SAMPLES + '/' + f), img = decode(buf, { useTArray: true, maxMemoryUsageInMB: 2048 });
    const up = small(img, Math.ceil(Math.max(img.width, img.height) / 1600), (await exifr.orientation(buf)) || 1);
    const got = TURNS.map((th) => { const { px, w, h } = view(up, th); return F.level(F.lines(px, w, h), w, h); });
    const back = got.map((r, i) => r && r.a + TURNS[i]).filter((x) => x !== null).sort((p, q) => p - q), mid = back[back.length >> 1];
    got.forEach((r, i) => { n++; if (!r) none++; else if (back.length > 1) off.push(Math.abs(r.a + TURNS[i] - mid)); });
    console.log(f.padEnd(16), got.map((r) => (r ? (r.v || r.hz ? `${r.a}/${r.v}/${r.hz}` : `${r.a}`) : '—').padEnd(14)).join(''));
  }
  off.sort((p, q) => p - q);
  console.log(`\nNo answer: ${none} of ${n}. Off by (a + θ against the photo's median): median ${(off[off.length >> 1] || 0).toFixed(1)}°, over 1° in ${off.filter((x) => x > 1).length} of ${off.length}.`);
})();
