// SPDX-License-Identifier: GPL-3.0-only
// Pure-JavaScript SM3 port for the JSSDK Goja Host API.
// Adapted from upstream jackotom/hongguo-drama/src/native/sm3.js.
// Uses Uint8Array instead of Node Buffer and does not depend on BigInt.
function sm3(input) {
  const source = typeof input === "string" ? host.utf8Encode(input) : input;
  if (!source || typeof source.length !== "number") throw new Error("SM3 input must be bytes or text");
  const length = source.length;
  if (!Number.isSafeInteger(length) || length > 8 * 1024 * 1024) throw new Error("SM3 input too large");
  const total = Math.ceil((length + 9) / 64) * 64;
  const data = new Uint8Array(total);
  for (let i = 0; i < length; i++) data[i] = source[i] & 255;
  data[length] = 0x80;
  const bitLength = length * 8;
  const low = bitLength >>> 0;
  const high = Math.floor(bitLength / 0x100000000) >>> 0;
  write32(data, total - 8, high);
  write32(data, total - 4, low);

  const state = new Uint32Array([
    0x7380166f, 0x4914b2b9, 0x172442d7, 0xda8a0600,
    0xa96f30bc, 0x163138aa, 0xe38dee4d, 0xb0fb0e4e
  ]);
  const words = new Uint32Array(68);
  const expanded = new Uint32Array(64);

  for (let offset = 0; offset < total; offset += 64) {
    for (let i = 0; i < 16; i++) words[i] = read32(data, offset + i * 4);
    for (let i = 16; i < 68; i++) {
      const x = (words[i - 16] ^ words[i - 9] ^ rotate(words[i - 3], 15)) >>> 0;
      words[i] = (x ^ rotate(x, 15) ^ rotate(x, 23) ^ rotate(words[i - 13], 7) ^ words[i - 6]) >>> 0;
    }
    for (let i = 0; i < 64; i++) expanded[i] = (words[i] ^ words[i + 4]) >>> 0;

    let a = state[0], b = state[1], c = state[2], d = state[3];
    let e = state[4], f = state[5], g = state[6], h = state[7];
    for (let i = 0; i < 64; i++) {
      const a12 = rotate(a, 12);
      const s1 = rotate((a12 + e + rotate(i < 16 ? 0x79cc4519 : 0x7a879d8a, i)) >>> 0, 7);
      const s2 = (s1 ^ a12) >>> 0;
      const ff = i < 16 ? (a ^ b ^ c) : ((a & b) | (a & c) | (b & c));
      const gg = i < 16 ? (e ^ f ^ g) : ((e & f) | (~e & g));
      const t1 = (ff + d + s2 + expanded[i]) >>> 0;
      const t2 = (gg + h + s1 + words[i]) >>> 0;
      d = c; c = rotate(b, 9); b = a; a = t1;
      h = g; g = rotate(f, 19); f = e;
      e = (t2 ^ rotate(t2, 9) ^ rotate(t2, 17)) >>> 0;
    }
    state[0] ^= a; state[1] ^= b; state[2] ^= c; state[3] ^= d;
    state[4] ^= e; state[5] ^= f; state[6] ^= g; state[7] ^= h;
  }
  const digest = new Uint8Array(32);
  for (let i = 0; i < 8; i++) write32(digest, i * 4, state[i]);
  return digest;
}
function rotate(value, bits) {
  const n = bits & 31;
  return ((value << n) | (value >>> ((32 - n) & 31))) >>> 0;
}
function read32(bytes, offset) {
  return (((bytes[offset] << 24) | (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0);
}
function write32(bytes, offset, value) {
  bytes[offset] = value >>> 24;
  bytes[offset + 1] = value >>> 16;
  bytes[offset + 2] = value >>> 8;
  bytes[offset + 3] = value;
}
module.exports = { sm3 };
