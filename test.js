// Self-check for frame.js: node test.js
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
require('./frame.js');
require('./subject.js');
require('./jpeg.js'); // frame.js reads JPEG segments with JPEG.segments
const F = globalThis.Frame;

// Every file says the deploy sw.js names, or the app would wait for the rest and no service worker would install.
{
  const read = (f) => require('node:fs').readFileSync(__dirname + '/' + f, 'utf8'), v = read('sw.js').match(/'frame-v(\d+)'/)[1];
  for (const f of ['index.html', 'app.js', 'frame.js', 'jpeg.js', 'subject.js']) assert.equal((read(f).match(/BUILD \|\|= \[\]\)\.push\((\d+)\)/) || [])[1], v, f + "'s BUILD is not sw.js's VERSION");
}

// A line too wide for the print ends in an ellipsis, cut between characters, never inside an emoji's two halves.
{
  const ctx = { measureText: (t) => ({ width: t.length * 10 }) };
  assert.equal(F.fit(ctx, 'Tehran', 60), 'Tehran');
  assert.equal(F.fit(ctx, '\u{1F600}\u{1F600}\u{1F600}\u{1F600}', 45), '\u{1F600}…');
}

// Grain's noise: the same every time, its mean 0 and spread 1 (added and taken away alike, it keeps the photo's
// brightness), heavier-tailed than a bell (the reference's stray specks), and seamless (a column beside its wrapped
// neighbour as alike as beside its real one); its size follows u, and each step is stronger and coarser.
{
  const n = 256, v = F.grainNoise(n);
  assert.deepEqual(v, F.grainNoise(n));
  const mean = v.reduce((m, x) => m + x, 0) / v.length, sd = Math.sqrt(v.reduce((m, x) => m + (x - mean) ** 2, 0) / v.length);
  const kurt = v.reduce((m, x) => m + (x - mean) ** 4, 0) / v.length / sd ** 4;
  assert.ok(Math.abs(mean) < 1e-6 && Math.abs(sd - 1) < 1e-6, mean + ' ' + sd);
  assert.ok(kurt > 3.2 && kurt < 4.5, 'kurtosis ' + kurt);
  const corr = (c1, c2) => { let s = 0; for (let y = 0; y < n; y++) s += v[y * n + c1] * v[y * n + c2]; return s / n; };
  const rows = (r1, r2) => { let s = 0; for (let x = 0; x < n; x++) s += v[r1 * n + x] * v[r2 * n + x]; return s / n; };
  const near = corr(0, 1), wrapped = corr(0, n - 1), far = corr(0, n / 2), down = rows(0, n - 1);
  assert.ok(near > 0.5 && wrapped > 0.5 && down > 0.5 && Math.abs(far) < 0.2, [near, wrapped, down, far].join());
  assert.equal(F.grainFor('none', 60), null);
  assert.deepEqual(F.grainFor('heavy', 60), { size: F.GRAIN.heavy.size * 60, amount: F.GRAIN.heavy.amount });
  const { light, medium, heavy } = F.GRAIN;
  for (const k of ['amount', 'size']) assert.ok(light[k] < medium[k] && medium[k] < heavy[k], k);
}

// Motion blur: an even row stays as it was, to the level; a lamp's light is spread evenly, in light (a white pixel over 5 is
// 124, not gamma's 51); a photo's edge and its empty corners darken nothing, and an empty pixel stays empty; each step is
// longer, the same whichever way the photo is turned.
{
  const row = (v, a = () => 255) => Uint8ClampedArray.from(v.flatMap((g, i) => [g, g, g, a(i)]));
  const run = (px, w, reach) => { F.streak(px, w, px.length / 4 / w, reach); return Array.from(px).filter((_, i) => i % 4 === 0); };
  for (const g of [0, 1, 2, 17, 128, 254, 255]) assert.deepEqual(run(row(Array(9).fill(g)), 9, 3), Array(9).fill(g));
  assert.deepEqual(run(row([0, 0, 0, 0, 255, 0, 0, 0, 0]), 9, 2), [0, 0, 124, 124, 124, 124, 124, 0, 0]);
  assert.deepEqual(run(row([200, 200, 200, 200]), 4, 50), [200, 200, 200, 200]); // reaching past both edges
  assert.deepEqual(run(row([0, 0, 90, 90, 90]).map((v, i) => (i === 3 || i === 7 ? 0 : v)), 5, 2), [0, 0, 90, 90, 90]);
  assert.deepEqual(run(row([0, 0, 0, 255, 255, 255]), 3, 1), [0, 0, 0, 255, 255, 255]); // rows never mix
  // A subject kept sharp: it holds its own colour, and none of it streaks into the background; half kept is half each.
  const kept = row([0, 0, 255, 0, 0]);
  const px = row([90, 90, 255, 90, 90]);
  F.streak(px, 5, 1, 2, kept);
  assert.deepEqual(Array.from(px).filter((_, i) => i % 4 === 0), [90, 90, 255, 90, 90]);
  const half = row([0, 0, 200, 0, 0]);
  F.streak(half, 5, 1, 2, row([0, 0, 127.5, 0, 0]));
  assert.ok(half[8] > 100 && half[8] < 200 && half[0] > 0, half.join());
  // Or the subject moves: it trails past its outline, thinner than on it, takes none of the background's colour, and
  // what its trail doesn't reach stays as it was.
  const moved = row([90, 10, 90, 90, 200, 200, 90, 90, 10, 90]);
  F.streak(moved, 10, 1, 2, row([0, 0, 0, 0, 255, 255, 0, 0, 0, 0]), true);
  const m = Array.from(moved).filter((_, i) => i % 4 === 0);
  assert.deepEqual([m[0], m[1], m[4], m[5], m[8], m[9]], [90, 10, 200, 200, 10, 90]);
  assert.ok(m[2] > 90 && m[3] > m[2] && m[3] < 200, m.join());
  assert.equal(F.blurFor('none', { W: 6000, H: 4000 }), 0);
  assert.equal(F.blurFor('medium', { W: 6000, H: 4000 }), 114);
  assert.equal(F.blurFor('medium', { W: 4000, H: 6000 }), 114);
  assert.ok(F.BLUR.light < F.BLUR.medium && F.BLUR.medium < F.BLUR.heavy);
}

