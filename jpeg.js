// JPEG export: a baseline encoder fed by RGBA strips, and a fresh EXIF block for it. No UI; used by the app and test-jpeg.js (Node).
//
// The forward DCT, the quality scaling and the Huffman tables follow jpeg-js's lib/encoder.js (npm jpeg-js 0.4.4),
// itself a port of Adobe's as3corelib encoder. Their notices:
/*
  Copyright (c) 2008, Adobe Systems Incorporated
  All rights reserved.

  Redistribution and use in source and binary forms, with or without
  modification, are permitted provided that the following conditions are
  met:

  * Redistributions of source code must retain the above copyright notice,
    this list of conditions and the following disclaimer.

  * Redistributions in binary form must reproduce the above copyright
    notice, this list of conditions and the following disclaimer in the
    documentation and/or other materials provided with the distribution.

  * Neither the name of Adobe Systems Incorporated nor the names of its
    contributors may be used to endorse or promote products derived from
    this software without specific prior written permission.

  THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS
  IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
  THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
  PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR
  CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
  EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
  PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
  PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
  LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
  NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
  SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/
/*
  Copyright (c) 2014, Eugene Ware
  All rights reserved.

  Redistribution and use in source and binary forms, with or without
  modification, are permitted provided that the following conditions are met:

  1. Redistributions of source code must retain the above copyright
     notice, this list of conditions and the following disclaimer.
  2. Redistributions in binary form must reproduce the above copyright
     notice, this list of conditions and the following disclaimer in the
     documentation and/or other materials provided with the distribution.
  3. Neither the name of Eugene Ware nor the names of its contributors
     may be used to endorse or promote products derived from this software
     without specific prior written permission.

  THIS SOFTWARE IS PROVIDED BY EUGENE WARE ''AS IS'' AND ANY
  EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
  WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
  DISCLAIMED. IN NO EVENT SHALL EUGENE WARE BE LIABLE FOR ANY
  DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
  (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
  LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
  ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
  (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
  SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/
(globalThis.BUILD ||= []).push(102); // the deploy it came with (app.js checks that all agree)
(function (root) {
  'use strict';

  const bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  // This script, for encode()'s workers: only the page's copy knows it. As a worker it must come with _headers' embedder
  // policy, or the isolated page refuses it.
  const WORKER_SRC = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : null;
  const ascii = (b, from, to) => String.fromCharCode.apply(null, b.subarray(from, to));

  // ---- Tables (ITU T.81, Annex K) -------------------------------------------------

  // ZIGZAG[i]: the zigzag position of the coefficient at row-major index i.
  const ZIGZAG = Uint8Array.of(
    0, 1, 5, 6, 14, 15, 27, 28, 2, 4, 7, 13, 16, 26, 29, 42, 3, 8, 12, 17, 25, 30, 41, 43, 9, 11, 18, 24, 31, 40, 44, 53,
    10, 19, 23, 32, 39, 45, 52, 54, 20, 22, 33, 38, 46, 51, 55, 60, 21, 34, 37, 47, 50, 56, 59, 61, 35, 36, 48, 49, 57, 58, 62, 63);
  const LUMA_Q = [
    16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
  const CHROMA_Q = [
    17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
    ...new Array(32).fill(99)];
  // [count of codes per length 1..16, symbols]
  const DC_LUMA = [[0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
  const DC_CHROMA = [[0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
  const AC_LUMA = [[0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d], [
    0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08,
    0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
    0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59,
    0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
    0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6,
    0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
    0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa]];
  const AC_CHROMA = [[0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77], [
    0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71, 0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91,
    0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0, 0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
    0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58,
    0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
    0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4,
    0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
    0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa]];

  // Code and bit length per symbol (Annex C).
  function huffman([counts, symbols]) {
    const code = new Uint16Array(256), size = new Uint8Array(256);
    for (let len = 1, c = 0, k = 0; len <= 16; len++, c <<= 1) {
      for (let i = 0; i < counts[len - 1]; i++, c++, k++) { code[symbols[k]] = c; size[symbols[k]] = len; }
    }
    return { code, size };
  }
  const HUFF_Y = { dc: huffman(DC_LUMA), ac: huffman(AC_LUMA) }, HUFF_C = { dc: huffman(DC_CHROMA), ac: huffman(AC_CHROMA) };

  // libjpeg's quality scaling. f folds the AAN DCT's output scale into the divisor, in row-major order.
  const AAN = [1, 1.387039845, 1.306562965, 1.175875602, 1, 0.785694958, 0.5411961, 0.275899379];
  function quant(base, quality) {
    const s = quality < 50 ? Math.floor(5000 / quality) : 200 - quality * 2;
    const dqt = new Uint8Array(64), f = new Float64Array(64);
    for (let i = 0; i < 64; i++) {
      const q = Math.min(255, Math.max(1, Math.floor((base[i] * s + 50) / 100)));
      dqt[ZIGZAG[i]] = q;
      f[i] = 1 / (q * AAN[i >> 3] * AAN[i & 7] * 8);
    }
    return { dqt, f };
  }

  // AAN float forward DCT, in place on the 8x8 block at d[o .. o + 63]. Its output is scaled; quant() undoes that.
  function fdct(d, o) {
    for (let i = o; i < o + 64; i += 8) {
      const t0 = d[i] + d[i + 7], t7 = d[i] - d[i + 7], t1 = d[i + 1] + d[i + 6], t6 = d[i + 1] - d[i + 6];
      const t2 = d[i + 2] + d[i + 5], t5 = d[i + 2] - d[i + 5], t3 = d[i + 3] + d[i + 4], t4 = d[i + 3] - d[i + 4];
      const t10 = t0 + t3, t13 = t0 - t3, t11 = t1 + t2, t12 = t1 - t2;
      d[i] = t10 + t11;
      d[i + 4] = t10 - t11;
      const z1 = (t12 + t13) * 0.707106781;
      d[i + 2] = t13 + z1;
      d[i + 6] = t13 - z1;
      const o10 = t4 + t5, o11 = t5 + t6, o12 = t6 + t7;
      const z5 = (o10 - o12) * 0.382683433, z2 = 0.5411961 * o10 + z5, z4 = 1.306562965 * o12 + z5, z3 = o11 * 0.707106781;
      const z11 = t7 + z3, z13 = t7 - z3;
      d[i + 5] = z13 + z2;
      d[i + 3] = z13 - z2;
      d[i + 1] = z11 + z4;
      d[i + 7] = z11 - z4;
    }
    for (let i = o; i < o + 8; i++) {
      const t0 = d[i] + d[i + 56], t7 = d[i] - d[i + 56], t1 = d[i + 8] + d[i + 48], t6 = d[i + 8] - d[i + 48];
      const t2 = d[i + 16] + d[i + 40], t5 = d[i + 16] - d[i + 40], t3 = d[i + 24] + d[i + 32], t4 = d[i + 24] - d[i + 32];
      const t10 = t0 + t3, t13 = t0 - t3, t11 = t1 + t2, t12 = t1 - t2;
      d[i] = t10 + t11;
      d[i + 32] = t10 - t11;
      const z1 = (t12 + t13) * 0.707106781;
      d[i + 16] = t13 + z1;
      d[i + 48] = t13 - z1;
      const o10 = t4 + t5, o11 = t5 + t6, o12 = t6 + t7;
      const z5 = (o10 - o12) * 0.382683433, z2 = 0.5411961 * o10 + z5, z4 = 1.306562965 * o12 + z5, z3 = o11 * 0.707106781;
      const z11 = t7 + z3, z13 = t7 - z3;
      d[i + 40] = z13 + z2;
      d[i + 24] = z13 - z2;
      d[i + 8] = z11 + z4;
      d[i + 56] = z11 - z4;
    }
  }

  function segment(marker, ...pieces) {
    const len = pieces.reduce((n, p) => n + p.length, 2);
    if (len > 0xffff) throw new Error('JPEG: segment of ' + len + ' bytes is too long');
    const out = new Uint8Array(2 + len);
    out.set([0xff, marker, len >> 8, len & 255]);
    pieces.reduce((o, p) => (out.set(p, o), o + p.length), 4);
    return out;
  }

  // ---- Encoder ------------------------------------------------------------------

  // The entropy-coded data of whole bands (MCU rows) of RGBA, the first being band `first` of the image; a short last band
  // repeats its last row. Each band after the image's first follows a restart marker (one per MCU row, DRI in encode()),
  // so its DC starts over and it encodes on its own: on any thread, in any order, to the same bytes. 4:2:0: a band is 16
  // rows, an MCU four Y blocks and one each of Cb and Cr, the mean of each 2x2 square; full (4:4:4): 8 rows, one block each.
  function scan(width, rgba, first, quality, full = false) {
    const qy = quant(LUMA_Q, quality), qc = quant(CHROMA_Q, quality), S = full ? 8 : 16;
    const stride = width * 4, rows = rgba.length / stride, mcus = Math.ceil(width / S);
    let out = new Uint8Array(Math.max(1 << 16, rgba.length)), pos = 0, acc = 0, nbits = 0;
    function put(code, len) {
      acc = (acc << len) | code; // only the low nbits + len (< 32) bits matter
      nbits += len;
      while (nbits >= 8) {
        nbits -= 8;
        const b = (acc >> nbits) & 255;
        out[pos++] = b;
        if (b === 255) out[pos++] = 0;
      }
    }
    const pad = () => { if (nbits) put((1 << (8 - nbits)) - 1, 8 - nbits); }; // to a whole byte, with ones

    const blk = new Float64Array(384), zz = new Int32Array(64); // the MCU: 4 Y blocks, Cb, Cr (Y, Cb, Cr when full)
    function block(o, f, dc, H) {
      fdct(blk, o);
      for (let i = 0; i < 64; i++) {
        const v = blk[o + i] * f[i];
        zz[ZIGZAG[i]] = v > 0 ? (v + 0.5) | 0 : (v - 0.5) | 0;
      }
      const diff = zz[0] - dc, ad = diff < 0 ? -diff : diff, ds = ad ? 32 - Math.clz32(ad) : 0;
      put(H.dc.code[ds], H.dc.size[ds]);
      if (ds) put((diff < 0 ? diff - 1 : diff) & ((1 << ds) - 1), ds);
      const code = H.ac.code, size = H.ac.size;
      let last = 63;
      while (last && !zz[last]) last--;
      for (let i = 1, run = 0; i <= last; i++) {
        const v = zz[i];
        if (!v) { run++; continue; }
        for (; run > 15; run -= 16) put(code[0xf0], size[0xf0]);
        const a = v < 0 ? -v : v, s = 32 - Math.clz32(a), sym = (run << 4) | s;
        put(code[sym], size[sym]);
        put((v < 0 ? v - 1 : v) & ((1 << s) - 1), s);
        run = 0;
      }
      if (last < 63) put(code[0], size[0]);
      return zz[0];
    }

    const rowAt = new Int32Array(16);
    const colAt = Int32Array.from({ length: mcus * S }, (_, x) => Math.min(x, width - 1) * 4); // past the edges: repeat the last column
    for (let y = 0, b = first; y < rows; y += S, b++) {
      if (b) { pad(); out[pos++] = 0xff; out[pos++] = 0xd0 + ((b - 1) & 7); } // RST0..7 in turn
      for (let r = 0; r < S; r++) rowAt[r] = Math.min(y + r, rows - 1) * stride; // ... and the last row
      let dcY = 0, dcB = 0, dcR = 0;
      for (let m = 0; m < mcus; m++) {
        if (full) {
          for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
              const p = rowAt[r] + colAt[m * 8 + c], R = rgba[p], G = rgba[p + 1], B = rgba[p + 2], k = (r << 3) | c;
              blk[k] = 0.299 * R + 0.587 * G + 0.114 * B - 128;
              blk[k + 64] = -0.168736 * R - 0.331264 * G + 0.5 * B;
              blk[k + 128] = 0.5 * R - 0.418688 * G - 0.081312 * B;
            }
          }
          dcY = block(0, qy.f, dcY, HUFF_Y);
          dcB = block(64, qc.f, dcB, HUFF_C);
          dcR = block(128, qc.f, dcR, HUFF_C);
        } else {
          blk.fill(0, 256);
          for (let r = 0; r < 16; r++) {
            const ro = rowAt[r], yo = ((r & 8) << 4) | ((r & 7) << 3), co = 256 + ((r >> 1) << 3);
            for (let c = 0, x = m * 16; c < 16; c++, x++) {
              const p = ro + colAt[x], R = rgba[p], G = rgba[p + 1], B = rgba[p + 2], k = co + (c >> 1);
              blk[yo | ((c & 8) << 3) | (c & 7)] = 0.299 * R + 0.587 * G + 0.114 * B - 128;
              blk[k] += -0.042184 * R - 0.082816 * G + 0.125 * B; // Cb and Cr: the mean of each 2x2 square
              blk[k + 64] += 0.125 * R - 0.104672 * G - 0.020328 * B;
            }
          }
          dcY = block(0, qy.f, dcY, HUFF_Y);
          dcY = block(64, qy.f, dcY, HUFF_Y);
          dcY = block(128, qy.f, dcY, HUFF_Y);
          dcY = block(192, qy.f, dcY, HUFF_Y);
          dcB = block(256, qc.f, dcB, HUFF_C);
          dcR = block(320, qc.f, dcR, HUFF_C);
        }
        if (pos > out.length - 8192) { const o = new Uint8Array(out.length * 2); o.set(out); out = o; } // an MCU is under 3 KB
      }
    }
    pad();
    return out.slice(0, pos);
  }

  // Baseline JPEG, YCbCr 4:2:0, or 4:4:4 with full (colour at every pixel), from RGBA strips (whole rows each, top to
  // bottom). It writes SOI, EXIF (APP1) and the ICC profile (APP2) when given, the tables, the scan and EOI: no JFIF, no
  // comments, nothing else. icc: raw profile bytes or null. exif: 'Exif\0\0' + TIFF, or null. onProgress(done 0..1) as
  // the bands are encoded.
  // The rows go out in pieces of 64 to the workers (jpeg.js again), one piece each at a time, at most two per worker
  // held; without workers (Node, none would start, one failed, or another encode has them) each piece is encoded here.
  async function encode(width, height, strips, { quality = 92, full = false, icc = null, exif = null, onProgress = null } = {}) {
    if (!(width >= 1 && width <= 65535 && height >= 1 && height <= 65535)) throw new Error('JPEG: bad size ' + width + 'x' + height);
    if (!(quality >= 1 && quality <= 100)) throw new Error('JPEG: bad quality ' + quality);
    if (exif && ascii(exif, 0, 6) !== 'Exif\0\0') throw new Error('JPEG: EXIF must start with Exif\\0\\0');
    quality = Math.round(quality);
    const qy = quant(LUMA_Q, quality), qc = quant(CHROMA_Q, quality), S = full ? 8 : 16, mcus = Math.ceil(width / S);
    const parts = [Uint8Array.of(0xff, 0xd8)];
    if (exif) parts.push(segment(0xe1, exif)); // EXIF's standard wants APP1 right after SOI
    if (icc && icc.length) {
      const CHUNK = 65519, n = Math.ceil(icc.length / CHUNK); // 65535 minus the length field and the 14-byte header
      for (let i = 0; i < n; i++) parts.push(segment(0xe2, bytes('ICC_PROFILE\0'), [i + 1, n], icc.subarray(i * CHUNK, (i + 1) * CHUNK)));
    }
    parts.push(
      segment(0xdb, [0], qy.dqt, [1], qc.dqt),
      segment(0xc0, [8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, full ? 0x11 : 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]),
      segment(0xc4, [0x00], ...DC_LUMA, [0x10], ...AC_LUMA, [0x01], ...DC_CHROMA, [0x11], ...AC_CHROMA),
      segment(0xdd, [mcus >> 8, mcus & 255]), // a restart marker after every MCU row
      segment(0xda, [3, 1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0]));

    const stride = width * 4, PIECE = 64 * stride; // 64 rows: four bands, eight when full
    const pool = hire(), free = pool.slice(), pieces = [];
    let wake = null, failed = null, encoded = 0;
    const idle = async () => {
      while (!free.length && !failed) await new Promise((r) => { wake = r; });
      if (failed) throw failed;
      return free.pop();
    };
    const done = (rows) => { encoded += rows; if (onProgress) onProgress(encoded / height); };
    async function send(rgba, first) {
      const rows = rgba.length / stride;
      if (pool.length && pieces.length >= 2 * pool.length) await pieces[pieces.length - 2 * pool.length];
      const w = pool.length && !broken && await idle();
      // No workers, or one failed before it had a job (its script couldn't load): this piece is encoded here.
      if (!w || broken) { pieces.push(scan(width, rgba, first, quality, full)); return done(rows); }
      const job = new Promise((resolve, reject) => {
        w.onmessage = (e) => { w.fail = null; free.push(w); done(rows); resolve(e.data); if (wake) wake(); };
        w.fail = (err) => { failed = err; reject(err); if (wake) wake(); };
      });
      job.catch(() => {}); // seen by Promise.all below, or by idle()
      // An object, not the array of the deploys before 4:4:4: their worker (after a rollback) fails on it, loudly, rather
      // than encoding 4:2:0 under this header's 4:4:4.
      w.postMessage({ job: [width, rgba, first, quality, full] }, [rgba.buffer]);
      pieces.push(job);
    }

    let piece = new Uint8Array(PIECE), fill = 0, got = 0, band = 0;
    try {
      for await (const rgba of strips) {
        if (rgba.length % stride) throw new Error('JPEG: a strip of ' + rgba.length + ' bytes is not whole rows');
        if (got + rgba.length / stride > height) throw new Error('JPEG: got more than ' + height + ' rows');
        got += rgba.length / stride;
        for (let s = 0; s < rgba.length;) {
          const n = Math.min(rgba.length - s, PIECE - fill);
          piece.set(rgba.subarray(s, s + n), fill);
          fill += n;
          s += n;
          if (fill === PIECE) { await send(piece, band); band += 64 / S; piece = new Uint8Array(PIECE); fill = 0; }
        }
      }
      if (got !== height) throw new Error('JPEG: got ' + got + ' rows, expected ' + height);
      if (fill) await send(piece.subarray(0, fill), band);
      parts.push(...await Promise.all(pieces), Uint8Array.of(0xff, 0xd9));
    } catch (err) {
      if (pool.length) { pool.forEach((w) => w.terminate()); workers = null; } // stop what they still do; the next encode starts afresh
      throw err;
    } finally { if (pool.length) hired = false; }
    return new Blob(parts, { type: 'image/jpeg' });
  }

  // encode()'s workers, started at the first export and kept for the next: each start fetches jpeg.js again, through the
  // service worker, which waits on the network first. None in Node, or if they won't start; none while another has them.
  // Each is heard from the start: one whose script can't load (offline, uncached) fails before any job, and that error,
  // unheard, left its first job waiting forever. After any failure (broken) this page encodes on its own.
  let workers = null, hired = false, broken = false;
  function hire() {
    if (hired || broken) return [];
    if (!workers) {
      workers = [];
      try {
        if (WORKER_SRC && typeof Worker !== 'undefined') for (let i = 0; i < Math.min(4, navigator.hardwareConcurrency || 2); i++) {
          const w = new Worker(WORKER_SRC);
          w.onerror = (e) => { e.preventDefault(); broken = true; if (w.fail) w.fail(new Error('JPEG: ' + (e.message || 'a worker failed'))); };
          workers.push(w);
        }
      } catch (err) { workers.forEach((w) => w.terminate()); workers = []; }
    }
    hired = workers.length > 0;
    return workers;
  }

  // ---- Reading --------------------------------------------------------------------

  // A JPEG's segments before its image data, in order, as [marker, start, end]: start at its FF, end just past it. The last
  // is SOS, the scan's header, unless the file is cut short or malformed. Fill bytes are skipped; nothing if not a JPEG.
  function* segments(buf) {
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return;
    for (let i = 2; i + 4 <= buf.length && buf[i] === 0xff;) {
      const m = buf[i + 1];
      if (m === 0xff) { i++; continue; } // fill byte
      if (m === 0xd9) return; // the end, before any image data
      const end = i + 2 + ((buf[i + 2] << 8) | buf[i + 3]);
      yield [m, i, end];
      if (m === 0xda) return;
      i = end;
    }
  }

  // ---- EXIF ---------------------------------------------------------------------

  const SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]; // bytes per value, by TIFF type
  const UNIT = [0, 1, 1, 2, 4, 4, 1, 1, 2, 4, 4, 4, 8]; // byte-swap unit: a rational is two LONGs
  const IFD0_TAGS = [0x010e, 0x010f, 0x0110, 0x0131, 0x0132, 0x013b, 0x8298]; // Description, Make, Model, Software, DateTime, Artist, Copyright
  const EXIF_IFD = 0x8769, GPS_IFD = 0x8825;

  // A fresh 'Exif\0\0' + big-endian TIFF for our export, from the original file (a JPEG, or a DNG/TIFF; null for none),
  // with software (the app's mark, in place of the camera's firmware) as its Software when given; null when it has
  // nothing. Rebuilt, not copied: IFD0 keeps the description, camera, software, date and author tags and gets Orientation
  // 1 (our pixels are upright), the Exif IFD loses the MakerNote, large UNDEFINED blobs and the Interop pointer (its
  // offset would dangle), GPS is kept whole (or left out, with
  // located false), and there is no thumbnail IFD.
  function exifFrom(buf, software = '', located = true) {
    let [ifd0, exif, gps] = buf ? read(buf) : [[], [], []];
    if (!located) gps = [];
    if (software) ifd0 = ifd0.filter((e) => e.tag !== 0x0131).concat({ tag: 0x0131, type: 2, count: software.length + 1, data: bytes(software + '\0') });
    if (!ifd0.length && !exif.length && !gps.length) return null;

    const ptr = (tag) => ({ tag, type: 4, count: 1, data: new Uint8Array(4) });
    const toExif = ptr(EXIF_IFD), toGPS = ptr(GPS_IFD);
    ifd0.push({ tag: 0x0112, type: 3, count: 1, data: Uint8Array.of(0, 1) });
    if (exif.length) ifd0.push(toExif);
    if (gps.length) ifd0.push(toGPS);
    ifd0.sort((a, b) => a.tag - b.tag);
    const ifds = [ifd0, exif, gps].filter((e) => e.length), offs = [];
    let size = 8; // TIFF header; each IFD is followed by its values that don't fit in 4 bytes, at even offsets
    for (const e of ifds) { offs.push(size); size += 6 + 12 * e.length + e.reduce((n, x) => n + (x.data.length > 4 ? (x.data.length + 1) & ~1 : 0), 0); }
    if (exif.length) new DataView(toExif.data.buffer).setUint32(0, offs[1]);
    if (gps.length) new DataView(toGPS.data.buffer).setUint32(0, offs[ifds.indexOf(gps)]);
    const out = new Uint8Array(6 + size), w = new DataView(out.buffer);
    out.set(bytes('Exif\0\0MM\0\x2a\0\0\0\x08'));
    ifds.forEach((e, k) => {
      let p = 6 + offs[k], d = p + 6 + 12 * e.length; // the next-IFD offset stays 0: no thumbnail
      w.setUint16(p, e.length);
      for (const x of e) {
        w.setUint16(p + 2, x.tag);
        w.setUint16(p + 4, x.type);
        w.setUint32(p + 6, x.count);
        if (x.data.length > 4) { w.setUint32(p + 10, d - 6); out.set(x.data, d); d += (x.data.length + 1) & ~1; }
        else out.set(x.data, p + 10);
        p += 12;
      }
    });
    return out;
  }
  // What exifFrom keeps of a file's EXIF: [IFD0, Exif IFD, GPS IFD], each empty where it has none.
  function read(buf) {
    let t = buf;
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      t = null;
      for (const [m, i, end] of segments(buf)) if (m === 0xe1 && ascii(buf, i + 4, i + 10) === 'Exif\0\0') { t = buf.subarray(i + 10, end); break; }
      if (!t) return [[], [], []];
    }
    const le = t[0] === 0x49 && t[1] === 0x49 && t[2] === 42 && t[3] === 0;
    if (t.length < 8 || (!le && !(t[0] === 0x4d && t[1] === 0x4d && t[2] === 0 && t[3] === 42))) return [[], [], []];
    const v = new DataView(t.buffer, t.byteOffset, t.byteLength);

    // The entries keep() accepts, values turned big-endian, sorted by tag. Entries pointing outside the file are dropped.
    function ifd(off, keep) {
      const out = [];
      if (!off || off + 2 > t.length) return out;
      for (let i = 0, n = v.getUint16(off, le); i < n && off + 14 + 12 * i <= t.length; i++) {
        const p = off + 2 + 12 * i, tag = v.getUint16(p, le), type = v.getUint16(p + 2, le), count = v.getUint32(p + 4, le), size = SIZE[type] * count;
        if (!SIZE[type] || !keep(tag, type, count)) continue;
        const at = size <= 4 ? p + 8 : v.getUint32(p + 8, le);
        if (at + size > t.length) continue;
        const data = new Uint8Array(t.subarray(at, at + size)); // a copy: Buffer.slice would share, and we swap in place
        if (le) for (let j = 0, u = UNIT[type]; u > 1 && j < size; j += u) data.subarray(j, j + u).reverse();
        out.push({ tag, type, count, data });
      }
      return out.sort((a, b) => a.tag - b.tag).filter((e, i, a) => !i || e.tag !== a[i - 1].tag);
    }
    const first = v.getUint32(4, le);
    const pointer = (tag) => { const e = ifd(first, (g, type, count) => g === tag && type === 4 && count === 1)[0]; return e ? new DataView(e.data.buffer).getUint32(0) : 0; };
    return [ifd(first, (tag) => IFD0_TAGS.includes(tag)), ifd(pointer(EXIF_IFD), (tag, type, count) => tag !== 0x927c && tag !== 0xa005 && !(type === 7 && count > 64)), ifd(pointer(GPS_IFD), () => true)];
  }

  root.JPEG = { encode, exifFrom, segments, ascii, scan }; // ascii for frame.js; scan for test-jpeg.js's fake workers
  // In a worker of encode()'s pool, jpeg.js encodes the pieces it is sent.
  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    // A page before 4:4:4 sends the array alone, without full: 4:2:0, as its header says.
    root.onmessage = ({ data }) => {
      const [width, rgba, first, quality, full] = data.job || data, out = scan(width, rgba, first, quality, full);
      root.postMessage(out, [out.buffer]);
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