// Highlight diffusion: a lamp glows evenly round it, in its own colour, less the farther out; a midtone gives next to
// nothing; an even white stays even up to the photo's edges and beside an empty corner; the glow is a share of the photo.
{
  const W = 320, H = 200, at = (p, x, y, c = 0) => p[4 * (y * W + x) + c];
  const photo = (f) => Uint8ClampedArray.from({ length: 4 * W * H }, (_, i) => f((i >> 2) % W, Math.floor((i >> 2) / W))[i % 4]);
  const lamp = F.glowOf(photo((x, y) => (Math.hypot(x - 160, y - 100) < 6 ? [255, 128, 0, 255] : [0, 0, 0, 255])), W, H, 1);
  assert.ok(at(lamp, 160, 100) > 20 && at(lamp, 160, 100) >= at(lamp, 167, 100) && at(lamp, 167, 100) > at(lamp, 172, 100), 'falls off');
  assert.ok(Math.abs(at(lamp, 152, 100) - at(lamp, 168, 100)) <= 1 && Math.abs(at(lamp, 160, 92) - at(lamp, 160, 108)) <= 1, 'round');
  assert.ok(at(lamp, 160, 100, 2) === 0 && at(lamp, 160, 100, 1) < 20 && at(lamp, 160, 100, 3) === 255);
  const even = (g) => F.glowOf(photo((x, y) => [g, g, g, x < 20 && y < 20 ? 0 : 255]), W, H, 2);
  const grey = even(200), all = Array.from({ length: W * H }, (_, i) => i).filter((i) => i % W >= 20 || i / W >= 20).map((i) => grey[4 * i]);
  assert.ok(Math.max(...all) - Math.min(...all) <= 1, 'even');
  assert.ok(at(even(118), 160, 100) <= 6, 'midtones keep their look');
  assert.ok(F.HDF.light < F.HDF.medium && F.HDF.medium < F.HDF.heavy);
}

// Halation: a white lamp wears a ring, orange against it and redder farther out, and keeps its own white; a blue one
// (no red) wears none; an even white, or a midtone, takes none.
{
  const W = 1024, H = 640, at = (p, x, c = 0) => p[4 * (320 * W + x) + c];
  const lamp = (on) => F.halationOf(Uint8ClampedArray.from({ length: 4 * W * H }, (_, i) => {
    const p = i >> 2;
    return Math.hypot(p % W - 512, Math.floor(p / W) - 320) < 8 ? on[i % 4] : i % 4 === 3 ? 255 : 10;
  }), W, H, F.HALATION.medium);
  const white = lamp([255, 255, 255, 255]);
  assert.equal(at(white, 512), 0);
  assert.ok(at(white, 522) > 60 && at(white, 522) > at(white, 527) && at(white, 570) === 0, 'a close ring');
  assert.ok(at(white, 522, 1) / at(white, 522) > at(white, 527, 1) / at(white, 527) && at(white, 522, 2) < at(white, 522, 1), 'orange, then red');
  assert.ok(at(lamp([0, 40, 255, 255]), 522) < 5, 'no red, no ring');
  const beside = (g) => at(F.halationOf(Uint8ClampedArray.from({ length: 4 * W * H }, (_, i) => // the ring on a grey g
    i % 4 === 3 || Math.hypot((i >> 2) % W - 512, Math.floor((i >> 2) / W) - 320) < 8 ? 255 : g), W, H, F.HALATION.heavy), 522);
  assert.ok(beside(180) < 60 && beside(100) > 100, 'a bright sky takes little of it, a lit wall still wears it');
  for (const g of [128, 255]) assert.ok(F.halationOf(new Uint8ClampedArray(4 * 64 * 64).fill(g).map((v, i) => (i % 4 === 3 ? 255 : v)), 64, 64, 2).every((v, i) => i % 4 === 3 || v < 2), 'even ' + g);
  assert.ok(F.HALATION.light < F.HALATION.medium && F.HALATION.medium < F.HALATION.heavy);
}

// The subject's mask: a soft, small one is fitted to the photo's own edge; a photo with none to speak of gives null.
const subjectTest = (async () => {
  const Q = globalThis.Subject, w = 640, h = 64, n = Q.N;
  const photo = (W, H) => Uint8ClampedArray.from({ length: 4 * W * H }, (_, i) => (i % 4 === 3 ? 255 : (i >> 2) % W < W / 2 ? 40 : 200));
  // The model's answer: the right half, its edge a slope 8px wide and one off; then, closer up, the same (the subject's
  // part starts 23px before it: 12% of its 160px and 4 more) or, in the second run, nothing, and the first stands.
  let looks = 0;
  const slope = (at, wide) => Float32Array.from({ length: n * n }, (_, i) => Math.min(1, Math.max(0, (i % n - at) / wide)));
  const soft = (d) => { assert.equal(d.length, 3 * n * n); return looks++ % 2 ? slope(33, 14) : slope(155, 8); };
  const out = await Q.mask(photo(w, h), w, h, soft), at = (x) => out[4 * (32 * w + x)];
  assert.equal(out.length, 4 * w * h);
  assert.equal(looks, 2);
  const first = await Q.mask(photo(w, h), w, h, () => (looks++ % 2 ? new Float32Array(n * n) : slope(155, 8)));
  assert.ok(first[4 * (32 * w + 50)] === 0 && first[4 * (32 * w + 600)] === 255);
  assert.ok(at(50) === 0 && at(600) === 255 && at(320) - at(319) > 100, [at(50), at(319), at(320), at(600)].join());
  // The main subject alone: a church keeps its spire, not the car joined to it (less sure, a sixth of the whole) nor the
  // sign apart; of two people as large as each other, both stay.
  const S = 100, mask = (...rects) => { const m = new Float32Array(S * S); for (const [x, y, rw, rh, v] of rects) for (let j = y; j < y + rh; j++) m.fill(v, j * S + x, j * S + x + rw); return m; };
  const church = Q.main(mask([10, 30, 50, 40, 1], [30, 12, 6, 18, 0.7], [60, 60, 25, 20, 0.85], [80, 5, 8, 8, 1]), S), is = (m, x, y) => m.kept[y * S + x] === 1;
  assert.deepEqual([is(church, 35, 50), is(church, 32, 14), is(church, 80, 75), is(church, 84, 9)], [true, true, false, false]);
  // A neighbour the model is nearly as sure of goes, the subject's own thin foot, less sure, stays.
  const near = Q.main(mask([10, 20, 40, 50, 0.99], [10, 70, 40, 10, 0.7], [50, 40, 24, 30, 0.96]), S);
  assert.deepEqual([is(near, 30, 40), is(near, 30, 77), is(near, 66, 55)], [true, true, false]);
  const two = Q.main(mask([10, 20, 20, 60, 1], [60, 30, 18, 50, 1]), S);
  assert.deepEqual([is(two, 15, 50), is(two, 70, 50)], [true, true]);
  assert.equal(await Q.mask(photo(w, h), w, h, () => new Float32Array(n * n).fill(0.1)), null);
})();

// Black and white: its tone runs from black to white without a step back, black under its black point and white over
// its white one (the references' crushed shadows and white sky), the middle lifted; Hard is the darker in the deep
// shadows, the lighter above.
{
  for (const id of ['soft', 'hard']) {
    const bw = F.BW[id];
    let last = -1;
    for (let i = 0; i <= 255; i++) { const v = F.bwTone(bw, i / 255); assert.ok(v >= last - 1e-12 && v >= 0 && v <= 1, id + ' at ' + i); last = v; }
    assert.equal(F.bwTone(bw, bw.black), 0);
    assert.equal(F.bwTone(bw, bw.white), 1);
    assert.ok(Math.abs(F.bwTone(bw, (bw.black + bw.white) / 2) - (0.5 + bw.lift / 4)) < 1e-12, id + ': the middle lifted');
    // bwOver draws both as alphas, which canvas ignores past 1.
    assert.ok(1 / (bw.white - bw.black) - 1 <= 1 && bw.lift <= 1, id + ': drawable');
  }
  assert.ok(F.bwTone(F.BW.hard, 0.15) < F.bwTone(F.BW.soft, 0.15) && F.bwTone(F.BW.hard, 0.7) > F.bwTone(F.BW.soft, 0.7));
  // Hard on the reference's colour original: its smooth areas' luminance (0 to 255) to the reference's, as measured
  // (medians, December 2026); the photo has no smooth area between 120 and 190.
  for (const [y, want] of [[40, 28], [48, 47], [64, 87], [80, 123], [96, 155], [104, 161], [200, 254]]) assert.ok(Math.abs(F.bwTone(F.BW.hard, y / 255) * 255 - want) < 10, y + ' → ' + want);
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
assert.equal(F.fmtArtist({ Copyright: 'Copyright: Ana Lima' }), 'Ana Lima');
assert.equal(F.fmtArtist({}), '');
const d = new Date(2026, 11, 2, 16, 8);
assert.equal(F.fmtDate(d), '2026-12-02');
assert.equal(F.fmtTime(d), '16:08');
assert.equal(F.fmtTime(new Date(2026, 0, 1, 0, 5)), '00:05');
// When, in full: the date and its time; a file with no real time (00:00:00) gets the date alone
{
  const at = { road: 'Kreuzstraße', town: 'Leipzig' }, day = new Date(2026, 11, 2), all = { street: true, full: true };
  assert.equal(F.fmtWhere(at, day, {}, 44), 'Leipzig · Dec 2026');
  for (const t of ['Leipzig • Dec 2026', 'Leipzig . Dec 2026', 'Leipzig ∙ Dec 2026', 'Leipzig · Dec 2026']) assert.equal(F.middot(t), 'Leipzig · Dec 2026');
  assert.equal(F.middot('St. Gallen, 1.5 km'), 'St. Gallen, 1.5 km');
  assert.deepEqual([39, 38, 31, 30, 18, 17, 6].map((n) => F.fmtWhere(at, day, all, n)), ['Kreuzstraße, Leipzig · December 2, 2026', 'Kreuzstraße, Leipzig · Dec 2026',
    'Kreuzstraße, Leipzig · Dec 2026', 'Leipzig · December 2, 2026', 'Leipzig · Dec 2026', 'Leipzig', 'Leipzi']);
  assert.deepEqual([F.fmtWhere(null, day, {}, 44), F.fmtWhere(null, day, all, 44), F.fmtWhere(at, null, {}, 44), F.fmtWhere({ road: 'A1', town: '' }, null, {}, 44), F.fmtWhere(null, null, all, 44)],
    ['Dec 2026', 'December 2, 2026', 'Leipzig', 'A1', '']);
}
assert.deepEqual([d, new Date(2027, 0, 1, 0, 30), new Date(2026, 8, 30)].map((t) => F.fmtWhen(t)),
  ['December 2, 2026', 'January 1, 2027', 'September 30, 2026']);
// Taken: DateTimeOriginal, else CreateDate; an unset clock (0000:00:00, which exifr reads as 1899) or a date exifr
// couldn't read (left a string) is none
assert.equal(F.taken({ DateTimeOriginal: d, CreateDate: new Date(2020, 0, 1) }), d);
assert.equal(F.taken({ DateTimeOriginal: new Date(0, -1, 0), CreateDate: d }), d);
assert.equal(F.taken({ DateTimeOriginal: '    :  :     :  :  ' }), null);
assert.equal(F.taken({ DateTimeOriginal: new Date(NaN) }), null);
assert.equal(F.taken({}), null);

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

// Straighten and perspective (warp): nothing at 0; otherwise the centre stays, at its own scale, and the photo's
// outline stays a convex quad, no corner stretched past twice the centre's scale.
{
  const near = (p, q, e = 1e-6) => p.every((v, i) => Math.abs(v - q[i]) < e);
  assert.equal(F.warp(400, 300), null);
  assert.equal(F.warp(400, 300, 0, 0, 0), null);
  const grid = [];
  for (const a of [-45, 0, 45]) for (const v of [-30, 0, 30]) for (const hz of [-30, 0, 30]) if (a || v || hz) grid.push([a, v, hz]);
  for (const [W, H] of [[600, 400], [400, 600], [900, 300]]) {
    for (const p of grid) {
      const m = F.warp(W, H, ...p), c = F.project(m, W / 2, H / 2), e = 1e-3;
      assert.ok(near(c.slice(0, 2), [W / 2, H / 2]));
      const dx = [F.project(m, W / 2 + e, H / 2), F.project(m, W / 2 - e, H / 2)], dy = [F.project(m, W / 2, H / 2 + e), F.project(m, W / 2, H / 2 - e)];
      const J = [(dx[0][0] - dx[1][0]) / 2 / e, (dy[0][0] - dy[1][0]) / 2 / e, (dx[0][1] - dx[1][1]) / 2 / e, (dy[0][1] - dy[1][1]) / 2 / e];
      assert.ok(Math.abs(J[0] * J[3] - J[1] * J[2] - 1) < 1e-6, 'unit scale at the centre ' + p);
      const q = [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => F.project(m, x, y));
      q.forEach((A, i) => {
        const B = q[(i + 1) % 4], C = q[(i + 2) % 4];
        assert.ok(A[2] >= 0.5 * c[2], 'a corner stretched ' + p);
        assert.ok((B[0] - A[0]) * (C[1] - B[1]) - (B[1] - A[1]) * (C[0] - B[0]) > 0, 'convex, upright ' + p);
      });
      const back = F.invert(m), [x, y] = F.project(m, 123, 77);
      assert.ok(near(F.project(back, x, y).slice(0, 2), [123, 77]));
    }
  }
  // Which way: a clockwise; v widens the top, hz the right side.
  const s = F.project(F.warp(600, 400, 10), 400, 200);
  assert.ok(near(s.slice(0, 2), [300 + 100 * Math.cos(10 * Math.PI / 180), 200 + 100 * Math.sin(10 * Math.PI / 180)]));
  const edge = (m, [x0, y0], [x1, y1]) => { const [a, b] = F.project(m, x0, y0), [c, d] = F.project(m, x1, y1); return Math.hypot(c - a, d - b); };
  const v = F.warp(600, 400, 0, 10), hz = F.warp(600, 400, 0, 0, 10);
  assert.ok(edge(v, [0, 0], [600, 0]) > edge(v, [0, 400], [600, 400]));
  assert.ok(edge(hz, [600, 0], [600, 400]) > edge(hz, [0, 0], [0, 400]));

  // A turn or a flip carries the correction along: the corrected photo, then turned, is the turned photo corrected.
  // g: the action on the turned photo's pixels (W × H before it).
  const at = ([a, b, c, d, e, f], [x, y]) => [a * x + c * y + e, b * x + d * y + f];
  const g = { left: (W, H, [x, y]) => [y, W - x], flipH: (W, H, [x, y]) => [W - x, y] };
  const shown = (p, P) => { const t = F.turn(400, 300, p.q, p.flip), m = F.warp(t.W, t.H, p.a, p.v, p.hz), u = at(t.m, P); return { t, xy: m ? F.project(m, ...u).slice(0, 2) : u }; };
  for (let q = 0; q < 4; q++) for (const flip of [false, true]) for (const [a, v, hz] of [[0, 0, 0], [-20, 30, 0], [33, -30, 25], [0, 17, -30]]) {
    const p = { q, flip, a, v, hz };
    for (const how of Object.keys(g)) {
      const p2 = F.repose(p, how);
      for (const P of [[0, 0], [400, 300], [200, 150], [123, 77]]) {
        const was = shown(p, P), now = shown(p2, P);
        assert.ok(near(g[how](was.t.W, was.t.H, was.xy), now.xy, 1e-6), how + ' ' + JSON.stringify(p));
      }
    }
  }
  const p = { q: 1, flip: true, a: 5, v: -7, hz: 9 }, r = (x, how) => F.repose(x, how);
  assert.deepEqual(r(r(r(r(p, 'left'), 'left'), 'left'), 'left'), p);
  assert.deepEqual(r(r(p, 'flipH'), 'flipH'), p);
  // The two buttons reach the rest: three lefts are a right turn, a flip and two lefts an upside-down flip.
  for (let q = 0; q < 4; q++) for (const flip of [false, true]) {
    const s = { q, flip, a: 5, v: -7, hz: 9 };
    assert.deepEqual(r(r(r(s, 'left'), 'left'), 'left'), { q: (q + (flip ? 3 : 1)) % 4, flip, a: 5, v: -9, hz: -7 });
    assert.deepEqual(r(r(r(s, 'flipH'), 'left'), 'left'), { q: (q + 2) % 4, flip: !flip, a: -5, v: 7, hz: 9 });
  }

  // The box on a straightened photo: as large as the closed form allows (within 3px under it), centred.
  for (const a of [1, 10, 30, 45]) {
    const t = a * Math.PI / 180, r = 1.5, b = F.cropRect(6000, 4000, 0, 1, 3000, 2000, F.warp(6000, 4000, a));
    const most = Math.min(6000 / (r * Math.cos(t) + Math.sin(t)), 4000 / (r * Math.sin(t) + Math.cos(t)));
    assert.ok(b.h <= most && b.h > most - 3, 'straightened ' + a + ': ' + b.h + ' of ' + most);
    assert.ok(Math.abs(b.x + b.w / 2 - 3000) <= 1 && Math.abs(b.y + b.h / 2 - 2000) <= 1);
  }
  const LIMIT_TEST = { a: 45, v: 30, hz: 30 };
  // Any box: whole pixels, its ratio, inside the turned photo and inside what the corrected photo covers.
  const [W, H] = [6000, 4000];
  for (const pose of grid) for (const ratio of [0, 1, 4 / 5, 16 / 9]) for (const zoom of [1, 2.5, 8]) for (const [cx, cy] of [[W / 2, H / 2], [-1e4, -1e4], [1e4, 1e4], [1e4, -1e4], [W * 0.9, H * 0.2]]) for (const slide of [false, true]) {
    const m = F.warp(W, H, ...pose), b = F.cropRect(W, H, ratio, zoom, cx, cy, m, slide), back = F.invert(m), what = JSON.stringify([pose, ratio, zoom, cx, cy, slide, b]);
    assert.ok([b.x, b.y, b.w, b.h].every(Number.isInteger) && b.w >= 1 && b.h >= 1, what);
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H, what);
    assert.ok(Math.abs(b.w - (ratio || W / H) * b.h) <= 1, what);
    for (const [x, y] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) {
      const u = F.project(back, x, y);
      assert.ok(u[0] >= 0 && u[1] >= 0 && u[0] <= W && u[1] <= H, 'outside the photo ' + what);
    }
  }
  // While an angle changes, a box that fits keeps its centre, as Photos' holds still: it only shrinks around it. A drag
  // (slide) keeps the box's size and stops it at the photo's edges.
  for (const key of ['a', 'v', 'hz']) {
    const at = [W * 0.58, H * 0.44], seen = [];
    for (let d = 0; d <= LIMIT_TEST[key]; d += 0.1) {
      const pose = { a: 0, v: 0, hz: 0, [key]: d }, m = F.warp(W, H, pose.a, pose.v, pose.hz);
      const b = m ? F.cropRect(W, H, 0, 2, at[0], at[1], m) : F.cropRect(W, H, 0, 2, at[0], at[1]);
      seen.push([b.x + b.w / 2 - at[0], b.y + b.h / 2 - at[1]]);
    }
    assert.ok(seen.every(([x, y]) => Math.abs(x) <= 1 && Math.abs(y) <= 1), key + ' moved the box');
  }
  // A box that must shrink: it holds its centre and only gets smaller, then, at half its size (or zoom 8's), moves in
  // at that size, never to a dot; a corner box too.
  for (const [ratio, zoom, cx, cy] of [[1, 1, W * 0.6, H / 2], [1, 1.2, W * 0.6, H / 2], [0, 4, 5250, 500], [0, 8, 5250, 500], [1, 2, 600, 3500]]) {
    const full = F.cropRect(W, H, ratio, 1, W / 2, H / 2, F.warp(W, H, 0.1)).h, what = JSON.stringify([ratio, zoom, cx, cy]);
    let prev = null, shrank = false;
    for (let a = 0.5; a <= 45; a += 0.5) {
      const m = F.warp(W, H, a), b = F.cropRect(W, H, ratio, zoom, cx, cy, m), c = F.cropRect(W, H, ratio, 1, W / 2, H / 2, m).h / zoom;
      const floor = Math.max(c / 2, c * zoom / 8) - 2, held = Math.abs(b.x + b.w / 2 - cx) <= 1 && Math.abs(b.y + b.h / 2 - cy) <= 1;
      assert.ok(b.h >= floor, 'down to a dot ' + a + ' ' + what + JSON.stringify(b));
      assert.ok(held || b.h <= floor + 4, 'moved while it could shrink ' + a + ' ' + what + JSON.stringify(b));
      if (prev) assert.ok(b.h <= prev.h + 1 && Math.hypot(b.x - prev.x, b.y - prev.y) < full / 20, 'jumped ' + a + ' ' + what + JSON.stringify([prev, b]));
      if (b.h < c - 2) shrank = true;
      prev = b;
    }
    assert.ok(shrank || zoom === 8, 'never shrank ' + what); // at zoom 8 it moves in at its size
  }
  // A thin photo, or a ratio wider than what is left of it, still gives a box.
  for (const [w, ht, a] of [[6000, 60, 45], [6000, 30, 10], [4982, 15, 10], [6000, 4000, 45]]) for (const ratio of [0, 40]) {
    const b = F.cropRect(w, ht, ratio, 1, w / 2, ht / 2, F.warp(w, ht, a));
    assert.ok(b.w >= 1 && b.h >= 1 && b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= ht, JSON.stringify([w, ht, a, ratio, b]));
  }
  {
    const m = F.warp(W, H, 12, -8, 5), b = F.cropRect(W, H, 1, 2, 1e4, -1e4, m, true), full = F.cropRect(W, H, 1, 1, W / 2, H / 2, m);
    assert.ok(Math.abs(b.h - full.h / 2) <= 2 && b.x + b.w > W * 0.6 && b.y < H * 0.4, JSON.stringify([b, full]));
    // Drawn where the drag left it, the box is the one dragged, give or take 2px; at zoom 1 a square still moves sideways.
    for (const [ratio, zoom, cx, cy] of [[1, 2, 1e4, -1e4], [1, 1, 0, H / 2], [1, 1, W, H / 2], [0, 3, -1e4, H / 2], [0.8, 1.4, W * 0.7, 1e4]]) {
      const d = F.cropRect(W, H, ratio, zoom, cx, cy, m, true), at = F.cropRect(W, H, ratio, zoom, d.x + d.w / 2, d.y + d.h / 2, m);
      assert.ok(Math.abs(at.w - d.w) <= 2 && Math.abs(at.h - d.h) <= 2 && Math.abs(at.x + at.w / 2 - d.x - d.w / 2) <= 1 && Math.abs(at.y + at.h / 2 - d.y - d.h / 2) <= 1, JSON.stringify([ratio, zoom, d, at]));
    }
    const left = F.cropRect(W, H, 1, 1, 0, H / 2, m, true), right = F.cropRect(W, H, 1, 1, W, H / 2, m, true);
    assert.ok(right.x - left.x > W / 10, JSON.stringify([left, right]));
  }
  // Turned left, the box turns with the photo.
  for (const pose of [[10, 0, 0], [-4, 12, -20]]) for (const ratio of [0, 4 / 5]) {
    const p = { q: 0, flip: false, a: pose[0], v: pose[1], hz: pose[2] }, p2 = F.repose(p, 'left');
    const b = F.cropRect(W, H, ratio, 1.6, 2600, 1500, F.warp(W, H, p.a, p.v, p.hz));
    const b2 = F.cropRect(H, W, ratio && 1 / ratio, 1.6, 1500, W - 2600, F.warp(H, W, p2.a, p2.v, p2.hz));
    assert.ok(near([b2.x, b2.y, b2.w, b2.h], [b.y, W - b.x - b.w, b.h, b.w], 1.01), JSON.stringify([pose, ratio, b, b2]));
  }
}

// Auto: lines() finds a turned rectangle's edges; level() gives back the angles a photo's lines were taken at, and
// leaves at 0 an angle no lines speak for.
{
  const w = 400, ht = 300, t = 4 * Math.PI / 180, px = new Uint8ClampedArray(w * ht * 4), soft = (e) => F.clamp(e + 0.5, 0, 1);
  for (let y = 0; y < ht; y++) for (let x = 0; x < w; x++) {
    const u = (x - 200) * Math.cos(t) + (y - 150) * Math.sin(t), v = (y - 150) * Math.cos(t) - (x - 200) * Math.sin(t);
    px.fill(40 + 160 * soft(120 - Math.abs(u)) * soft(80 - Math.abs(v)), 4 * (y * w + x), 4 * (y * w + x) + 3);
  }
  const segs = F.lines(px, w, ht), deg = ([x0, y0, x1, y1]) => ((Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI) % 180 + 180) % 180;
  assert.equal(segs.length, 4, JSON.stringify(segs));
  assert.ok(segs.every((s) => Math.abs(deg(s) - 4) < 1 || Math.abs(deg(s) - 94) < 1), JSON.stringify(segs.map(deg)));
  assert.deepEqual(F.level(segs, w, ht), { a: -4, v: 0, hz: 0 });

  const W = 6000, H = 4000, grid = [];
  for (const x of [600, 1500, 2400, 3600, 4500, 5400]) grid.push([x, 500, x, 3500]);
  for (const y of [600, 1400, 2600, 3400]) grid.push([500, y, 5500, y]);
  // Level lines as a photo taken at (a, v, hz) shows them.
  const taken = (lines, a, v, hz, w = W, h = H) => {
    const m = F.invert(F.warp(w, h, a, v, hz));
    return lines.map(([x0, y0, x1, y1]) => [...F.project(m, x0, y0).slice(0, 2), ...F.project(m, x1, y1).slice(0, 2)]);
  };
  // Within 0.3°: the angles are found in tenths, hz as a turn about the upright, so their rounding adds up.
  const close = (got, [a, v, hz]) => assert.ok(got && [got.a - a, got.v - v, got.hz - hz].every((d) => Math.abs(d) <= 0.3), JSON.stringify([got, a, v, hz]));
  for (const pose of [[3, 0, 0], [-6, 8, 0], [2, -5, 4], [-12, -15, 7], [1, 20, -8]]) {
    assert.ok(F.angles(F.rotation(...pose)).every((x, i) => Math.abs(x - pose[i]) < 1e-9));
    close(F.level(taken(grid, ...pose), W, H), pose);
    // A street's two curbs, long and a few degrees off level, pull nothing.
    close(F.level(taken(grid.concat([[0, 4000, 5500, 3440], [0, 3700, 5500, 3440]]), ...pose), W, H), pose);
  }
  assert.deepEqual(F.level(grid, W, H), { a: 0, v: 0, hz: 0 });
  assert.deepEqual(F.level(taken(grid.slice(0, 6), 2, 10, 0), W, H), { a: 2, v: 10, hz: 0 }); // verticals alone: no hz
  assert.deepEqual(F.level(taken([[0, 2000, 6000, 2000]], 5, 0, 0), W, H), { a: 5, v: 0, hz: 0 }); // a horizon: no v
  assert.equal(F.level(taken(grid, 0, 0, 15), W, H).hz, 0); // receding, not off square
  assert.equal(F.level([], W, H), null);
  assert.equal(F.level([[0, 0, 300, 10]], W, H), null); // too little to go by

  // The review's cases, each wrong before: v within the ruler's 30 however steep; a reaching 25 with no pan made up;
  // an upright photo's grid, and its horizon over 70% of the width (no more needed than a wide one's); horizontals off
  // by tenths either way set no pan; a pole leaning against a level horizon sets nothing, wide or upright; rows with no
  // verticals set no pan (nothing gives the upright to turn about).
  for (const pose of [[0, 32, 9], [0, 35, 0]]) assert.equal(F.level(taken(grid, ...pose), W, H).v, 30);
  close(F.level(taken(grid, 25, 0, 0), W, H), [25, 0, 0]);
  const tall = [...[500, 1300, 2000, 2700, 3500].map((x) => [x, 500, x, 5500]), ...[800, 2200, 3800, 5200].map((y) => [400, y, 3600, y])];
  close(F.level(taken(tall, 1, -6, 5, 4000, 6000), 4000, 6000), [1, -6, 5]);
  assert.deepEqual(F.level([[1200, 2700, 4000, 2700 + 2800 * Math.tan(2 * Math.PI / 180)]], 4000, 6000), { a: -2, v: 0, hz: 0 });
  const jit = [600, 1400, 2600, 3400].map((y, i) => [500, y + (i & 1 ? 22 : -22), 5500, y - (i & 1 ? 22 : -22)]); // ±0.5°
  assert.deepEqual(F.level(grid.slice(0, 6).concat(jit), W, H), { a: 0, v: 0, hz: 0 });
  for (const lean of [3, 6]) {
    const t = Math.tan(lean * Math.PI / 180);
    assert.deepEqual(F.level([[60, 1800, 5940, 1800], [1800, 3900, 1800 + 3700 * t, 200], [1870, 3900, 1870 + 3700 * t, 200]], W, H), { a: 0, v: 0, hz: 0 });
    assert.deepEqual(F.level([[0, 2700, 4000, 2700], [1200, 6000, 1200 + 5700 * t, 300], [1260, 6000, 1260 + 5700 * t, 300]], 4000, 6000), { a: 0, v: 0, hz: 0 });
  }
  const rows = [600, 1400, 2000, 2600, 3400].map((y) => [500, y, 5500, y]);
  assert.deepEqual(F.level(taken(rows, 2, 0, -5), W, H), { a: 2, v: 0, hz: 0 });
  // And the second check's: a hill at 18° with nothing upright isn't levelled (10° at most without verticals); eight
  // trunks leaning at random (sd 3°) set a tilt in at most 2 of 40 scenes (the tilt's margin); a facade tilted up 15°
  // with its side receding at 14° (past the 10° a pan may be) ends with its verticals plumb, from them alone.
  assert.equal(F.level([[0, 1000, 6000, 1000 + 6000 * Math.tan(18 * Math.PI / 180)]], W, H), null);
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, trunk = (x, y, len, d) => {
    const dx = Math.cos(d * Math.PI / 180) * len / 2, dy = Math.sin(d * Math.PI / 180) * len / 2;
    return [x - dx, y - dy, x + dx, y + dy];
  };
  let tilted = 0;
  for (let k = 0; k < 40; k++) {
    const g = F.level(Array.from({ length: 8 }, () => trunk(200 + rnd() * 5600, 2000 + (rnd() - 0.5) * 800, 1500 + rnd() * 2000, 90 + 6 * (rnd() + rnd() + rnd() - 1.5))), W, H);
    if (g && Math.abs(g.v) >= 5) tilted++;
  }
  assert.ok(tilted <= 2, tilted + ' of 40 tilted');
  const side = taken(grid, 0, 15, 14), got = F.level(side, W, H), m = F.warp(W, H, got.a, got.v, got.hz);
  for (const [x0, y0, x1, y1] of side.slice(0, 6)) {
    const p = F.project(m, x0, y0), q = F.project(m, x1, y1);
    assert.ok(Math.abs(Math.atan((q[0] - p[0]) / (q[1] - p[1])) * 180 / Math.PI) < 0.2, JSON.stringify(got));
  }
  // And real photos' (December 2026, test-auto.js): a 1.2° turn kept where verticals scattered ±1° stand behind it (it
  // was taken for level), and a table's grain from above, parallel at 19° with its horizontals askew, not straightened.
  seed = 9;
  const posts = [400, 1100, 1900, 2600, 3300, 4100, 4800, 5600].map((x) => [x, 600, x + 2800 * Math.tan((rnd() - 0.5) * 2 * Math.PI / 180), 3400]);
  close(F.level(taken(posts.concat([[300, 800, 2700, 1052], [3200, 3300, 5700, 3125]]), 1.2, 0, 0), W, H), [1.2, 0, 0]);
  const grain = Array.from({ length: 10 }, (_, i) => [300 + i * 560 - 516, 500, 300 + i * 560 + 516, 3500]);
  assert.equal(F.level(grain.concat([[500, 1000, 2500, 1281], [3000, 3000, 5500, 2377]]), W, H), null);

  // lines() finds a 2px line, hard bars (a tenth of the pixels or more tied at the threshold) and a soft edge.
  const img = (fn) => { const p = new Uint8ClampedArray(640 * 427 * 4); for (let y = 0; y < 427; y++) for (let x = 0; x < 640; x++) p.fill(fn(x, y), 4 * (y * 640 + x), 4 * (y * 640 + x) + 3); return p; };
  const long = (q) => Math.hypot(q[2] - q[0], q[3] - q[1]) > 600, c = Math.cos(5 * Math.PI / 180), sn = Math.sin(5 * Math.PI / 180);
  const thin = F.lines(img((x, y) => { // drawn smoothly, as the app draws its copy: 4 × 4 samples a pixel
    let n = 0;
    for (let i = 0.125; i < 1; i += 0.25) for (let j = 0.125; j < 1; j += 0.25) n += Math.abs((y + j - 213) * c - (x + i - 320) * sn) < 1;
    return 60 + 150 * n / 16;
  }), 640, 427);
  assert.ok(thin.some((q) => long(q) && Math.abs(deg(q) - 5) < 0.5), JSON.stringify(thin));
  for (const period of [10, 40]) assert.ok(F.lines(img((x) => (Math.floor(x / period) & 1 ? 230 : 30)), 640, 427).filter((q) => Math.abs(deg(q) - 90) < 0.5).length >= 5);
  const edge = F.lines(img((x, y) => 40 + 160 / (1 + Math.exp(-(y - 213 - (x - 320) * Math.tan(2 * Math.PI / 180)) / 1.2))), 640, 427);
  assert.ok(edge.some((q) => long(q) && Math.abs(deg(q) - 2) < 0.5), JSON.stringify(edge));
  // An edge under a night photo's grain (±20 a pixel), which growth by the seed's direction broke into bits.
  seed = 5;
  const grainy = F.lines(img((x, y) => (y - 213 > (x - 320) * Math.tan(3 * Math.PI / 180) ? 100 : 160) + (rnd() - 0.5) * 40), 640, 427);
  assert.ok(grainy.some((q) => Math.hypot(q[2] - q[0], q[3] - q[1]) > 100 && Math.abs(deg(q) - 3) < 0.3), JSON.stringify(grainy));
  // A picket fence (every 4px, in a band with ragged ends) makes no line across its pickets: each found runs upright.
  seed = 5;
  const rag = Array.from({ length: 1282 }, () => rnd() * 8), fence = F.lines(img((x, y) => {
    let n = 0;
    for (let i = 0.125; i < 1; i += 0.25) for (let j = 0.125; j < 1; j += 0.25) n += y + j < 200 + rag[x] || y + j > 270 - rag[640 + x] ? 100 : (x + i) % 4 < 2 ? 225 : 70;
    return n / 16;
  }), 640, 427);
  assert.ok(fence.every((q) => Math.abs(deg(q) - 90) < 1.5), JSON.stringify(fence));
}

// Layout: no details means an even border; details add rows below the photo
const crop = { x: 0, y: 0, w: 1000, h: 800 };
const none = F.layout(crop, 4, {});
assert.deepEqual([none.W, none.H, none.b], [1080, 880, 40]);
const one = F.layout(crop, 4, { settings: '28mm' });
const two = F.layout(crop, 4, { camera: 'GR', location: 'Leipzig' });
assert.equal(one.lines.length, 1);
assert.equal(two.lines.length, 2);
assert.ok(two.H > one.H && one.H > none.H);
assert.equal(F.layout(crop, 0, {}).H, 800);
const EXP = F.fmtSettings({ FocalLengthIn35mmFormat: 28, FNumber: 2.8, ExposureTime: 1 / 60, ISO: 160 });
const ref = F.layout(crop, 6, { camera: 'RICOH GR III', location: 'Inselstraße, Leipzig', settings: EXP, line: 'December 2, 2026 · @me' });
assert.deepEqual([ref.inset, ref.H], [73, 1027]);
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

// Rows: [kind, text, align, y] by line. Two rows at most: the camera's name and the place, then the exposure and the
// byline; with no camera details the right side starts at the left edge. Whatever is missing, the lines close up.
{
  const R = { camera: 'RICOH GR III', settings: EXP, location: 'Kreuzstraße, Leipzig', line: 'December 2, 2026 · Maged R.' };
  const rows = (keys, b = 6, d = R) => F.layout(crop, b, Object.fromEntries(keys.map((k) => [k, d[k]]))).lines.map((l) => [l.kind, l.text, l.align, l.y]);
  const all = ['camera', 'settings', 'location', 'line'];
  assert.deepEqual(rows(all), [
    ['name', 'RICOH GR III', 'left', 934], ['foot', 'Kreuzstraße, Leipzig', 'right', 934],
    ['foot', EXP, 'left', 973], ['foot', 'December 2, 2026 · Maged R.', 'right', 973]]);
  assert.deepEqual(rows(all, 0).map((l) => l[2]), ['left', 'right', 'left', 'right']);
  // A side missing leaves its place empty
  assert.deepEqual(rows(['settings', 'line']), [['foot', EXP, 'left', 930], ['foot', 'December 2, 2026 · Maged R.', 'right', 930]]);
  assert.deepEqual(rows(['camera', 'line']), [['name', 'RICOH GR III', 'left', 934], ['foot', 'December 2, 2026 · Maged R.', 'right', 973]]);
  assert.deepEqual(rows(['location', 'line']), [['foot', 'Kreuzstraße, Leipzig', 'left', 930], ['foot', 'December 2, 2026 · Maged R.', 'left', 969]]);
  assert.deepEqual(rows(['line'], 6, { line: 'last summer, by ana' }), [['foot', 'last summer, by ana', 'left', 930]]);
  assert.deepEqual(rows([]), []);
  // Two sides too wide for their row (a name no limit holds) share it: the shorter keeps its width
  const W = F.layout(crop, 0, Object.assign({}, R, { camera: 'X'.repeat(60) })), room = W.pw - 2 * W.inset;
  assert.deepEqual([W.lines.length, W.lines[1].max, Math.round(W.lines[0].max + F.K.side * W.u + 20 * 0.6 * F.K.foot * W.u)], [4, room, room]);
}
// Limits: the most letters the place and the byline hold and still print whole on their line at any border: the row
// (62 at Border None), less what sits beside them
{
  // A logo takes two letters' room in place of the handle's @, only where the byline holds that handle whole, and never right to left.
  const foot = (line, handle = '@majid') => F.layout({ x: 0, y: 0, w: 3000, h: 2000 }, 6, { line, logo: { name: 'x', handle } }).lines[0];
  assert.deepEqual([foot('December 2, 2026 · @majid').text, foot('December 2, 2026 · @majid').logo], ['December 2, 2026 ·   majid', { name: 'x', at: 19 }]);
  assert.deepEqual([foot('@majid').text, foot('@majid').logo.at], ['  majid', 0]);
  for (const t of ['December 2, 2026 · @majidr', 'December 2, 2026', 'عکس @majid']) assert.deepEqual([foot(t).text, foot(t).logo], [t, undefined]);
  const lim = F.limits({ camera: 'RICOH GR III', settings: EXP });
  assert.deepEqual([F.limits({}), lim], [{ place: 62, line: 62 }, { place: 44, line: 29 }]);
  // The camera's side, beside the right side's words, or at least a date's room; both sides at their most still fit their row
  assert.deepEqual([F.limits({}, true), F.limits({ location: 'M'.repeat(44), line: 'M'.repeat(29) }, true)], [{ camera: 34, settings: 43 }, { camera: 12, settings: 30 }]);
  // Too long for its line, the words are cut at the last whole one
  assert.equal(F.wordsTo('Kreuzstraße, Leipzig', 20), 'Kreuzstraße, Leipzig');
  assert.equal(F.wordsTo('Kreuzstraße, Leipzig', 17), 'Kreuzstraße');
  assert.equal(F.wordsTo('Kreuzstraße, Leipzig ', 20), 'Kreuzstraße, Leipzig');
  assert.equal(F.wordsTo('December 2, 2026 · @majid', 22), 'December 2, 2026');
  assert.equal(F.wordsTo('Augustusplatz', 6), 'August');
  assert.equal(F.wordsTo('ab \u{1F600}\u{1F600}', 3), 'ab');
  const tooLong = (n) => 'M'.repeat(n);
  for (const b of [0, 3, 6]) {
    const L = F.layout(crop, b, { camera: 'RICOH GR III', settings: EXP, location: tooLong(lim.place), line: tooLong(lim.line) });
    const wide = (ln) => Array.from(ln.text).length * 0.6 * F.K[ln.kind] * L.u;
    assert.equal(L.lines.length, 4);
    assert.ok(L.lines.every((ln) => wide(ln) <= ln.max), 'border ' + b);
    // Each row's two sides fit beside each other
    for (const r of [0, 2]) assert.ok(wide(L.lines[r]) + F.K.side * L.u + wide(L.lines[r + 1]) <= L.pw - 2 * L.inset);
  }
}
// A panorama is framed as a 16:9 photo of its height; with no border a line stops as far from the edge as the photo's gap
assert.equal(F.layout({ x: 0, y: 0, w: 3000, h: 1000 }, 6, {}).b, Math.round(6 * 1000 * 16 / 9 / 100));
assert.deepEqual([0, 3, 6].map((b) => F.layout(crop, b, { camera: 'GR' }).inset), [52, 52, 73]);

// Slices: equal parts in reading order, covering the crop exactly on whole pixels
{
  const parts = F.sliceRects({ x: 10, y: 20, w: 1000, h: 400 }, 3, 2);
  assert.equal(parts.length, 6);
  assert.deepEqual(parts.slice(0, 3).map((r) => [r.x, r.w]), [[10, 333], [343, 334], [677, 333]]);
  assert.deepEqual([parts[3].y, parts[3].h, parts[0].h], [220, 200, 200]);
  assert.equal(parts.slice(0, 3).reduce((n, r) => n + r.w, 0), 1000);
  assert.deepEqual(F.sliceRects({ x: 0, y: 0, w: 5, h: 5 }, 1, 1), [{ x: 0, y: 0, w: 5, h: 5 }]);
  // As many slices as come nearest to 3:4 each; never one, nor past 20.
  assert.deepEqual([3 / 2, 3, 16 / 9, 2 / 3, 1, 90].map(F.slicesFor), [2, 4, 2, 2, 2, 20]);
  // A corner drawn by hand reads as a whole ratio when near one, else against 1, its way round kept, within 10:1.
  assert.deepEqual([[400, 300], [300, 403], [137, 100], [100, 137], [100, 100], [1, 900]].map(([w, h]) => F.sidesOf(w, h)), [['4', '3'], ['3', '4'], ['1.37', '1'], ['1', '1.37'], ['1', '1'], ['1', '10']]);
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

// A size's ratio: exact when it is one to a pixel or two (a camera's 3:2 seldom is, quite), else the nearest simple one
assert.deepEqual([[1080, 1080], [4480, 5600], [3012, 2007], [2007, 3012], [1920, 1080], [3374, 2691], [2691, 3374], [1004, 2007], [3000, 2540], [9000, 700]].map(([w, h]) => F.ratioName(w, h)),
  ['1:1', '4:5', '3:2', '2:3', '16:9', '≈5:4', '≈4:5', '1:2', '≈6:5', '≈13:1']);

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

  // What leaves: every export names the app in its EXIF Software (F.MARK); with Remove at All, nothing else (the
  // original's bytes lose theirs), at None, the photo's too (the bytes get it rebuilt, their image data untouched), at
  // Location, the photo's EXIF but its GPS, and no XMP or IPTC, which can name the place too. Only a
  // file without the photo's metadata is named -clean.
  const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x0f, 0, 2, 0, 0, 0, 3, 0x47, 0x52, 0, 0, 0, 0, 0, 0]; // Make: GR
  const src = Uint8Array.from([0xff, 0xd8, ...seg(0xe1, 'Exif\0\0', tiff), ...scan]);
  const out = (remove, framed = false, n = 1, jpeg = null) => F.output({ name: 'p', src, jpeg, remove, framed, n });
  const mark = JPEG.exifFrom(null, F.MARK), carried = JPEG.exifFrom(src, F.MARK);
  assert.ok(Buffer.from(mark).includes('Frame (https://aefmr.app)\0') && Buffer.from(carried).includes('GR\0') && Buffer.from(carried).includes(F.MARK));
  assert.equal(JPEG.exifFrom(null), null);
  for (const [remove, exif, name] of [['all', mark, 'p-clean'], ['location', carried, 'p'], ['none', carried, 'p']]) {
    const o = out(remove, false, 1, src);
    assert.deepEqual([JPEG.exifFrom(o.bytes), F.cleanJPEG(o.bytes), o.names], [exif, F.cleanJPEG(src), [name]]);
  }
  assert.deepEqual([out('all').exif, out('all').names, out('all', true).names], [mark, ['p-clean'], ['p-frame']]);
  assert.deepEqual([out('none').exif, out('none').names, out('none', true).names], [carried, ['p'], ['p-frame']]);
  // A JFIF header keeps the lead; the new EXIF follows it, before the rest, and the old leaves.
  const markers = (b) => [...JPEG.segments(b)].map(([m]) => m);
  assert.deepEqual(markers(F.withExif(jpeg, mark)), [0xe0, 0xe1, 0xdb, 0xfe, 0xe1, 0xe2, 0xee, 0xc0, 0xc4, 0xe2, 0xda]);
  assert.deepEqual(JPEG.exifFrom(F.withExif(jpeg, mark)), mark);
  assert.deepEqual([out('all', false, 3).names, out('none', false, 2).names], [['p-1of3', 'p-2of3', 'p-3of3'], ['p-1of2', 'p-2of2']]);
  // The original's bytes: None keeps XMP and IPTC, Location drops them with the GPS.
  const named = Uint8Array.from([...src.subarray(0, 2), ...seg(0xe1, 'http://ns.adobe.com/xap/1.0/\0City'), ...seg(0xed, 'Photoshop 3.0\0City'), ...src.subarray(2)]);
  const holds = (remove) => Buffer.from(F.output({ name: 'p', src: named, jpeg: named, remove, framed: false, n: 1 }).bytes).includes('City');
  assert.deepEqual([holds('none'), holds('location'), holds('all')], [true, false, false]);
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
  await subjectTest;
  console.log('frame.js: all checks pass');
})().catch((e) => { console.error(e); process.exit(1); });
