// SPDX-License-Identifier: GPL-3.0-only
// Red Fruit App source: official App first, official public website fallback.
// No account cookies/tokens are used. Protected media is never bypassed.
"use strict";
const __factories=Object.create(null);
__factories["sm3"]=function(module,exports,host,moduleLoad){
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


};
__factories["search-signature"]=function(module,exports,host,moduleLoad){
// SPDX-License-Identifier: GPL-3.0-only
// Goja-compatible Hongguo App search signer, adapted from the pinned upstream app-source.js.
// Buffer-like values below are Uint8Array-backed; cryptography is delegated to the JSSDK Host.
"use strict";

class HGBytes extends Uint8Array {
  static isBuffer(value) { return value instanceof Uint8Array && typeof value.byteLength === 'number'; }
  static alloc(size, fill = 0) {
    if (!Number.isSafeInteger(size) || size < 0 || size > 8 * 1024 * 1024) throw new RangeError("byte buffer size invalid");
    const result = new HGBytes(size);
    if (fill) result.fill(fill & 255);
    return result;
  }
  static from(value, encoding) {
    if (typeof value === "string") {
      const mode = String(encoding || "utf8").toLowerCase();
      if (mode === "hex") {
        if ((value.length & 1) || !/^(?:[0-9a-f]{2})*$/i.test(value)) throw new TypeError("invalid hex bytes");
        const result = new HGBytes(value.length / 2);
        for (let i = 0; i < result.length; i++) result[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
        return result;
      }
      if (mode === "base64" || mode === "base64url") {
        const normalized = mode === "base64url" ? value.replace(/-/g, "+").replace(/_/g, "/") : value;
        return new HGBytes(host.base64Decode(normalized));
      }
      if (mode === "ascii" || mode === "latin1") {
        const result = new HGBytes(value.length);
        for (let i = 0; i < value.length; i++) result[i] = value.charCodeAt(i) & 255;
        return result;
      }
      return new HGBytes(host.utf8Encode(value));
    }
    if (value instanceof ArrayBuffer) return new HGBytes(new Uint8Array(value));
    if (value && value.buffer instanceof ArrayBuffer && typeof value.length === "number") {
      return new HGBytes(Array.prototype.slice.call(value));
    }
    if (Array.isArray(value)) return new HGBytes(value);
    if (value && typeof value.length === "number") return new HGBytes(Array.prototype.slice.call(value));
    throw new TypeError("unsupported byte input");
  }
  static concat(chunks, totalLength) {
    if (!Array.isArray(chunks)) throw new TypeError("byte chunks required");
    let total = totalLength == null ? 0 : Number(totalLength);
    if (totalLength == null) for (const chunk of chunks) total += chunk.length;
    const result = new HGBytes(total);
    let offset = 0;
    for (const chunk of chunks) {
      const bytes = HGBytes.from(chunk);
      const count = Math.min(bytes.length, total - offset);
      if (count <= 0) break;
      result.set(bytes.subarray(0, count), offset);
      offset += count;
    }
    return result;
  }
  toString(encoding) {
    const mode = String(encoding || "utf8").toLowerCase();
    if (mode === "hex") return host.hexEncode(this);
    if (mode === "base64") return host.base64Encode(this);
    if (mode === "base64url") return host.base64Encode(this).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
    if (mode === "ascii" || mode === "latin1") {
      let output = "";
      for (let i = 0; i < this.length; i++) output += String.fromCharCode(this[i]);
      return output;
    }
    return host.utf8Decode(this);
  }
  writeUInt32LE(value, offset = 0) {
    this[offset] = value; this[offset + 1] = value >>> 8;
    this[offset + 2] = value >>> 16; this[offset + 3] = value >>> 24;
    return offset + 4;
  }
  writeUInt32BE(value, offset = 0) {
    this[offset] = value >>> 24; this[offset + 1] = value >>> 16;
    this[offset + 2] = value >>> 8; this[offset + 3] = value;
    return offset + 4;
  }
  readUInt32LE(offset = 0) {
    return (this[offset] | (this[offset + 1] << 8) | (this[offset + 2] << 16) | (this[offset + 3] << 24)) >>> 0;
  }
  readUInt32BE(offset = 0) {
    return ((this[offset] << 24) | (this[offset + 1] << 16) | (this[offset + 2] << 8) | this[offset + 3]) >>> 0;
  }
  writeBigUInt64LE(value, offset = 0) {
    let n = BigInt.asUintN(64, BigInt(value));
    for (let i = 0; i < 8; i++) { this[offset + i] = Number(n & 255n); n >>= 8n; }
    return offset + 8;
  }
  readBigUInt64LE(offset = 0) {
    let n = 0n;
    for (let i = 7; i >= 0; i--) n = (n << 8n) | BigInt(this[offset + i]);
    return n;
  }
  writeFloatLE(value, offset = 0) {
    const view = new DataView(this.buffer, this.byteOffset, this.byteLength);
    view.setFloat32(offset, Number(value), true);
    return offset + 4;
  }
  copy(target, targetStart = 0, sourceStart = 0, sourceEnd = this.length) {
    const count = Math.max(0, Math.min(sourceEnd, this.length) - sourceStart);
    target.set(this.subarray(sourceStart, sourceStart + count), targetStart);
    return count;
  }
}

const crypto = {
  randomBytes(size) {
    return HGBytes.from(host.randomBytes(size));
  },
  createHash(name) {
    const algorithm = String(name).toLowerCase();
    if (algorithm !== "md5") throw new Error("unsupported App search hash " + algorithm);
    let data = null;
    return {
      update(value) { data = HGBytes.from(value); return this; },
      digest(encoding) {
        const result = HGBytes.from(host.md5(data || HGBytes.alloc(0)));
        return encoding ? result.toString(encoding) : result;
      }
    };
  }
};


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

// 6.7 unified release.
// SPDX-License-Identifier: GPL-3.0-only
// Signing and Spade algorithms adapted from woshishiq1/drpys
// commit 22261adfa31435e3b3ef5a730b8a2a75bcaf1715, spider/js/红果果[短].js,
// via N3urda/hongguoTV eea73e6a45569a2cbbb9440f7cd5290c459b0b70.
// Changes: registered in-memory playback identity; pure JS SM3;
// bounded HTTPS transport; exact episode matching; supported codec selection.
// Crypto tables and SDK protocol constants below are not user credentials.
const localId = () => String(1000000000000000n + BigInt('0x' + crypto.randomBytes(6).toString('hex')));
const PROCESS_NONCE = crypto.randomBytes(18).toString('base64url');
const PROCESS_STARTED = Date.now();
let playbackQueue = Promise.resolve();
let playbackReadyAt = 0;
let playbackRejection = null;
let playbackEmptyRounds = 0;
let playbackIdentityResetAt = 0;
let preferredPlaybackRoute = '';
let preferredPlaybackPolicyRevision = 0;
let playbackV8CooldownUntil = 0;
let playbackV8Probe = null;
const V8_EMPTY_COOLDOWN_MS = 60 * 1000;
const VIDEO_API = 'https://api5-normal-sinfonlineb.fqnovel.com/novel/player/multi_video_model/v1/';
const VIDEO_DETAIL_API = 'https://api5-normal-sinfonlineb.fqnovel.com/novel/player/video_detail/v1/';
const VIDEO_TAB_API = 'https://api5-normal-sinfonlineb.fqnovel.com/reading/bookapi/video_tab/multi_video_model/v1/';
const PLAYER_API = 'https://api5-normal-sinfonlineb.fqnovel.com/novel/player/multi_video_model/player/v1';
const PRELOAD_API = 'https://reading.snssdk.com/novel/player/multi_video_model/preload/v1';
const MODEL_APIS = [
    'https://api5-normal-sinfonlinea.fqnovel.com/novel/player/video_model/v1/',
    'https://api5-normal-sinfonlinec.fqnovel.com/novel/player/video_model/v1/',
];
const SEARCH_API = 'https://api5-normal-sinfonlinea.fqnovel.com/reading/bookapi/search/tab/v';
const VIDEO_UA = 'com.phoenix.read/71332 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3; Cronet/TTNetVersion:04657795 2026-01-23 QuicVersion:c67e9834 2025-09-08)';
const SEARCH_UA = 'com.phoenix.read/72232 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3)';
const DEVICE = {
    ac: 'wifi', channel: 'update_64', aid: '8662', app_name: 'novelread',
    version_code: '71332', version_name: '7.1.3.32', device_platform: 'android', os: 'android',
    ssmix: 'a', device_type: '25053RT47C', device_brand: 'Redmi', language: 'zh', os_api: '36',
    os_version: '16', manifest_version_code: '71332', resolution: '1280*2772', dpi: '520',
    update_version_code: '71332', host_abi: 'arm64-v8a', dragon_device_type: 'phone', pv_player: '71332',
    compliance_status: '0', need_personal_recommend: '1', player_so_load: '1', is_android_pad_screen: '0',
};
const PLAYBACK_DEVICE = { ...DEVICE, version_code: '74332', version_name: '7.4.3.32',
    manifest_version_code: '74332', update_version_code: '74332', pv_player: '74332' };
const PLAYBACK_UA = VIDEO_UA.replace(DEVICE.version_code, PLAYBACK_DEVICE.version_code);

function beginPlaybackV8Probe() {
    if (Date.now() < playbackV8CooldownUntil) return { skip: true };
    if (playbackV8Probe) return { waiting: playbackV8Probe };
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    playbackV8Probe = promise;
    return {
        leader: true,
        settle(state) {
            if (playbackV8Probe === promise) playbackV8Probe = null;
            resolve(state);
        },
    };
}

function waitForPlaybackV8Probe(promise, signal) {
    if (!signal) return promise;
    throwIfAborted(signal);
    return new Promise((resolve, reject) => {
        const abort = () => {
            cleanup();
            reject(abortError(signal));
        };
        const cleanup = () => signal.removeEventListener('abort', abort);
        signal.addEventListener('abort', abort, { once: true });
        promise.then(value => { cleanup(); resolve(value); }, error => { cleanup(); reject(error); });
        if (signal.aborted) abort();
    });
}

function str(value, fallback = '') { return String(value == null ? fallback : value).trim(); }
function cleanUrl(value) { return str(value).replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/&amp;/g, '&'); }
function jsonBody(value) { try { return JSON.parse(value); } catch { return null; } }
// 签名对 query 字节级敏感：python urllib.parse.quote 的 ['!'*'()'] 兜底编码行为须保持一致
function pythonUrlEncode(values) {
    return Object.entries(values).map(([key, value]) => {
        const encode = (item) => encodeURIComponent(String(item == null ? '' : item))
            .replace(/[!'()]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
        return `${encode(key)}=${encode(value)}`;
    }).join('&');
}
function mergeObject(base, extra) {
    return { ...(base || {}), ...(extra || {}) };
}
function applyBodyOverrides(base, extra) {
    const result = JSON.parse(JSON.stringify(base || {}));
    for (const [path, value] of Object.entries(extra || {})) {
        const parts = path.split('.');
        let target = result;
        for (let i = 0; i < parts.length - 1; i += 1) {
            if (!target[parts[i]] || typeof target[parts[i]] !== 'object' || Array.isArray(target[parts[i]])) {
                target[parts[i]] = {};
            }
            target = target[parts[i]];
        }
        target[parts.at(-1)] = value;
    }
    return result;
}
function signedRoute(base, values, body, route = {}, { field21, method = 'POST' } = {}) {
    const profile = mergeObject(values, route.values);
    const headers = mergeObject({}, route.headers);
    if ((route.auth || 'v5') === 'player') {
        const requestTicket = Date.now(), khronos = Math.floor(requestTicket / 1000);
        const query = pythonUrlEncode({ ...profile, ts: String(khronos), _rticket: String(requestTicket) });
        const signature = signPlayer({ query, body, ts: khronos });
        return {
            url: `${route.url || base}?${query}`, body, method,
            headers: {
                'User-Agent': headers['user-agent'] || VIDEO_UA, Accept: headers.accept || 'application/json; charset=utf-8,application/x-protobuf',
                'x-ss-req-ticket': signature['x-ss-req-ticket'], 'sdk-version': '2', 'x-xs-from-web': '0',
                'passport-sdk-version': '5051452', 'x-ss-dp': String(profile.aid || '8662'),
                'x-khronos': signature['x-khronos'], 'x-ladon': signature['x-ladon'], 'x-argus': signature['x-argus'],
                'x-ss-stub': signature['x-ss-stub'], 'Content-Type': 'application/json; charset=UTF-8',
                ...(body ? { 'Content-Encoding': 'gzip' } : {}),
            },
        };
    }
    if (route.auth === 'none') {
        const requestTicket = Date.now(), khronos = Math.floor(requestTicket / 1000);
        const query = pythonUrlEncode({ ...profile, ts: String(khronos), _rticket: String(requestTicket) });
        return {
            url: `${route.url || base}${query ? `?${query}` : ''}`, body, method,
            headers: { 'User-Agent': headers['user-agent'] || VIDEO_UA, Accept: headers.accept || 'application/json',
                ...(body ? { 'Content-Type': 'application/json; charset=UTF-8', 'Content-Encoding': 'gzip' } : {}) },
        };
    }
    const signed = signPlaybackV5({
        base: route.url || base, values: profile, body, now: Date.now(),
        ...(field21 != null ? { field21 } : {}), ...(route.field21 != null ? { field21: route.field21 } : {}),
    });
    return {
        ...signed, body, method, headers: { ...signed.headers,
            'User-Agent': headers['user-agent'] || 'okhttp/4.12.0',
            Accept: headers.accept || 'application/json',
            ...(body ? { 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip' } : {}) },
    };
}
function md5(value) { return crypto.createHash('md5').update(value).digest('hex').toUpperCase(); }
function preserveLargeJsonIntegers(raw, fields) {
    const names = fields.map(field => String(field).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const pattern = new RegExp(`("(?:${names})"\\s*:\\s*)(-?\\d{16,})(?=\\s*[,}\\]])`, 'g');
    return raw.replace(pattern, '$1"$2"');
}

function u32(value) { return Number(value) >>> 0; }
function rol32(value, count) { const n = count & 31; const x = u32(value); return u32((x << n) | (x >>> (32 - n))); }
function ror32(value, count) { const n = count & 31; const x = u32(value); return u32((x >>> n) | (x << (32 - n))); }
function ror64(value, count) { const n = BigInt(count) & 63n; const x = BigInt.asUintN(64, BigInt(value)); return BigInt.asUintN(64, (x >> n) | (x << (64n - n))); }
function le32(value) { const b = HGBytes.alloc(4); b.writeUInt32LE(u32(value)); return b; }
function be32(value) { const b = HGBytes.alloc(4); b.writeUInt32BE(u32(value)); return b; }
function zigzag(value) { const n = BigInt(value); return n < 0n ? ((-n) * 2n - 1n) : n * 2n; }
function varint(value) { let n = BigInt(value); const out = []; while (n > 127n) { out.push(Number((n & 127n) | 128n)); n >>= 7n; } out.push(Number(n)); return HGBytes.from(out); }
function protoField(tag, value, type = 'string') {
    if (value === undefined || value === null || value === '') return HGBytes.alloc(0);
    if (type === 'bytes' || type === 'string' || type === 'message') {
        const body = type === 'bytes' ? HGBytes.from(value) : type === 'message' ? value : HGBytes.from(String(value));
        return HGBytes.concat([varint((BigInt(tag) << 3n) | 2n), varint(body.length), body]);
    }
    if (type === 'float') { const body = HGBytes.alloc(4); body.writeFloatLE(Number(value)); return HGBytes.concat([varint((BigInt(tag) << 3n) | 5n), body]); }
    return HGBytes.concat([varint(BigInt(tag) << 3n), varint(type === 'sint' ? zigzag(value) : value)]);
}
function proto(fields) { return HGBytes.concat(fields.map(([tag, value, type]) => protoField(tag, value, type))); }
function getIv(iv, data) { let value = u32(iv); for (let i = 0; i < data.length; i += 1) { if ((i & 1) === 0) value = u32((value >>> 4) ^ value ^ (value << 6) ^ data[i]); else value = u32(~((value >>> 7) ^ value ^ (data[i] | (value << 12)))); } return value; }
function sumMd5(data) { let check = 0x20220420; for (let i = 0; i < 12; i += 1) { const temp = (i & 1) === 0 ? (check >>> 3) ^ check : (check >>> 5) ^ check; check = (i & 1) === 0 ? data[i] ^ (check << 7) : data[i] | (check << 11); if ((i & 1) !== 0) check = ~check; check = u32(check ^ temp); } return u32((check | 4) ^ 0x1000000); }
const BRANCH2_SV = [0xa7aefe20,0x7149f1d6,0x47e4ca07,0xe9b58f67,0x93b924de,0xc614d0f5,0x38afe0ef,0xb2bbad73,0xe24444c3,0x9d3aec9b,0xdf7b37e4,0xd8b16d40,0xf8ac31b8,0x76b9a90b,0x31d833ee,0x953fce64,0x353595a4,0x4609c13b,0x36925008,0x8c6d0925,0x5df5c177,0x1cfbf52b,0x8a4fa7f0,0x114ca35e,0x8193f984,0x7a7a8733,0x316ab4d5,0x3c20cfc9,0xa6d84453,0x3a18500c,0x798ec47a,0x97a76b28,0x66c4ff96,0x51716443,0xdd2fc3b,0xb5696da7,0xbbeb3ac5,0x5c53d204,0xd32608ce,0x7279b9ec,0xf4188ecf,0xf7d793db,0x332cc491,0xab76ae15,0x9bebe727,0x18a01384,0x5be9f8a7,0x5f90a754,0x39b663c0,0x36673c83,0x7c92f514,0x9d7d94d7,0xe2e8d9aa,0x5f7e9ea9,0x7abd4551,0x569e05da,0x40a25632,0x3df5a9a5,0xbab37d80,0x454286dc,0x3f5d4e78,0x3d7b75d,0xb1fe4af7,0xa5ab26a3];
const BRANCH2_ORDERS = HGBytes.from('0f0704000908030a060b050d0e010c020f05080c0009020103070e060b0a0d04060500070c000a04080f010b0d09020e060b02050403080101070a000d0c090e0d070e0f0b0208030c0509010004060a0d0902060f0b0a040807000c0503010e0c090f07060f030e020d0405010b0a000c050a090e0802040407030f01060b000b0f0408020a0700090d06010e03050c0b060a0508020c03070f0e090d0001040906080f050800040a0b030d01020c0e090d0c0604070a03030f00080105020e01000d0f090a0b0e0402080703060c0501080a0c0f0905060b000304020e070d04080f000c0f0e0d0a01060207090503040205080d0b0a0606000e0f070c09030a08040f000b01060d0c0709030e05020a070b050f00020e0108030d0c0609040d070f08050f06040b0a0e0c090002030d0c020704010b0e0e08060f09050003','hex');
function md5V3Step(kind, a, b, c, d, m, shift, constant) { let f; if (kind === 0) f = (b & c) | ((~b) & d); else if (kind === 1) f = (b & d) | (c & (~d)); else if (kind === 2) f = b ^ c ^ d; else f = c ^ (b | (~d)); return u32(b + rol32(u32(a + f + m + constant), shift)); }
function md5SumV3(message, countV2, orders, countV1) {
    const sv = BRANCH2_SV.map((value) => ror32(value, countV1)); const start = [ror32(0x79e0f2fb, countV2), ror32(0xc8b52570, countV2), ror32(0xebc2f8cd, countV2), ror32(0x7c104d93, countV2)]; const endCount = (countV2 + 6) & 255; const end = [ror32(0x19be4866, endCount), ror32(0xe85986b4, endCount), ror32(0xe19b326e, endCount), ror32(0x71d1d7d4, endCount)]; const m = []; for (let i = 0; i < 16; i += 1) m.push(message.readUInt32LE(i * 4)); let [a,b,c,d] = start;
    const run = (kind, order, shifts, offset) => { for (let i = 0; i < 16; i += 1) { const phase = i & 3; const next = phase === 0 ? md5V3Step(kind,a,b,c,d,m[orders[offset + i]],shifts[i],sv[offset + i]) : phase === 1 ? md5V3Step(kind,d,a,b,c,m[orders[offset + i]],shifts[i],sv[offset + i]) : phase === 2 ? md5V3Step(kind,c,d,a,b,m[orders[offset + i]],shifts[i],sv[offset + i]) : md5V3Step(kind,b,c,d,a,m[orders[offset + i]],shifts[i],sv[offset + i]); if (phase === 0) a = next; else if (phase === 1) d = next; else if (phase === 2) c = next; else b = next; } };
    run(0, orders, [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22], 0);
    run(1, orders, [5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20], 16);
    run(2, orders, [4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23], 32);
    run(3, orders, [6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21], 48);
    const ret = HGBytes.alloc(16); ret.writeUInt32LE(u32((start[0] + a) ^ end[0]), 0); ret.writeUInt32LE(u32((start[1] + b) ^ end[1]), 4); ret.writeUInt32LE(u32((start[2] + c) ^ end[2]), 8); ret.writeUInt32LE(u32((start[3] + d) ^ end[3]), 12); return HGBytes.concat([ret, le32(sumMd5(ret))]);
}
function branch2F13(iv, querySm3, bodyMd5, tsBytes, khronos) { const v = (iv & 13) * 86; const ivV0 = ((v >>> 15) & 255) + ((v >>> 8) & 255); const n1 = [0x8980f29b,0xeb549c7f,0xb08726db,0xd40cb5e6,0xe8f559e4][ivV0]; const countV1 = (n1 + khronos + 1) & 255; const countV2 = u32(n1 + khronos); const shift = (countV2 + 5) & 7; const seed = [0x84,0x96,0x77,0x9d,0xd4,0x15,0x0b,0xf8]; const pad = HGBytes.from(seed.map((value) => ((value | (value << 8)) >> shift) & 255)); const input = HGBytes.concat([querySm3,bodyMd5,tsBytes,pad,HGBytes.from('a0010000','hex')]); return md5SumV3(input,countV2,BRANCH2_ORDERS.subarray(ivV0 << 6,(ivV0 + 1) << 6),countV1); }
function bxor(a, b) { const out = HGBytes.alloc(Math.min(a.length, b.length)); for (let i = 0; i < out.length; i += 1) out[i] = a[i] ^ b[i]; return out; }
function hashF13(querySm3, bodyMd5, tsBytes, khronos) {
    const iv = getIv(getIv(getIv(0x20230928, querySm3), bodyMd5), tsBytes); const low = iv & 15; const ivV0 = (low * 171) >> 9; const branch = low - ivV0 * 3;
    if (branch === 2) return branch2F13(iv, querySm3, bodyMd5, tsBytes, khronos);
    if (branch !== 0) return HGBytes.concat([querySm3.subarray(0, 16), bodyMd5, le32(sumMd5(HGBytes.concat([querySm3, bodyMd5]))) ]);
    const ivV1List = [0xc4a78580, 0xb3c0fd39, 0xc58c5686, 0xc9aa3ba7, 0xf5a7adf2, 0x963c2ed1]; const ivV1 = ivV1List[ivV0]; const countV1 = (ivV1 + khronos + 1) & 255; const countV2 = u32(ivV1 + khronos);
    const tt02 = [0xebb64faf,0x7aadcc2,0xcf3187bf,0xe01138ff,0x6d0bfcff,0x5a30a3be,0xb41ad638,0x34180eb8,0xf233eb6f,0xb1a584cc,0xccc30dc7,0x47d1db51,0xd55653de,0x70a84fa1,0x57473c12,0xf76f0288,0x2c077f0a,0xda0dcad0,0xfbb86f6c,0xfdc4cf00,0x688a020d,0xe676c6a6,0x8cd6338b,0x1a3c8d0e,0xcce8b06b,0x6ad0ed0b,0xa0522717,0xdc71ac83,0x2285db71,0xd5b4dda6,0x736f8650,0x6560306c,0x617ce2a6,0xe423417e,0xa40e143,0x544e4032,0x88dffb2a,0x716c1ae0,0x4c467a88,0x5b23bb3,0xe1d0b866,0xbaa3dcb8,0xae3374d3,0xc3381a50,0x1702f75b,0xfe6da368,0xf0b4cf48,0x4e0ffbb8,0x72aad10d,0x26c53a3d,0xf2bce0f6,0xb4557581,0x4a257fdd,0x8c3182a2,0xab0b3b86,0x3d5dfb14,0x4f103634,0xd37b52d7,0x444eff16,0xeb0a33d1,0x6ca86f6e,0x284ba7,0x8387cfa,0x5fb37586];
    const tt = tt02.map((value) => ror32(value, countV1)); const n0 = (countV2 + 2) & 7; const seed = [0xfa,0x45,0x61,0xd7]; const pad = HGBytes.from(seed.map((value) => ((value | (value << 8)) >> n0) & 255));
    const data = HGBytes.concat([querySm3, bodyMd5, tsBytes, pad, HGBytes.from('00000000000001a0','hex')]); const di = []; for (let i = 0; i < data.length; i += 4) di.push(data.readUInt32BE(i)); let di0 = di[0]; for (let i = 0; i < 112; i += 1) { const di1 = di[i + 1]; const di14 = di[i + 14]; const r1 = rol32(di1, 14) ^ rol32(di1, 25) ^ (di1 >>> 3); const r2 = rol32(di14, 13) ^ rol32(di14, 15) ^ (di14 >>> 10); di.push(u32(di0 + di[i + 9] + r1 + r2)); di0 = di1; }
    const init = [0x7aba4fc8,0x67166507,0x6403fa00,0x340f512f,984304912,3005047866,2874125293,2152413264].map((v) => ror32(v, countV2 & 31)); const chosen = [[101,5,7,6,3,2,1,0,5,4,3],[96,0,6,7,5,3,2,1,5,4,4],[96,7,6,2,1,4,0,5,4,3,5],[99,3,6,2,4,5,1,0,0,7,6],[96,0,5,6,7,3,1,2,5,4,4],[100,2,0,3,5,4,6,7,2,1,5]][ivV0]; let d = init.slice(); for (let i = 0; i < chosen[0]; i += 1) { const base = ivV1 + i; const n0v = di[base & 127]; const n1 = ((d[chosen[3]] ^ d[chosen[4]]) & d[chosen[1]]) ^ d[chosen[3]]; const n2 = rol32(d[chosen[1]],26)^rol32(d[chosen[1]],21)^rol32(d[chosen[1]],7); const n4 = u32(n0v+n1+n2+tt[base&63]+d[chosen[5]]); const n5=rol32(d[chosen[2]],30)^rol32(d[chosen[2]],19)^rol32(d[chosen[2]],10); const n6=(d[chosen[2]]&d[chosen[6]])|((d[chosen[2]]|d[chosen[6]])&d[chosen[7]]); const n7=u32(n5+n6); const old=d[chosen[9]]; d.unshift(d.pop()); d[chosen[10]]=u32(n7+n4); d[chosen[8]]=u32(old+n4); }
    const ret = HGBytes.alloc(32); for (let i = 0; i < 8; i += 1) ret.writeUInt32BE(u32(d[i]+init[i]), i*4); const folded = bxor(ret.subarray(0,16), ret.subarray(16)); folded.copy(ret,0); return HGBytes.concat([ret.subarray(0,16), le32(sumMd5(ret.subarray(0,16)))]);
}
function reverseBits(value) { let result = 0; for (let i = 0; i < 8; i += 1) result = (result << 1) | ((value >> i) & 1); return result; }
function rc4Gorgon(data, key) {
    const s = Array.from({ length: 256 }, (_v, i) => i); let j = 0;
    for (let i = 0; i < 256; i += 1) { j = (j + s[i] + key[i % key.length]) & 255; s[i] = s[j]; }
    let i = 0; j = 0;
    return HGBytes.from(data.map((value) => { i += 1; const x = s[i]; j += x; const y = s[j & 255]; s[i] = y; return value ^ s[(y + y) & 255]; }));
}
function gorgonInput(query, body, timestamp) {
    const sdk = HGBytes.alloc(4); sdk.writeUInt32LE(67503104);
    return HGBytes.concat([crypto.createHash('md5').update(query).digest().subarray(0, 4),
      body ? crypto.createHash('md5').update(body).digest().subarray(0, 4) : HGBytes.alloc(4),
      HGBytes.alloc(4), sdk, be32(timestamp)]);
}
function xGorgon(query, body, timestamp, random) {
    const input = gorgonInput(query, body, timestamp);
    const key = [0x4a, 0x40, 0x16, (random >> 8) & 255, 0x47, 0x6c, 0x01, random & 255]; const out = rc4Gorgon([...input], key);
    for (let i = 0; i < out.length; i += 1) { let value = out[i]; value = ((value >> 4) | (value << 4)) & 255; const next = i + 1 < out.length ? out[i + 1] : out[0]; out[i] = (~(reverseBits((next ^ value) & 255) ^ 20)) & 255; }
    return HGBytes.concat([HGBytes.from('8404', 'hex'), HGBytes.from([random & 255, (random >> 8) & 255, 0x40, 0x01]), out]).toString('hex');
}
function deviceProto(deviceId) { return proto([[1,1,'sint'],[2,2,'sint'],[3,'8662'],[4,deviceId],[5,PROCESS_NONCE],[6,'!noperm!'],[7,-888888,'sint'],[8,-888888,'sint'],[9,3,'sint'],[10,-888888,'sint'],[11,'!notset!'],[12,'Asia/Shanghai,8'],[13,'zh_CN'],[14,4,'sint'],[16,0,'float'],[17,0,'float'],[18,0,'float'],[19,0,'float'],[20,0,'float'],[21,0,'float'],[22,'16'],[23,41,'sint'],[24,36,'sint'],[25,PROCESS_STARTED,'sint'],[26,PROCESS_STARTED,'sint'],[27,PROCESS_STARTED,'sint'],[28,PROCESS_STARTED,'sint'],[29,-1,'sint'],[30,'25053RT47C'],[31,'Redmi'],[32,'25053RT47C'],[33,'25053RT47C'],[34,'Xiaomi'],[35,'Redmi'],[36,'Redmi'],[38,31,'sint']]); }
const SBOX = HGBytes.from('+n0Ia5xZs0sEXznQOEqRmQBnpiCf9U2Ccybu3xhmgzOAAxn72f6uqqmwUsYL83klTni0NqxdGieeiNu9PGPsSRXBMB/cuFbUbM3KCUPINaPvHvSW0vwOcnuUhNHqRVpiAj/TEoE0K91+5ijypUYTATsh9mE3KSoN7Yyvv51cuyR2D3XkU4nhmI2xmmVwT1RMWKtub4sjxAcRDLrPoKSO2AU9FLLadMPX577Wf95IFj6FkKFVt3dCIsmGUC4X+WQxLJvxbRxEaOPpqJOXyzJX6+Vxaq3AzMfF/WAdoi1Hp+JRaV56zgpBtpWP97mH4DoGEIq1+FvV8LyS/3wvwugbQOwb2r26mJEMsiuDQTRn+wrYdrVGBVlhI3WQhyrjUBVMrLF5667llUcEaPCGPVGLD8qO5LlO8hKCvA7V9+8oJc9bXelqVQLhM76T5/WtnT45JKji+hdX0HoNCDDWuKON/QeaxB5uImSX0h2wv0VmP2zd2yeApxHcpsVS+MC2yFwAc2B7oBkTqsk1SEvTpM2fmfMQREBUfin0Bh+iq6EvPPavhWI2IX9e3yAas7Tm/3KEj2UmlFp36kN4x0rMLBRrxuh0U/zUHM4xcAMYjJY4MonxOl/X+alpt2M3WMI7w3HLnpIBigtNiJu7T21v4P6lSd5WFgntnMEt7oF92XzRLkJbTcGmXepE/UVOG6E/0YnhfS+q26utWcuxzpooyeD2cDlK1/8w9d28VzsRjbLuALbmGlp8+d7EzS6Au7lMpZ+ECMZvQmzwJ+eLOpxR+2chdUExp8ogQyq3v9l68rX4jCwjg0+PYKAEEzcU4wHFY2ZcdIHfWL1okD3SszT0GZMyKdZJrg1L2AeerB4tC0C4crp2EHGo5FYdSP7lwkeR2ocmnR+Ia8CYviUJlzOjhRZef9xuVOn3qcjow3fQgivsAmKKkg4+sA8F8/GWeDiGNhg8JM8KtFPMYWWkx5TVFX5t73kiNRJqjlIGVXtGZFCV4gzt0xcDopuZ6xz8r9Rzafpf9ywev8jh8592gHFIqpStZPuJxmDDMrNN0uBE3V+oscdoIzTJbRJ/t+sVvqnReJOgDJKk10fjisJwqyZBmnmn2BSFj8BvVtCMEbkuPOKdzw7eA11GPs04Qw8zWtkaZWwiO/wwpojqN6K0jY5RnNZA7vn4hPSul+nKCkVnVwQvg1zVxcSCtqORmB9KrJaBbssbCQivGJVJfVTt+hYxOtq4ZvWl8f4QAQZ0zGPffCgl9s6yT4vlvIdpu4YhBwA25wtQWZsc6GJYGWHyvSdeuh3mmUI9DSq13Fsp8C1MU3tqc04/df9LoTUXVXI5INOw/e8C7Hd+5CvbkMEFnnrUUmskEw==','base64');
function xorBytes(a, b) { const out = HGBytes.from(a); for (let i = 0; i < out.length; i += 1) out[i] ^= b[i % b.length]; return out; }
function matrix(bytes) { return Array.from({ length: 4 }, (_v, i) => Array.from(bytes.subarray(i * 4, i * 4 + 4))); }
function flat(rows) { return HGBytes.from(rows.flat()); }
function aesMix(rows) { for (let i = 0; i < 4; i += 1) { const t=rows[0][i]^rows[1][i]^rows[2][i]^rows[3][i]; const u=rows[0][i]; const xt=(x)=>((x<<1)^((x&128)?0x1b:0))&255; rows[0][i]^=t^xt(rows[0][i]^rows[1][i]); rows[1][i]^=t^xt(rows[1][i]^rows[2][i]); rows[2][i]^=t^xt(rows[2][i]^rows[3][i]); rows[3][i]^=t^xt(rows[3][i]^u); } }
class AesV3 {
    constructor(key, khronos) { this.wordSize=khronos&3; this.box=SBOX.subarray(this.wordSize*256,(this.wordSize+1)*256); this.con=[[1,0,2,3],[1,3,0,2],[0,1,3,2],[1,0,2,3]][this.wordSize]; this.con2=[[1,0,2,3],[2,0,3,1],[0,1,3,2],[1,0,2,3]][this.wordSize]; this.order=[[0,9,14,11,4,13,2,7,8,1,6,15,12,5,10,3],[0,9,14,15,4,13,2,7,8,1,6,3,12,5,10,11],[0,9,14,7,4,13,2,11,8,1,6,3,12,5,10,15],[0,9,14,11,4,13,2,7,8,1,6,15,12,5,10,3]][this.wordSize]; const init=[0xca025ddc,0x823dc546,0xc9420583,0xc298225f][this.wordSize]; const initial=HGBytes.alloc(16); for(let i=0;i<4;i+=1)initial.writeUInt32LE(init,i*4); const mk=xorBytes(initial,key); const expanded=HGBytes.concat([mk,HGBytes.alloc(32)]); let rounds=8; for(let i=4;i<12;i+=1){let at=4*(i-1);let a=expanded[at],b=expanded[at+1],c=expanded[at+2],d=expanded[at+3];if((i&3)===0){const t=(u32(init>>((rounds&24)))^this.box[b])&255;b=this.box[c];c=this.box[d];d=this.box[a];a=t;}rounds+=2;expanded[at+4]=a^expanded[at-12];expanded[at+5]=b^expanded[at-11];expanded[at+6]=c^expanded[at-10];expanded[at+7]=d^expanded[at-9];} this.keys=Array.from({length:12},(_v,i)=>Array.from(expanded.subarray(i*4,i*4+4))); }
    add(rows,key) { for(let i=0;i<4;i+=1) for(let j=0;j<4;j+=1) rows[i][j]^=key[i][j]; }
    addCon(rows, keys) { for(let i=0;i<4;i+=1) for(let j=0;j<4;j+=1) rows[i][j]^=keys[i][this.con2[j]]; }
    sub(rows) { for(let i=0;i<4;i+=1) for(let j=0;j<4;j+=1) rows[i][j]=this.box[rows[i][j]]; const old=rows.map((x)=>x.slice()); for(let i=0;i<4;i+=1) rows[i]=old[this.con2[i]]; }
    shift(rows) { const b=flat(rows); for(let i=0;i<16;i+=1) rows[Math.floor(i/4)][i%4]=b[this.order[i]]; }
    shiftCon(rows) { const old=rows.map((x)=>x.slice()); for(let i=0;i<4;i+=1) rows[i]=this.con2.map((x)=>old[i][x]); }
    block(value) { const rows=matrix(value); this.addCon(rows,this.keys.slice(0,4)); for(let i=1;i<3;i+=1){this.sub(rows);this.shift(rows);if(i===1){this.shiftCon(rows);aesMix(rows);}this.addCon(rows,this.keys.slice(i*4));}this.add(rows,this.keys.slice(4));return flat(rows); }
    encrypt(data, iv) { const source=HGBytes.from(data); const plaintext=HGBytes.alloc(32); for(let i=0;i<31;i+=1){const at=i*8;const n0=(source[at]>>4)&2;const n1=n0|(source[at+1]&64);const n2=n1|((source[at+2]>>2)&1);const n3=n2|((source[at+3]<<3)&128);const n4=n3|((source[at+4]>>1)&4);const n5=n4|((source[at+5]<<3)&16);const n6=n5|((source[at+6]<<5)&32);plaintext[i]=n6|((source[at+7]>>4)&8);} plaintext[31]=1; const blocks=[]; let previous=HGBytes.from(iv); for(let i=0;i<plaintext.length;i+=16){const value=this.block(xorBytes(plaintext.subarray(i,i+16),previous));blocks.push(value);previous=value;} const key=HGBytes.concat(blocks); const out=HGBytes.from(source); for(let i=0;i<31;i+=1){const at=i*8; const k=key[i]; out[at]&=0xdf;out[at]|=(k<<4)&32;out[at+1]&=0xbf;out[at+1]|=k&64;out[at+2]&=0xfb;out[at+2]|=(k<<2)&4;out[at+3]&=0xef;out[at+3]|=(k>>3)&16;out[at+4]&=0xf7;out[at+4]|=(k+k)&8;out[at+5]&=0xfd;out[at+5]|=(k>>3)&2;out[at+6]&=0xfe;out[at+6]|=(k>>5)&1;out[at+7]&=0x7f;out[at+7]|=(k<<4)&128;} return HGBytes.concat([key.subarray(-1),out]); }
}
function xmxor(data, key) { const encoded=HGBytes.alloc(data.length); for(let i=0;i<data.length;i+=1){const at=(i*4)&28;const d0=key[at],d1=key[at+1];let d2=((((data[i]<<4)|(data[i]>>>4))&255)+d0);d2=(~d2)^d1;d2=((((d2&255)<<3)|((d2&255)>>>5))&255);d2=(d2+d1)&255;d2=(d2^d0)&255;encoded[data.length-i-1]=(~d2)&255;} let last=encoded[encoded.length-1]^encoded[encoded.length-2];const first=encoded[0];encoded[0]=(~last+first)&255;encoded[1]=((encoded[0]^encoded[encoded.length-1]^254)+encoded[1])&255;encoded[2]=(encoded[2]+((last-first)^(((encoded[1]<<3)|(encoded[1]>>>5))&255)^2))&255;for(let i=0;i<encoded.length-4;i+=1){const temp=(((encoded[i+2]<<3)|(encoded[i+2]>>>5))&255)^encoded[i+1]^(i+3);encoded[i+3]=(~temp+encoded[i+3])&255;}encoded[encoded.length-1]^=encoded[encoded.length-2];let sum=0;for(let i=0;i<encoded.length-1;i+=1)sum+=encoded[i+1];encoded[0]=((encoded[0]^encoded[1])+sum)&255;return encoded; }
function keyHash(signKey, random) { const input=HGBytes.concat([signKey,le32(random),signKey]); const hash=sm3(input); const d1=(random>>16)&255; let d2=((d1<<11)|(random>>>24))^(d1>>5)^d1; d2=(~d2)>>>0; return [hash,le32(d2)]; }
function buildMedusa(url, body, khronos, device) {
    const bodyMd5=body?crypto.createHash('md5').update(body).digest():HGBytes.alloc(16); const querySm3=sm3(url.split('?')[1]); const ts=le32(khronos); const queryBodyTs=hashF13(querySm3,bodyMd5,ts,khronos); const nested=proto([[1,111,'sint'],[2,10,'sint'],[3,694367,'sint'],[5,586952199,'sint']]); const messageRand=Math.floor(Math.random()*0x100000000); const envLaunch=Math.floor(Math.random()*21)+100; const envPid=Math.floor(Math.random()*2000)+10001; const env=proto([[1,envLaunch,'sint'],[2,146331399,'sint'],[3,146331396,'sint'],[5,7,'sint'],[6,'v04.06.04.03-bugfix'],[7,envPid,'sint'],[12,deviceProto(device.device_id),'message'],[13,proto([[1,Math.floor(Date.now()/1000),'sint'],[2,-2,'sint'],[4,200,'sint']]),'message'],[14,device.version_name]]); const queryHash=sm3(HGBytes.concat([HGBytes.from(url.split('?')[1]),bodyMd5,HGBytes.from('none')])); const message=proto([[1,HGBytes.from('f7e85ffad7d7dc3bd62ac87057cf6118','hex'),'bytes'],[2,3,'sint'],[3,messageRand,'sint'],[4,'8662'],[5,device.device_id],[6,'1588093228'],[7,device.version_name],[8,'v04.06.04-ml-android'],[9,67503104,'sint'],[10,HGBytes.from('4001000000000000','hex'),'bytes'],[12,khronos,'sint'],[13,queryBodyTs,'bytes'],[14,querySm3.subarray(0,6),'bytes'],[15,nested,'message'],[16,PROCESS_NONCE],[17,khronos,'sint'],[19,queryHash,'bytes'],[20,'none'],[21,312,'sint'],[23,env,'message'],[24,'{\"cmr\":16777216,\"cmr2\":16777216,\"un_h\":1879194040,\"vpn\":0,\"kd\":0,\"fkd\":3672518972,\"pd\":-1872573247,\"dyn\":\"\",\"do\":0,\"tk\":true}']]); const random=Math.floor(Math.random()*0x100000000); const [hash,seed]=keyHash(HGBytes.from('8ebdfa3806ecc5cee79423e6029ed82540bc2218bb7eae f71cb691f7aa8aa2f5'.replace(/ /g,''),'hex'),random); let transformed=xmxor(message,hash); transformed=HGBytes.concat([HGBytes.from('4001000000000000','hex'),transformed]).reverse(); for(let i=0;i<transformed.length;i+=1)transformed[i]^=seed[(~i)&3]; const check=((querySm3[0]&63)<<14)|0x18000001|((queryBodyTs[0]&63)<<8); const xmRand=Math.floor(Math.random()*0x100000000); const packed=HGBytes.concat([HGBytes.from([0x35]),le32(xmRand),le32(check),transformed,HGBytes.from([random>>16,random>>24])]); const encrypted=new AesV3(HGBytes.from('f1593376766ea98d34f31b057a9d5be4','hex'),khronos).encrypt(packed,HGBytes.from('1fe109a4125283f418de9e051a969e12','hex')); const version=HGBytes.from('03000000f7e85ffad7d7dc3bd62ac87057cf6118','hex'); const prefix=HGBytes.alloc(20); for(let i=0;i<20;i+=4) prefix.writeUInt32LE(u32(version.readUInt32LE(i)^khronos),i); return HGBytes.concat([prefix,HGBytes.from([random&255,(random>>8)&255,0,1]),encrypted]).toString('base64');
}
function helios(khronos) {
    const random = Math.floor(Math.random() * 0x100000000); const data = HGBytes.concat([le32(random), HGBytes.from('8662')]); const digest = crypto.createHash('md5').update(data).digest(); const ascii = HGBytes.from(digest.toString('hex'), 'ascii'); const words = [];
    for (let i = 0; i < 4; i += 1) words.push(ascii.readBigUInt64LE(i * 8)); const table = [words[0]]; let b0 = words[0]; let b8 = words[1]; words.splice(0, 2);
    for (let i = 0; i < 34; i += 1) { let x8 = BigInt.asUintN(64, ror64(b8, 8) + b0); x8 = BigInt.asUintN(64, x8 ^ BigInt(i)); words.push(x8); x8 = BigInt.asUintN(64, x8 ^ ror64(b0, 61)); table.push(x8); b0 = x8; b8 = words.shift(); }
    const text = HGBytes.from(`${khronos}-1588093228-8662`); const pad = HGBytes.alloc(Math.ceil((text.length + 1) / 16) * 16, 16 - (text.length % 16)); text.copy(pad); const output = [];
    for (let at = 0; at < pad.length; at += 16) { let a = pad.readBigUInt64LE(at); let b = pad.readBigUInt64LE(at + 8); for (let i = 0; i < 34; i += 1) { b = BigInt.asUintN(64, table[i] ^ (a + ror64(b, 8))); a = BigInt.asUintN(64, b ^ ror64(a, 61)); } const block = HGBytes.alloc(16); block.writeBigUInt64LE(a); block.writeBigUInt64LE(b, 8); output.push(block); }
    return HGBytes.concat([le32(random), ...output]).toString('base64');
}

function branchOf(url, body, khronos) { const bodyMd5 = body ? crypto.createHash('md5').update(body).digest() : HGBytes.alloc(16); const q = sm3(url.split('?')[1]); const iv = getIv(getIv(getIv(0x20230928, q), bodyMd5), le32(khronos)); const low = iv & 15; return low - (((low * 171) >> 9) * 3); }
function playbackRequest(payload, identity, videoId = '', routeId = 'legacy') {
    const route = { ...(routeId === 'legacy' ? { auth: 'player' } : {}), ...(sourcePolicy.route(routeId) || {}) };
    const body = gzipSync(HGBytes.from(payload));
    const values = videoId
        ? { aid: '8662', app_name: 'novelread', version_code: '74332', version_name: '7.4.3.32',
            channel: 'vivo_8662_64', device_platform: 'android', device_type: 'PGT-AN10', os_version: '12',
            update_version_code: '74332', iid: identity.iid, cdid: identity.cdid, device_id: identity.device_id }
        : { ...PLAYBACK_DEVICE, ...identity };
    const base = videoId
        ? (routeId === 'player_a' ? PLAYER_API.replace('sinfonlineb.', 'sinfonlinea.') : PLAYER_API)
        : VIDEO_API;
    return signedRoute(base, values, body, route);
}

function playbackModelRequest(identity, videoId, base, contentType = '1004', routeId = 'model_0') {
    const route = sourcePolicy.route(routeId) || {};
    const payload = JSON.stringify(applyBodyOverrides({
        biz_param: { detail_page_version: 0, device_level: 3, disable_digg_stat: false, from_video_id: '',
            need_all_video_definition: true, need_mp4_align: false, source: 9, use_os_player: false,
            use_server_dns: false, video_platform: 3 },
        content_type: Number(contentType),
        video_id: String(videoId),
    }, route.body));
    const body = gzipSync(HGBytes.from(payload));
    return signedRoute(base, { aid: '8662', app_name: 'novelread', version_code: '74332', version_name: '7.4.3.32',
        channel: 'vivo_8662_64', device_platform: 'android', device_type: 'PGT-AN10', os_version: '12',
        update_version_code: '74332', iid: identity.iid, cdid: identity.cdid, device_id: identity.device_id }, body, route);
}

function preloadRequest(identity, videoId, contentType = '1004', routeId = 'preload_current') {
    // Current-app profile from N3urda/hongguoTV ef328f3a: V5 preload + device_level=2.
    const route = sourcePolicy.route(routeId) || {};
    const payload = JSON.stringify(applyBodyOverrides({
        biz_param: { detail_page_version: 0, device_level: 2, disable_digg_stat: false,
            disable_video_relate_book: false, need_all_video_definition: true, need_mp4_align: false,
            use_os_player: false, use_server_dns: false, video_platform: 1024 },
        mixed_video_id_map: { [contentType]: [String(videoId)] },
        dr_scene: 'preload',
    }, route.body));
    const body = gzipSync(HGBytes.from(payload));
    return signedRoute(PRELOAD_API, {
            aid: '8662', app_name: 'novelread', version_code: '74532', version_name: '7.4.5.32',
            update_version_code: '74532', manifest_version_code: '74532', os: 'android', ssmix: 'a',
            channel: 'update_64', device_platform: 'android', device_type: '25053RT47C',
            device_brand: 'Redmi', os_version: '16', os_api: '36', ac: 'wifi', language: 'zh',
            host_abi: 'arm64-v8a', iid: identity.iid, cdid: identity.cdid, device_id: identity.device_id,
        }, body, route, { field21: 312 });
}

function videoTabRequest(identity, videoId, routeId = 'video_tab') {
    // video_tab belongs to the player family; generic Argus/Ladon signing is rejected with an empty body.
    const route = sourcePolicy.route(routeId) || {};
    const signed = signedRoute(VIDEO_TAB_API, {
            aid: '8662', app_name: 'novelread', version_code: '74332', version_name: '7.4.3.32',
            channel: 'vivo_8662_64', device_platform: 'android', device_type: 'PGT-AN10',
            os_version: '12', update_version_code: '74332',
            iid: identity.iid, cdid: identity.cdid, device_id: identity.device_id,
            video_id: String(videoId), video_id_type: '0', device_level: '1',
            need_all_video_definition: '1', need_mp4_align: '0', use_os_player: '0',
            video_platform: '1024', source: '0', from_video_id: '',
        }, null, route, { method: 'GET' });
    return { ...signed, body: null, method: 'GET' };
}



function parseSearchInteger(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value.trim()))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function signedSearchRequest({ keyword, page = 1, cursor = null, identity } = {}) {
    const pg = parseSearchInteger(page);
    if (pg === null || pg < 1 || pg > 50) throw Object.assign(new Error('App 搜索页码需为 1 至 50 的整数'), { code: 'APP_INPUT' });
    if (![identity?.device_id, identity?.iid].every(value => typeof value === 'string' && /^\d{1,30}$/.test(value) && /[1-9]/.test(value))
        || typeof identity?.cdid !== 'string' || !/^[a-f0-9-]{36}$/i.test(identity.cdid)) {
        throw Object.assign(new Error('App 搜索设备身份无效'), { code: 'APP_INPUT' });
    }
    // Search uses the hongguoTV 7.2.2.32 profile and only hash branch 0.
    const device = { ...DEVICE, version_code: '72232', version_name: '7.2.2.32', manifest_version_code: '72232',
        update_version_code: '72232', pv_player: '72232', iid: identity.iid, device_id: identity.device_id, cdid: identity.cdid };
    const khronos = Math.floor(Date.now() / 1000), ticketBase = Date.now();
    const base = { ...device, query: String(keyword || '').slice(0, 80), count: '20', tab_type: '11',
        bookshelf_search_plan: '4', use_correct: 'true', user_is_login: '0' };
    if (cursor?.search_id) base.search_id = cursor.search_id;
    if (cursor?.passback) base.passback = cursor.passback;
    const offset = parseSearchInteger(cursor?.next_offset) ?? (pg - 1) * 20;
    base.offset = String(offset);
    let requestTicket = ticketBase, query = '', url = '';
    for (let n = 0; n < 128; n += 1) {
        requestTicket = ticketBase + n;
        query = pythonUrlEncode({ ...base, ts: String(khronos), _rticket: String(requestTicket) });
        url = `${SEARCH_API}?${query}`;
        if (branchOf(url, null, khronos) === 0) break;
        if (n === 127) throw new Error('无法生成搜索请求签名');
    }
    const random = Math.floor(Math.random() * 65536);
    const headers = {
        'User-Agent': SEARCH_UA, Accept: 'application/json; charset=utf-8,application/x-protobuf',
        'x-ss-req-ticket': String(requestTicket), 'x-tt-request-tag': 't=0;n=0', 'sdk-version': '2',
        'passport-sdk-version': '50561', 'x-xs-from-web': '0', 'x-khronos': String(khronos),
        'x-ladon': be32(khronos).toString('base64'), 'x-argus': le32(khronos).toString('base64'),
        'x-gorgon': xGorgon(query, null, khronos, random), 'x-helios': helios(khronos),
        'x-medusa': buildMedusa(url, null, khronos, device), 'x-tt-dt': '',
    };
    return { url, headers };
}



const metadataDevice = { ...DEVICE, version_code: '73532', version_name: '7.3.5.32', manifest_version_code: '73532',
    update_version_code: '73532', pv_player: '73532', iid: localId(), device_id: localId() };
function signedMetadataRequest(apiPath, values = {}, payload = null) {
    if (!['/reading/distribution/category/landpage/v/', '/reading/bookapi/bookmall/cell/change/v',
        '/novel/player/album_detail/v1/'].includes(apiPath)) {
        throw new Error('不支持的 App 目录接口');
    }
    const device = apiPath === '/novel/player/album_detail/v1/'
        ? { ...metadataDevice, iid: localId(), device_id: localId() } : metadataDevice;
    const body = payload === null ? null : HGBytes.from(JSON.stringify(payload));
    const khronos = Math.floor(Date.now() / 1000), ticketBase = Date.now();
    let query, url, requestTicket;
    for (let n = 0; n < 128; n += 1) {
        requestTicket = ticketBase + n;
        query = pythonUrlEncode({ ...values, ...device, ts: String(khronos), _rticket: String(requestTicket) });
        url = `https://api5-normal-sinfonlineb.fqnovel.com${apiPath}?${query}`;
        if (branchOf(url, body, khronos) === 0) break;
        if (n === 127) throw new Error('无法生成 App 目录请求签名');
    }
    const headers = {
        'User-Agent': VIDEO_UA.replace('71332', '73532'), Accept: 'application/json', 'Accept-Encoding': 'identity',
        'x-xs-from-web': '0', 'sdk-version': '2', 'x-ss-dp': '8662', 'x-tt-store-region': 'cn', 'x-tt-store-region-src': 'did',
        'x-ss-req-ticket': String(requestTicket), 'x-khronos': String(khronos),
        'x-gorgon': xGorgon(query, body, khronos, Math.floor(Math.random() * 65536)),
        'x-ladon': be32(khronos).toString('base64'), 'x-argus': le32(khronos).toString('base64'),
        'x-helios': helios(khronos), 'x-medusa': buildMedusa(url, body, khronos, device), 'x-tt-dt': '',
    };
    if (body) { headers['Content-Type'] = 'application/json; charset=utf-8'; headers['x-ss-stub'] = md5(body); }
    return { url, headers, body };
}

// Account reads use the registered device identity plus the website login cookie.

function md5Hex(value) { return crypto.createHash("md5").update(value).digest("hex"); }
module.exports = { signedSearchRequest, signedMetadataRequest, parseSearchInteger, pythonUrlEncode, branchOf, sm3, xGorgon, helios, rc4Gorgon, gorgonInput, reverseBits, md5Hex, HGBytes, hostCrypto: crypto };


};
__factories["search"]=function(module,exports,host,moduleLoad){
// SPDX-License-Identifier: GPL-3.0-only
// App search response parser adapted from upstream hongguo-app-search.js.
// It is deliberately independent from signing/transport until their Goja port is verified.
function appError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}
function parseSearchInteger(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value.trim()))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}
function cleanTitle(value) {
  return String(value || "").replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ").trim();
}
function appCover(value) {
  const url = String(value || "").trim();
  if (!/^https?:\/\//i.test(url)) return "";
  return /\.heic(?:\?|$)/i.test(url) ? "" : url;
}
function parseAppSearchPayload(payload, options) {
  const page = parseSearchInteger(options && options.page != null ? options.page : 1);
  if (page === null || page < 1 || page > 50) throw appError("App 搜尋頁碼需為 1 至 50 的整數", "APP_INPUT");
  if (!payload || typeof payload !== "object") throw appError("App 搜尋返回空回應", "APP_EMPTY");
  if (Number(payload.code == null ? 0 : payload.code) !== 0) throw appError("App 搜尋返回業務錯誤", "APP_BUSINESS");
  const data = payload.data && typeof payload.data === "object" ? payload.data : {};
  const tabs = Array.isArray(payload.search_tabs) ? payload.search_tabs : data.search_tabs;
  if (!Array.isArray(tabs)) throw appError("App 搜尋資料結構異常", "APP_SCHEMA");
  const tab = tabs.find(item => Number(item && item.tab_type) === 11);
  if (!tab) throw appError("App 搜尋暫未返回短劇結果", "APP_TAB_MISSING");
  const seen = new Set(), items = [];
  const playableSeries = item => {
    const contentType = item && item.content_type == null ? 1004 : Number(item && item.content_type);
    if (contentType !== 1003 && contentType !== 1004) return false;
    if (contentType === 1003) {
      const info = item.album_info || {};
      const albumId = String(info.album_id_str || info.album_id || "");
      return /^\d{1,30}$/.test(albumId) && albumId === String(item.series_id || "") &&
        Number(info.episode_cnt) > 0;
    }
    return /^\d{1,30}$/.test(String(item.series_id || ""));
  };
  for (const cell of Array.isArray(tab.data) ? tab.data : []) {
    const videos = Array.isArray(cell && cell.video_data) ? cell.video_data : [];
    const video = videos.find(playableSeries);
    if (!video) continue;
    const contentType = String(video.content_type == null ? 1004 : video.content_type);
    const album = contentType === "1003" ? video.album_info || {} : {};
    const seriesId = String(contentType === "1003" ? album.album_id_str || album.album_id : video.series_id);
    const title = cleanTitle((cell && cell.search_high_light && cell.search_high_light.title &&
      cell.search_high_light.title.text) || album.title || video.title || (cell && cell.cell_name) || "");
    if (!title || seen.has(seriesId)) continue;
    seen.add(seriesId);
    const cover = appCover(album.cover || video.cover);
    items.push({
      id: host.dramaId(seriesId), source: host.source, sourceId: seriesId,
      title, name: title, cover, desc: cleanTitle(album.intro || video.series_intro || video.video_desc || (cell && cell.series_intro) || ""),
      totalEpisode: Number(album.episode_cnt == null ? (video.episode_cnt == null ? (video.episode_count || 0) : video.episode_cnt) : album.episode_cnt) || 0,
      episodeCount: Number(album.episode_cnt == null ? (video.episode_cnt == null ? (video.episode_count || 0) : video.episode_cnt) : album.episode_cnt) || 0,
      contentType, url: "https://hongguoduanju.com/detail?series_id=" + seriesId
    });
  }
  const hasMore = tab.has_more === true && page < 50;
  return {
    items, page, hasMore,
    nextPage: hasMore ? page + 1 : null,
    cursor: {
      search_id: String(tab.search_id || ""),
      passback: String(tab.passback || ""),
      next_offset: parseSearchInteger(tab.next_offset)
    }
  };
}
module.exports = { parseAppSearchPayload, parseSearchInteger, cleanTitle, appCover };


};
__factories["source-pack"]=function(module,exports,host,moduleLoad){
// SPDX-License-Identifier: GPL-3.0-only
// Goja-compatible port of the signed Hongguo playback policy-pack client.
// Derived from jackotom/hongguo-drama src/native/source-pack.js and source-policy.js.
// This handles signed JSON configuration only; it never downloads or executes remote code.
"use strict";

const DEFAULT_URL = "https://raw.githubusercontent.com/jackotom/hongguo-drama/main/source-packs/hongguo-playback.pack.json";
const MIRRORS = Object.freeze([
  DEFAULT_URL,
  "https://cdn.jsdelivr.net/gh/jackotom/hongguo-drama@main/source-packs/hongguo-playback.pack.json",
  "https://fastly.jsdelivr.net/gh/jackotom/hongguo-drama@main/source-packs/hongguo-playback.pack.json"
]);
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const MAX_PACK_BYTES = 256 * 1024;
const PACK_FORMAT = 2;
const ACTIVE_KEY_ID = "primary-2026-11";
const STANDBY_KEY_ID = "standby-2026-11";
const SOURCE_PACK_KEYS = Object.freeze({
  [ACTIVE_KEY_ID]: "MCowBQYDK2VwAyEAjuRI96E/T54X9FP806UEfoS1cwnWPsvPAnePBFSWA6M=",
  [STANDBY_KEY_ID]: "MCowBQYDK2VwAyEA+WpDTdstYLrCl9EdDwtSV1PrwojElbPnOZk1LoXwnEU="
});
const ROUTE_IDS = Object.freeze([
  "preload_current", "video_tab", "player_b", "player_a", "model_0", "model_1", "legacy"
]);
const SAFE_HOSTS = Object.freeze(["fqnovel.com", "snssdk.com"]);
const AUTH_MODES = Object.freeze(["v5", "player", "none"]);
const HEADER_NAMES = Object.freeze(["user-agent", "accept"]);
const PROTECTED_QUERY_FIELDS = Object.freeze(["iid", "cdid", "device_id", "ts", "_rticket"]);
const SPKI_ED25519_PREFIX = "302a300506032b6570032100";

function fail(message) { throw new Error(String(message || "紅果取源策略包無效")); }

function canonicalize(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalize).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ":" + canonicalize(value[key])
    ).join(",") + "}";
  }
  return JSON.stringify(value);
}

function publicKeyBytes(host, encoded) {
  const der = host.base64Decode(encoded);
  if (!der || der.length !== 44) fail("取源策略公鑰格式無效");
  let prefix = "";
  for (let index = 0; index < 12; index++) {
    prefix += der[index].toString(16).padStart(2, "0");
  }
  if (prefix !== SPKI_ED25519_PREFIX) fail("取源策略公鑰演算法無效");
  return der.slice(12);
}

function decodeEnvelope(envelope, host, keyring) {
  if (!envelope || typeof envelope !== "object" || envelope.format !== PACK_FORMAT) {
    fail("取源更新包格式無效");
  }
  if (typeof envelope.payload !== "string" || typeof envelope.signature !== "string" ||
      typeof envelope.keyId !== "string" || !envelope.keyId) {
    fail("取源更新包缺少簽名");
  }
  const encodedKey = Object.prototype.hasOwnProperty.call(keyring, envelope.keyId)
    ? keyring[envelope.keyId] : null;
  if (typeof encodedKey !== "string") fail("取源更新包使用了未知簽名密鑰");
  if (envelope.payload.length > MAX_PACK_BYTES * 2 || envelope.signature.length > 256) {
    fail("取源更新包過大");
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.payload) ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.signature)) {
    fail("取源更新包 Base64 格式無效");
  }
  const raw = host.base64Decode(envelope.payload);
  const signature = host.base64Decode(envelope.signature);
  if (!raw || raw.length === 0 || raw.length > MAX_PACK_BYTES || !signature || signature.length !== 64) {
    fail("取源更新包大小或簽名長度無效");
  }
  const key = publicKeyBytes(host, encodedKey);
  if (host.verifyEd25519(key, raw, signature) !== true) fail("取源更新包簽名校驗失敗");
  const source = host.utf8Decode(raw);
  let payload;
  try { payload = JSON.parse(source); } catch (_) { fail("取源更新包內容不是有效 JSON"); }
  if (canonicalize(payload) !== source) fail("取源更新包不是規範 JSON");
  if (payload.keyId !== envelope.keyId) fail("取源更新包簽名密鑰標識不一致");
  return { payload, raw, keyId: envelope.keyId };
}

function safeUrl(host, value) {
  let parsed;
  try { parsed = host.parseUrl(String(value || "")); } catch (_) { fail("動態取源地址無效"); }
  const hostname = String(parsed && parsed.hostname || "").toLowerCase();
  if (!parsed || parsed.scheme !== "https" || parsed.userInfo ||
      (parsed.port && parsed.port !== "443") || parsed.query || parsed.fragment ||
      !SAFE_HOSTS.some(domain => hostname === domain || hostname.endsWith("." + domain))) {
    fail("動態取源地址不是受支援的官方 HTTPS 域名");
  }
  return parsed.href;
}

function safeMap(value, label, protectQuery) {
  if (value == null) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(label + "必須為物件");
  const entries = Object.entries(value);
  if (entries.length > 40) fail(label + "欄位過多");
  const result = {};
  for (const [key, raw] of entries) {
    if (!/^[A-Za-z0-9_.-]{1,80}$/.test(key) ||
        key.split(".").some(part => ["__proto__", "prototype", "constructor"].includes(part))) {
      fail(label + "欄位名稱無效");
    }
    if (protectQuery && PROTECTED_QUERY_FIELDS.includes(key)) {
      fail("不允許動態覆蓋身份或時間欄位 " + key);
    }
    if (!["string", "number", "boolean"].includes(typeof raw) ||
        typeof raw === "number" && !Number.isFinite(raw)) {
      fail(label + "欄位值型別無效");
    }
    const text = String(raw);
    if (text.length > 256 || /[\r\n\0]/.test(text)) fail(label + "欄位值無效");
    result[key] = raw;
  }
  return result;
}

function safeHeaders(value) {
  const map = safeMap(value, "請求標頭", false);
  const result = {};
  for (const [key, raw] of Object.entries(map)) {
    const name = key.toLowerCase();
    if (!HEADER_NAMES.includes(name)) fail("不允許動態修改請求標頭 " + key);
    result[name] = String(raw);
  }
  return result;
}

function normalizePolicy(input, host) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("動態取源策略格式無效");
  const revision = Number(input.revision);
  if (!Number.isSafeInteger(revision) || revision < 1 || revision > 1000000000) {
    fail("動態取源策略版本無效");
  }
  const routes = Array.isArray(input.routes) ? input.routes : [];
  if (routes.length > ROUTE_IDS.length) fail("動態取源入口數量過多");
  const seen = new Set();
  const normalized = routes.map(route => {
    if (!route || typeof route !== "object" || !ROUTE_IDS.includes(route.id)) {
      fail("動態取源入口不支援");
    }
    if (seen.has(route.id)) fail("動態取源入口重複");
    seen.add(route.id);
    const order = Number(route.order == null ? 100 : route.order);
    if (!Number.isSafeInteger(order) || order < 0 || order > 1000) {
      fail("動態取源入口順序無效");
    }
    const auth = String(route.auth || "v5");
    if (!AUTH_MODES.includes(auth)) fail("動態取源簽名方式不支援");
    const item = {
      id: route.id,
      enabled: route.enabled !== false,
      order,
      auth
    };
    if (route.url) item.url = safeUrl(host, route.url);
    if (route.values) item.values = safeMap(route.values, "查詢欄位", true);
    if (route.body) item.body = safeMap(route.body, "請求正文字段", false);
    if (route.headers) item.headers = safeHeaders(route.headers);
    if (route.field21 != null) {
      const field21 = Number(route.field21);
      if (!Number.isFinite(field21)) fail("field21 欄位無效");
      item.field21 = Math.max(0, Math.min(1000000, field21));
    }
    return Object.freeze(item);
  });
  return Object.freeze({ revision, routes: Object.freeze(normalized) });
}

function validatePack(payload, host, keyring, now) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
      payload.format !== PACK_FORMAT || payload.id !== "hongguo-playback") {
    fail("取源更新包類型無效");
  }
  if (typeof payload.keyId !== "string" || !Object.prototype.hasOwnProperty.call(keyring, payload.keyId)) {
    fail("取源更新包密鑰標識無效");
  }
  const revision = Number(payload.revision);
  if (!Number.isSafeInteger(revision) || revision < 1 || revision > 1000000000) {
    fail("取源更新包版本無效");
  }
  const issuedAt = Date.parse(payload.issuedAt);
  if (!Number.isFinite(issuedAt)) fail("取源更新包發布時間無效");
  if (payload.expiresAt != null &&
      (!Number.isFinite(Date.parse(payload.expiresAt)) || Date.parse(payload.expiresAt) <= now())) {
    fail("取源更新包已過期");
  }
  const policy = normalizePolicy({ revision, routes: payload.policy && payload.policy.routes }, host);
  return {
    format: PACK_FORMAT,
    id: "hongguo-playback",
    keyId: payload.keyId,
    revision,
    issuedAt: new Date(issuedAt).toISOString(),
    ...(payload.expiresAt ? { expiresAt: new Date(Date.parse(payload.expiresAt)).toISOString() } : {}),
    policy
  };
}

function parsePack(envelope, source, host, keyring, now) {
  const decoded = decodeEnvelope(envelope, host, keyring);
  const validated = validatePack(decoded.payload, host, keyring, now);
  return {
    ...validated,
    source: source || "remote",
    envelope: { format: envelope.format, keyId: envelope.keyId, payload: envelope.payload, signature: envelope.signature }
  };
}

function publicStatus(record, active, extra) {
  return {
    success: true,
    enabled: record.enabled !== false,
    revision: active ? active.revision : 0,
    issuedAt: active ? active.issuedAt : "",
    source: active ? active.source : "embedded",
    keyId: active ? active.keyId : "",
    lastCheckAt: Number(record.lastCheckAt || 0),
    canRollback: !!record.previousEnvelope,
    suppressedRevision: Number(record.suppressAutoThroughRevision || 0),
    error: String(record.error || ""),
    ...(extra || {})
  };
}

function createSourcePackService(host, options) {
  if (!host || typeof host.fetch !== "function" || typeof host.verifyEd25519 !== "function" ||
      typeof host.loadState !== "function" || typeof host.saveState !== "function") {
    fail("JSSDK Host 缺少取源策略包所需能力");
  }
  const settings = options || {};
  const keyring = settings.keyring || SOURCE_PACK_KEYS;
  const now = typeof settings.now === "function" ? settings.now : Date.now;
  const urls = Array.isArray(settings.urls) && settings.urls.length ? settings.urls.slice(0, 3) : MIRRORS;
  let record = {
    enabled: true,
    activeEnvelope: null,
    activeSource: "embedded",
    previousEnvelope: null,
    previousSource: "",
    lastCheckAt: 0,
    suppressAutoThroughRevision: 0,
    error: ""
  };
  try {
    const saved = host.loadState("hongguo-source-pack");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) record = { ...record, ...parsed };
    }
  } catch (_) {}
  function readPack(envelope, source) {
    if (!envelope) return null;
    try { return parsePack(envelope, source, host, keyring, now); } catch (_) { return null; }
  }
  const savedPack = readPack(record.activeEnvelope, record.activeSource || "saved");
  const bundledPack = readPack(settings.bundledEnvelope, "embedded");
  const upgradedToBundled = !!bundledPack && (!savedPack || bundledPack.revision >= savedPack.revision);
  let active = upgradedToBundled ? bundledPack : savedPack;
  if (active) {
    record.activeEnvelope = active.envelope;
    record.activeSource = active.source;
  } else if (!savedPack) {
    record.activeEnvelope = null;
    record.activeSource = "embedded";
  }

  function persist(nextRecord) {
    host.saveState("hongguo-source-pack", JSON.stringify(nextRecord));
    record = nextRecord;
  }
  function commit(nextRecord, nextActive) {
    host.saveState("hongguo-source-pack", JSON.stringify(nextRecord));
    record = nextRecord;
    active = nextActive;
  }
  function serialize(callback) {
    return typeof host.exclusive === "function" ? host.exclusive(callback) : callback();
  }
  function fetchPack() {
    for (const address of urls) {
      try {
        const response = host.fetch({
          method: "GET",
          url: address,
          headers: {
            "Accept": "application/json",
            "Accept-Encoding": "identity",
            "User-Agent": "jssdk-hongguo-source-pack/2"
          },
          timeoutMs: 8000,
          limit: MAX_PACK_BYTES * 2 + 4096,
          followRedirects: false
        });
        if (!response || response.status !== 200 || response.blocked || response.oversized) {
          throw new Error("HTTP response rejected");
        }
        const envelope = JSON.parse(String(response.body || ""));
        return parsePack(envelope, "remote", host, keyring, now);
      } catch (_) {}
    }
    fail("所有取源更新鏡像均不可用或簽名驗證失敗");
  }

  function status(extra) { return publicStatus(record, active, extra); }

  return {
    status,
    setEnabled(enabled) {
      return serialize(() => {
        const next = { ...record, enabled: enabled !== false, error: "" };
        persist(next);
        return status();
      });
    },
    check(request) {
      return serialize(() => {
        const force = !!(request && request.force);
        const timestamp = Number(now());
        if (record.enabled === false) return status({ error: "自動取得播放策略已關閉" });
        if (!force && timestamp - Number(record.lastCheckAt || 0) < CHECK_INTERVAL_MS) return status();
        try {
          const next = fetchPack();
          const currentRevision = active ? active.revision : 0;
          const suppressed = Number(record.suppressAutoThroughRevision || 0);
          if (!force && next.revision <= suppressed) {
            persist({ ...record, lastCheckAt: timestamp, error: "" });
            return status({ suppressed: true });
          }
          if (next.revision <= currentRevision) {
            persist({ ...record, lastCheckAt: timestamp, error: "" });
            return status({ upToDate: true });
          }
          commit({
            ...record,
            activeEnvelope: next.envelope,
            activeSource: "remote",
            previousEnvelope: active ? active.envelope : null,
            previousSource: active ? active.source : "",
            lastCheckAt: timestamp,
            suppressAutoThroughRevision: 0,
            error: ""
          }, next);
          return status({ updated: true });
        } catch (_) {
          persist({
            ...record,
            lastCheckAt: timestamp,
            error: "策略更新檢查失敗，繼續使用上次已驗證的策略"
          });
          return status();
        }
      });
    },
    rollback() {
      return serialize(() => {
        const previous = readPack(record.previousEnvelope, record.previousSource || "saved");
        if (!previous) return status({ success: false, error: "沒有可回退的取源策略" });
        const rolledBackFrom = active ? active.revision : 0;
        commit({
          ...record,
          activeEnvelope: previous.envelope,
          activeSource: previous.source,
          previousEnvelope: null,
          previousSource: "",
          suppressAutoThroughRevision: Math.max(Number(record.suppressAutoThroughRevision || 0), rolledBackFrom),
          error: ""
        }, previous);
        return status({ rolledBack: true });
      });
    },
    route(id) {
      if (!active) return null;
      return active.policy.routes.find(item => item.id === id) || null;
    },
    applyRoutes(defaults) {
      if (!Array.isArray(defaults)) fail("預設取源入口無效");
      const byId = new Map(defaults.map(item => [item.id, item]));
      if (active) {
        for (const item of active.policy.routes) {
          if (byId.has(item.id)) byId.set(item.id, { ...byId.get(item.id), ...item });
        }
      }
      return Array.from(byId.values())
        .filter(item => item.enabled !== false)
        .sort((a, b) => Number(a.order == null ? 100 : a.order) - Number(b.order == null ? 100 : b.order));
    }
  };
}

module.exports = {
  DEFAULT_URL, MIRRORS, CHECK_INTERVAL_MS, MAX_PACK_BYTES, PACK_FORMAT,
  ACTIVE_KEY_ID, STANDBY_KEY_ID, SOURCE_PACK_KEYS, ROUTE_IDS,
  canonicalize, decodeEnvelope, normalizePolicy, validatePack, parsePack, createSourcePackService
};


};
__factories["device"]=function(module,exports,host,moduleLoad){
// SPDX-License-Identifier: GPL-3.0-only
// Anonymous, process-only Hongguo App device registration.
// No account cookies, login tokens, or persistent device identity are used.
const REGISTER_URL = "https://log5-applog-lf.fqnovel.com/service/2/device_register/?tt_data=a&cronet_version=8d40f833_2026-03-03&ttnet_version=4.2.243.31-douyin&use_store_region_cookie=1";
const KDF_SALT = host.hexDecode("4dd4c2e6b83162090e52b3c7a6733ba41cb2462b829ab58a196b39db57177524f49baf7f08e8d68d26a72e37c1a95a2f1f05a51892aef2949732b62a38aadd58");
let cachedIdentity = null;
let registrationRetryAfter = 0;
const PROCESS_IDENTITY_KEY = "hongguo-anonymous-device-v1";

function readProcessIdentity() {
  // When the native volatile-state bridge exists, it is authoritative across VMs.
  // A cleared value invalidates any stale per-VM JavaScript cache.
  if (typeof host.loadProcessState !== "function") return cachedIdentity;
  try {
    const raw = host.loadProcessState(PROCESS_IDENTITY_KEY);
    if (!raw) {
      cachedIdentity = null;
      return null;
    }
    const value = JSON.parse(raw);
    if (value && typeof value.device_id === "string" && /^[0-9]{1,30}$/.test(value.device_id) &&
        typeof value.iid === "string" && /^[0-9]{1,30}$/.test(value.iid) &&
        typeof value.cdid === "string" && /^[a-f0-9-]{36}$/i.test(value.cdid)) {
      cachedIdentity = Object.freeze(value);
      return cachedIdentity;
    }
  } catch (_) {}
  cachedIdentity = null;
  return null;
}
function writeProcessIdentity(value) {
  cachedIdentity = Object.freeze(value);
  if (typeof host.saveProcessState === "function") {
    host.saveProcessState(PROCESS_IDENTITY_KEY, JSON.stringify(cachedIdentity));
  }
  return cachedIdentity;
}

function joinBytes() {
  let length = 0;
  const parts = Array.prototype.map.call(arguments, value => {
    const part = value instanceof Uint8Array ? value : new Uint8Array(value || []);
    length += part.length;
    return part;
  });
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}
function randomUUID() {
  const value = host.randomBytes(16);
  value[6] = (value[6] & 0x0f) | 0x40;
  value[8] = (value[8] & 0x3f) | 0x80;
  const hex = host.hexEncode(value);
  return hex.slice(0,8)+"-"+hex.slice(8,12)+"-"+hex.slice(12,16)+"-"+hex.slice(16,20)+"-"+hex.slice(20);
}
function pkcs7(value) {
  const count = 16 - (value.length % 16);
  const output = new Uint8Array(value.length + count);
  output.set(value, 0);
  output.fill(count, value.length);
  return output;
}
function preserveLargeIds(raw) {
  return String(raw).replace(/("(?:device_id|install_id)"\s*:\s*)(\d{16,})(?=\s*[,}])/g, '$1"$2"');
}
function responseId(response, name) {
  const preferred = response && response[name + "_str"];
  const value = preferred == null || preferred === "" ? response && response[name] : preferred;
  if (typeof value === "string" && /^\d{1,30}$/.test(value) && /[1-9]/.test(value)) return value;
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
  return "";
}
function registerAnonymousDevice() {
  const register = function() {
    const existing = readProcessIdentity();
    if (existing) return existing;
    if (Date.now() < registrationRetryAfter) throw new Error("匿名設備註冊暫時失敗，請稍後再試");
  const now = Date.now();
  const cdid = randomUUID();
  const header = {
    display_name:"红果免费短剧", update_version_code:73932, manifest_version_code:73932,
    app_version_minor:"7.3.9.32", aid:8662, channel:"update_64", package:"com.phoenix.read",
    app_version:"7.3.9.32", version_code:73932, sdk_version:"3.7.0-rc.34-fanqie-xiaoshuo",
    sdk_target_version:29, git_hash:"3a88f4e", os:"Android", os_version:"16", os_api:36,
    device_model:"25053RT47C", device_brand:"Redmi", device_manufacturer:"Redmi",
    cpu_abi:"arm64-v8a", release_build:"b5e187f", density_dpi:520, display_density:"mdpi",
    resolution:"1280x2772", language:"zh", timezone:8, access:"wifi", not_request_sender:0,
    carrier:"CHINA MOBILE", mcc_mnc:"46000", rom:"eng.root.20231116.160340",
    rom_version:"W528JS release-keys", cdid, sig_hash:"56a962410c494bbaf0b58dba20cae56f",
    openudid:host.hexEncode(host.randomBytes(8)), clientudid:randomUUID(), ipv6_list:[],
    region:"CN", tz_name:"Asia/Shanghai", tz_offset:28800, sim_region:"cn",
    sim_serial_number:[], oaid_may_support:false, req_id:randomUUID(), device_platform:"android",
    custom:{account_region_src:"fallback",account_region:"cn",host_bit:64,dragon_device_type:"phone"},
    pre_installed_channel:"", apk_first_install_time:now, is_system_app:0, sdk_flavor:"china", guest_mode:0
  };
  const message = host.utf8Encode(JSON.stringify({magic_tag:"ss_app_log",header,_gen_time:now}));
  const compressed = host.gzip(message);
  const random = host.randomBytes(32);
  const derived = host.sha512(joinBytes(host.sha512(random), KDF_SALT));
  const plaintext = joinBytes(host.sha512(compressed), compressed);
  const ciphertext = host.aesCbcEncrypt(derived.subarray(0,16), derived.subarray(16,32), pkcs7(plaintext));
  const body = joinBytes(host.hexDecode("746305100000"), random, ciphertext);
  const response = host.fetch({
    method:"POST", url:REGISTER_URL, body,
    headers:{
      "User-Agent":"com.phoenix.read/72232 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3)",
      "Accept":"application/json", "Content-Type":"application/octet-stream;tt-data=a",
      "log-encode-type":"gzip", "x-ss-dp":"8662", "x-ss-req-ticket":String(now),
      "x-vc-bdturing-sdk-version":"4.0.3.cn", "lc":"101", "sdk-version":"2",
      "passport-sdk-version":"5051452", "x-neptune":"-8|50:51:59:30:40:47:49:39",
      "x-ss-stub":host.hexEncode(host.md5(body)).toUpperCase()
    },
    timeoutMs:8000, limit:262144, followRedirects:false
  });
  if (!response || response.blocked || response.oversized) throw new Error("匿名設備註冊請求遭封鎖或超過大小限制");
  if (response.status !== 200) {
    registrationRetryAfter = Date.now()+10000;
    throw new Error("匿名設備註冊失敗（HTTP "+Number(response.status||0)+"）");
  }
  let payload;
  try { payload = JSON.parse(preserveLargeIds(response.body)); }
  catch (_) { throw new Error("匿名設備註冊返回格式無效"); }
  const deviceId = responseId(payload,"device_id");
  const iid = responseId(payload,"install_id");
  if (Number(payload.code == null ? payload.Code || 0 : payload.code) !== 0 || !deviceId || !iid) {
    registrationRetryAfter = Date.now()+10000;
    throw new Error("匿名設備註冊未被服務端接受");
  }
  registrationRetryAfter = 0;
    return writeProcessIdentity({device_id:deviceId,iid,cdid});
  };
  return typeof host.exclusive === "function" ? host.exclusive(register) : register();
}
function resetAnonymousDevice() {
  const reset = function() {
    cachedIdentity = null;
    registrationRetryAfter = 0;
    if (typeof host.saveProcessState === "function") host.saveProcessState(PROCESS_IDENTITY_KEY, "");
    return true;
  };
  return typeof host.exclusive === "function" ? host.exclusive(reset) : reset();
}
module.exports = { registerAnonymousDevice, resetAnonymousDevice, randomUUID, joinBytes };


};
__factories["app-client"]=function(module,exports,host,moduleLoad){
// SPDX-License-Identifier: GPL-3.0-only
// Synchronous JSSDK Host adapter for the official App search endpoint.
// Only anonymous search is exposed; account cookies and login tokens are never used.
function createAppSearchClient(hostApi, signer, parser, deviceApi) {
  const recentTerms = [];
  const MAX_RECENT = 24;
  const CACHE_MS = 20000;
  const cache = new Map();
  function appError(message, code) {
    const error = new Error(message); error.code = code || "APP_NETWORK"; return error;
  }
  function normalizeKeyword(value) {
    const keyword = String(value == null ? "" : value).normalize("NFKC").trim();
    if (!keyword || keyword.length > 80) throw appError("App 搜尋詞需為 1 至 80 個字元","APP_INPUT");
    return keyword;
  }
  function remember(keyword) {
    const next = [keyword].concat(recentTerms.filter(item=>item!==keyword)).slice(0,MAX_RECENT);
    recentTerms.splice(0,recentTerms.length,...next);
  }
  function search(page, query, cursor) {
    const keyword = normalizeKeyword(query);
    const currentPage = signer.parseSearchInteger(page == null ? 1 : page);
    if (currentPage === null || currentPage < 1 || currentPage > 50) throw appError("App 搜尋頁碼需為 1 至 50 的整數","APP_INPUT");
    const cacheKey = keyword+"\u0000"+currentPage+"\u0000"+String(cursor&&cursor.search_id||"")+
      "\u0000"+String(cursor&&cursor.passback||"")+"\u0000"+String(cursor&&cursor.next_offset==null?"":cursor&&cursor.next_offset);
    const cached = cache.get(cacheKey);
    if (cached && cached.expires>Date.now()) return cached.value;
    const identity = deviceApi.registerAnonymousDevice();
    const signed = signer.signedSearchRequest({keyword,page:currentPage,cursor:cursor||null,identity});
    const response = hostApi.fetch({
      method:"GET",url:signed.url,headers:signed.headers,
      timeoutMs:8000,limit:2*1024*1024,followRedirects:false
    });
    if (!response || response.blocked || response.oversized) throw appError("App 搜尋請求遭封鎖或超過大小限制","APP_BLOCKED");
    if (response.status!==200) throw appError("App 搜尋失敗（HTTP "+Number(response.status||0)+"）","APP_HTTP");
    let payload;
    try { payload=JSON.parse(String(response.body||"")); }
    catch (_) { throw appError("App 搜尋返回格式無效","APP_SCHEMA"); }
    const parsed=parser.parseAppSearchPayload(payload,{page:currentPage});
    const result={
      items:parsed.items,hasMore:parsed.hasMore,nextPage:parsed.nextPage,
      page:parsed.page,cursor:parsed.cursor,channel:"app",source:"hongguo-app-dynamic",warning:""
    };
    remember(keyword);
    cache.set(cacheKey,{expires:Date.now()+CACHE_MS,value:result});
    if (cache.size>64) cache.delete(cache.keys().next().value);
    return result;
  }
  // Upstream currently has no verified App autocomplete endpoint. These suggestions
  // are local recent terms only and are never represented as remote server suggestions.
  function suggest(query) {
    const needle=String(query==null?"":query).normalize("NFKC").trim().toLowerCase();
    const items=needle?recentTerms.filter(item=>item.toLowerCase().includes(needle)).slice(0,10):recentTerms.slice(0,10);
    return {items,source:"local-search-history",remote:false};
  }
  function reset() { cache.clear(); recentTerms.splice(0,recentTerms.length); deviceApi.resetAnonymousDevice(); }
  return {search,suggest,reset};
}
module.exports = { createAppSearchClient };


};
__factories["catalog-client"]=function(module,exports,host,moduleLoad){
// SPDX-License-Identifier: GPL-3.0-only
// Synchronous App catalogue/ranking adapter for the JSSDK Goja Host.
// Routes and response normalization are adapted from the pinned upstream App catalogue.
function createAppCatalogClient(hostApi, signer) {
  const SITE = "https://hongguoduanju.com";
  const CATEGORY_API = "/reading/distribution/category/landpage/v/";
  const RANK_API = "/reading/bookapi/bookmall/cell/change/v";
  const CATEGORIES = {
    "real-drama":["default","short_play"],
    "comic-drama":["comic_series","comic_series"],
    "ai-drama":["ai_series","ai_series"]
  };
  const CATEGORY_NAMES = {
    "real-drama":"真人短劇",
    "comic-drama":"漫劇",
    "ai-drama":"AI 短劇"
  };
  const RANKS = {
    "hot-drama":["all","ranklist_hot_play_sc"],
    "hot-real-drama":["human","human_hot_play"],
    "hot-comic-drama":["comic_series_rank","comic_series_hot_play"],
    "hot-ai-drama":["ai_playlet","ai_playlet_hot_play"]
  };
  const RANK_NAMES = {
    "hot-drama":"熱播榜",
    "hot-real-drama":"真人短劇榜",
    "hot-comic-drama":"漫劇榜",
    "hot-ai-drama":"AI 短劇榜"
  };
  const CACHE_MS = 120000;
  const MAX_SESSIONS = 32;
  const sessions = Object.create(null);

  function appError(message, code) {
    const error = new Error(message);
    error.code = code || "APP_SCHEMA";
    return error;
  }
  function fail(error, sourceUrl) {
    return {items:[],hasMore:false,warning:String(error && error.message || error || "App 目錄暫不可用") + "，可重試或切換官網",
      error:String(error && error.message || error || "App 目錄暫不可用"),code:error && error.code || "APP_NETWORK",sourceUrl};
  }
  function clean(value) { return signer.cleanTitle ? signer.cleanTitle(value) : String(value||"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim(); }
  function integer(value) { return signer.parseSearchInteger(value); }
  function validCategory(category) {
    return category === "" || Object.prototype.hasOwnProperty.call(CATEGORIES,String(category)) || String(category) === "comic";
  }
  function categories() {
    return Object.keys(CATEGORIES).map(id=>({id,name:CATEGORY_NAMES[id]}));
  }
  function rankingBoards() {
    return Object.keys(RANKS).map(id=>({id,name:RANK_NAMES[id],description:"紅果官方 App 榜單"}));
  }
  function cover(value) {
    const raw = String(value||"").trim().replace(/\\u002F/g,"/").replace(/&amp;/g,"&");
    if (!raw || !hostApi.parseUrl) return "";
    try {
      const parsed=hostApi.parseUrl(raw);
      return parsed && (parsed.scheme==="https" || parsed.scheme==="http") && !parsed.userInfo ? parsed.href : "";
    } catch (_) { return ""; }
  }
  function mapCard(video) {
    const rawId=video && video.series_id;
    if (typeof rawId==="number" && !Number.isSafeInteger(rawId)) return null;
    const id=String(rawId||"");
    const title=clean(video && (video.title||video.series_title||video.series_name));
    if (!/^\d{1,30}$/.test(id) || !title) return null;
    const tags=Array.isArray(video.sub_title_list)
      ? video.sub_title_list.map(item=>clean(item && item.content)).filter(Boolean).slice(0,4) : [];
    const count=integer(video.episode_cnt) || 0;
    return {
      id:hostApi.dramaId(id),source:hostApi.source,sourceId:id,title,name:title,
      desc:clean(video.video_desc||video.series_intro),intro:clean(video.video_desc||video.series_intro),
      cover:cover(video.cover),totalEpisode:count,episodeCount:count,tags,
      releaseStatus:"unknown",url:SITE+"/detail?series_id="+id
    };
  }
  function cards(rows, contentTypes) {
    const seen=Object.create(null), items=[];
    for (const row of rows) {
      if (!row || !contentTypes.includes(Number(row.content_type))) continue;
      const drama=mapCard(row);
      if (!drama || seen[drama.sourceId]) continue;
      seen[drama.sourceId]=true;
      items.push(drama);
    }
    return items;
  }
  function readState() {
    if (Object.keys(sessions).length) return;
    try {
      if (typeof hostApi.loadState!=="function") return;
      const raw=hostApi.loadState("hongguo-app-catalog-v1");
      const saved=raw ? JSON.parse(raw) : null;
      if (!saved || typeof saved!=="object" || Array.isArray(saved)) return;
      for (const [key,value] of Object.entries(saved)) {
        if (value && typeof value==="object" && Number(value.expires)>Date.now()) sessions[key]=value;
      }
    } catch (_) {}
  }
  function saveState() {
    try {
      if (typeof hostApi.saveState!=="function") return;
      const keys=Object.keys(sessions).sort((a,b)=>Number(sessions[b].updated||0)-Number(sessions[a].updated||0)).slice(0,MAX_SESSIONS);
      const saved={};
      for (const key of keys) saved[key]=sessions[key];
      hostApi.saveState("hongguo-app-catalog-v1",JSON.stringify(saved));
    } catch (_) {}
  }
  function fetchPayload(signed, method) {
    const response=hostApi.fetch({
      method,url:signed.url,headers:signed.headers,
      ...(signed.body ? {body:signed.body} : {}),
      timeoutMs:8000,limit:8*1024*1024,followRedirects:false
    });
    if (!response || response.blocked || response.oversized) throw appError("App 目錄請求遭封鎖或超過大小限制","APP_BLOCKED");
    if (response.status!==200) throw appError("App 目錄請求失敗（HTTP "+Number(response.status||0)+"）","APP_HTTP");
    try { return JSON.parse(String(response.body||"")); }
    catch (_) { throw appError("App 目錄返回格式無效","APP_SCHEMA"); }
  }
  function parsePage(payload, category, page, cursor, priorGenres, sourceUrl) {
    if (!payload || typeof payload!=="object" || !Object.prototype.hasOwnProperty.call(payload,"code")) {
      throw appError("App 目錄返回異常資料");
    }
    if (Number(payload.code)!==0) throw appError("App 目錄服務暫不可用","APP_BUSINESS");
    const data=payload.data;
    if (!data || typeof data!=="object") throw appError("App 目錄缺少列表資料");
    const ranking=RANKS[category], view=data.cell_view;
    let rows, genres=priorGenres || [];
    if (ranking) {
      if (!view || !Array.isArray(view.cell_data)) throw appError("App 榜單結構異常");
      const selected=view.cell_selector && view.cell_selector.outer_row && view.cell_selector.outer_row.items
        ? view.cell_selector.outer_row.items.find(item=>item && item.is_selected===true) : null;
      const child=selected && selected.sub_cell_selector && selected.sub_cell_selector.outer_row && selected.sub_cell_selector.outer_row.items
        ? selected.sub_cell_selector.outer_row.items.find(item=>item && item.is_selected===true) : null;
      if (selected && (selected.selector_item_id!==ranking[0] || !child || child.selector_item_id!==ranking[1])) {
        throw appError("App 返回了其他榜單");
      }
      rows=view.cell_data.flatMap(cell=>Array.isArray(cell && cell.video_data)?cell.video_data:(cell && cell.video_data?[cell.video_data]:[]));
      if (!rows.length && view.cell_data.some(cell=>cell && Array.isArray(cell.ugc_user_data) && cell.ugc_user_data.length)) {
        throw appError("App 返回了演員榜，未作為短劇展示");
      }
    } else {
      if (!Array.isArray(data.video_data)) throw appError("App 分類結構異常");
      rows=data.video_data;
      if (Array.isArray(data.selector_rows) && (page===1 || data.selector_rows.length)) {
        const themes=data.selector_rows.find(row=>row && row.type==="category_dim_theme");
        const seen=Object.create(null);
        genres=Array.isArray(themes && themes.items)
          ? themes.items.flatMap(item=>{
              const slug=String(item && item.selector_item_id || ""), label=clean(item && item.show_name);
              if (!/^cate_\d{1,8}$/.test(slug)||!label||seen[slug]) return [];
              seen[slug]=true; return [{slug,label}];
            }) : [];
      }
    }
    const liveAction=category==="real-drama" || category==="hot-real-drama";
    const allowed=category==="hot-drama" ? [1,1004] : liveAction ? [1] : [1004];
    const results=cards(rows,allowed);
    if (rows.length && !results.length) throw appError("App 目錄未返回有效短劇");
    const viewMore=view && view.has_more;
    const more=(data.has_more==null ? viewMore : data.has_more)===true;
    const nextOffset=integer(data.next_offset==null ? (view && view.next_offset) : data.next_offset);
    const sessionId=data.session_id==null ? (view && view.session_id) : data.session_id;
    if (more && (nextOffset===null || nextOffset<=cursor.offset || typeof sessionId!=="string" || !sessionId || sessionId.length>4096)) {
      throw appError("App 分頁游標無效，請重新載入第 1 頁","APP_CURSOR");
    }
    return {
      response:{items:results,hasMore:more&&page<50,warning:"",page,genres,sourceUrl},
      next:more&&page<50?{offset:nextOffset,sessionId}:null
    };
  }
  function catalogPage(page, category) {
    const currentPage=integer(page);
    const selected=String(category||"real-drama");
    const ranking=RANKS[selected];
    const sourceUrl=SITE+"/"+(ranking?"rank":"category")+"/"+encodeURIComponent(selected)+(currentPage>1?"?page="+currentPage:"");
    if (currentPage===null||currentPage<1||currentPage>50||(!Object.prototype.hasOwnProperty.call(CATEGORIES,selected)&&!ranking&&selected!=="comic")) {
      return fail(appError("App 分類或頁碼無效","APP_INPUT"),sourceUrl);
    }
    if (selected==="comic") {
      return {items:[],hasMore:false,warning:"漫畫屬於圖文閱讀，暫不支援影片播放或下載；請切換「漫劇」或開啟官網。",unsupported:true,sourceUrl};
    }
    readState();
    const key="default\u0000"+selected+"\u0000";
    let session=sessions[key];
    if (session && Number(session.expires)<=Date.now()) { delete sessions[key]; session=null; }
    if (!session) {
      if (currentPage!==1) return fail(appError("App 分頁記錄已失效，請重新載入第 1 頁","APP_CURSOR"),sourceUrl);
      session={expires:Date.now()+CACHE_MS,updated:Date.now(),genres:[],pages:{},cursors:{"1":{offset:0,sessionId:""}}};
      sessions[key]=session;
    }
    if (session.pages && session.pages[String(currentPage)]) return session.pages[String(currentPage)];
    const cursor=session.cursors && session.cursors[String(currentPage)];
    if (!cursor) return fail(appError("App 尚無這一頁的分頁游標，請逐頁瀏覽","APP_CURSOR"),sourceUrl);
    let values={},body=null,method;
    if (ranking) {
      values={
        tab_type:currentPage===1?"26":"18",client_req_type:"2",client_template:"2",background_selected_items:"",
        category_id:"0",limit:"20",cell_sub_id:"0",gender:"2",cell_id:"7470092475068071998",
        selected_items:ranking[0],sub_selected_items:ranking[1],panel_selected_items:"",
        offset:String(cursor.offset),session_id:cursor.sessionId,filter_ids:"",unlimited_selector_change_type:"0"
      };
      method="GET";
    } else {
      body={
        filter_ids:"",req_scene:CATEGORIES[selected][0],offset:cursor.offset,need_selector_panel:currentPage===1,limit:15,
        select_items:{
          genre:[CATEGORIES[selected][1]],sort:["hot_score"],category_dim_theme:[],
          category_dim_role:[],category_dim_epoch:[],gender:[],online_time:[],creation_status:[]
        },
        session_id:cursor.sessionId,req_type:currentPage===1?"default":"only_content",client_req_type:3
      };
      method="POST";
    }
    try {
      const signed=signer.signedMetadataRequest(ranking?RANK_API:CATEGORY_API,values,body);
      const payload=fetchPayload(signed,method);
      const parsed=parsePage(payload,selected,currentPage,cursor,session.genres,sourceUrl);
      session.updated=Date.now(); session.expires=Date.now()+CACHE_MS;
      session.genres=parsed.response.genres||session.genres||[];
      session.pages=session.pages||{}; session.cursors=session.cursors||{};
      session.pages[String(currentPage)]={items:parsed.response.items,hasMore:parsed.response.hasMore,warning:"",sourceUrl,genres:session.genres};
      if (parsed.next) session.cursors[String(currentPage+1)]=parsed.next;
      else delete session.cursors[String(currentPage+1)];
      const result=session.pages[String(currentPage)];
      saveState();
      return result;
    } catch (error) {
      return fail(error,sourceUrl);
    }
  }
  function rankingPage(boardId,page) {
    const id=String(boardId||"");
    if (!RANKS[id]) throw appError("App 榜單不存在","APP_INPUT");
    const result=catalogPage(page,id);
    if (result.warning) throw appError(result.warning,"APP_CATALOG");
    const pageNumber=integer(page)||1;
    return {
      boardId:id,page:pageNumber,
      items:(result.items||[]).map((drama,index)=>({rank:(pageNumber-1)*20+index+1,drama,metric:""})),
      hasMore:!!result.hasMore,totalPages:0,updatedText:"",fetchedAt:new Date().toISOString()
    };
  }
  function reset() {
    for (const key of Object.keys(sessions)) delete sessions[key];
    try { if (typeof hostApi.saveState === "function") hostApi.saveState("hongguo-app-catalog-v1", ""); } catch (_) {}
  }
  return {validCategory,categories,rankingBoards,catalogPage,rankingPage,reset};
}
module.exports = { createAppCatalogClient };


};
__factories["detail-client"]=function(module,exports,host,moduleLoad){
// SPDX-License-Identifier: GPL-3.0-only
// Official App detail and episode-list endpoint, signed with the upstream V5 protocol.
const VIDEO_DETAIL_API = "https://api5-normal-sinfonlineb.fqnovel.com/novel/player/video_detail/v1/";
const USER_AGENT = "com.phoenix.read/71332 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3; Cronet/TTNetVersion:04657795 2026-01-23 QuicVersion:c67e9834 2025-09-08)";

function appError(message, code) {
  const error = new Error(message);
  error.code = code || "APP_DETAIL";
  return error;
}
function safeId(value) {
  const id=String(value==null?"":value);
  return /^[1-9]\d{0,29}$/.test(id)?id:"";
}
function cover(value) {
  const raw=String(value||"").trim();
  if(!raw) return "";
  try {
    const parsed=host.parseUrl(raw);
    return parsed && (parsed.scheme==="https"||parsed.scheme==="http") && !parsed.userInfo ? parsed.href : "";
  } catch (_) { return ""; }
}
function createAppDetailClient(hostApi, v5, deviceApi) {
  function detail(seriesId, options) {
    const sid=safeId(seriesId);
    if(!sid) throw appError("紅果 App 劇集編號無效","APP_INPUT");
    const identity=deviceApi.registerAnonymousDevice();
    const payload={
      series_id:sid,
      biz_param:{
        caller_scene:"single_col",detail_page_version:0,from_video_id:"",
        need_all_video_definition:false,need_mp4_align:false,source:4,video_id_type:1
      }
    };
    const body=hostApi.gzip(hostApi.utf8Encode(JSON.stringify(payload)));
    const profile={
      aid:"8662",app_name:"novelread",version_code:"74532",version_name:"7.4.5.32",
      update_version_code:"74532",manifest_version_code:"74532",os:"android",ssmix:"a",
      channel:"update_64",device_platform:"android",device_type:"25053RT47C",device_brand:"Redmi",
      os_version:"16",os_api:"36",ac:"wifi",language:"zh",host_abi:"arm64-v8a",
      iid:identity.iid,cdid:identity.cdid,device_id:identity.device_id
    };
    const signed=v5.signPlaybackV5({base:VIDEO_DETAIL_API,values:profile,body,field21:312});
    const response=hostApi.fetch({
      method:"POST",url:signed.url,
      headers:{
        ...signed.headers,"User-Agent":USER_AGENT,Accept:"application/json",
        "Content-Type":"application/json; charset=utf-8","Content-Encoding":"gzip"
      },
      body,timeoutMs:9000,limit:8*1024*1024,followRedirects:false
    });
    if(!response||response.blocked||response.oversized) throw appError("App 詳情請求遭封鎖或超過大小限制","APP_BLOCKED");
    if(Number(response.status)!==200) throw appError("App 詳情請求失敗（HTTP "+Number(response.status||0)+"）","APP_HTTP");
    let parsed;
    try {
      const raw=String(response.body||"");
      parsed=JSON.parse(typeof hostApi.preserveIntegers==="function"
        ? hostApi.preserveIntegers(raw) : raw);
    } catch (_) { throw appError("App 詳情返回格式無效","APP_SCHEMA"); }
    if(Number(parsed.code)!==0) throw appError("App 詳情接口拒絕請求","APP_BUSINESS");
    const data=parsed.data&&parsed.data.video_data;
    if(!data||String(data.series_id||"")!==sid) throw appError("App 詳情返回的劇集與請求不一致","APP_ID_MISMATCH");
    const rows=Array.isArray(data.video_list)?data.video_list:[];
    if(!rows.length) throw appError("App 詳情分集列表為空","APP_EMPTY");
    const total=Number(data.episode_cnt)||rows.length;
    const seen=Object.create(null);
    const title=String(data.series_title||"未命名短劇").trim();
    const poster=cover(data.series_cover||data.cover_url);
    const drama={
      id:hostApi.dramaId(sid),source:hostApi.source,sourceId:sid,
      title,name:title,desc:String(data.series_intro||""),intro:String(data.series_intro||""),
      cover:poster,totalEpisode:total,episodeCount:total,
      releaseStatus:"unknown",url:"https://hongguoduanju.com/detail?series_id="+sid
    };
    const chapters=rows.map((item,index)=>{
      const vid=safeId(item&&item.vid);
      if(!vid||(item.series_id!=null&&String(item.series_id)!==sid)||seen[vid]) {
        throw appError("App 詳情分集資料異常或重複","APP_EPISODE_SCHEMA");
      }
      seen[vid]=true;
      const current=Number(item.vid_index)>0?Number(item.vid_index):index+1;
      return {
        id:hostApi.chapterId(sid,vid),source:hostApi.source,
        title:String(item.title||("第 "+current+" 集")),
        currentEpisode:current,pageUrl:"https://hongguoduanju.com/player/"+sid+"/"+vid,
        referer:"https://hongguoduanju.com/player/"+sid,
        vip:item.disable_play===true
      };
    }).sort((a,b)=>a.currentEpisode-b.currentEpisode);
    if(chapters.length!==rows.length||total>chapters.length) throw appError("App 詳情集數不完整","APP_EPISODE_INCOMPLETE");
    return {drama,chapters};
  }
  return {detail};
}
module.exports={createAppDetailClient};


};
__factories["playback-v5"]=function(module,exports,host,moduleLoad){
// SPDX-License-Identifier: GPL-3.0-only
// Port of N3urda/hongguoTV 18c37c2afd0567520135abcae312352542f09083:
// Signer.kt, AesV3.kt, V5Constants.kt; originally drpys 22261ad (GPL-3.0).
// Public wire constants, no captured sessions, SDK, VM or PolyForm implementation.
'use strict';

const { HGBytes, hostCrypto: crypto } = moduleLoad('./search-signature');
const { sm3 } = moduleLoad('./sm3');
const gunzipSync = data => HGBytes.from(host.gunzip(data));

const PROCESS_NONCE = crypto.randomBytes(18).toString('base64url');
const PROCESS_STARTED = Date.now();
const MAGIC = HGBytes.from('2d4b4fca49750d433fb5ae2c226dcc56', 'hex');
const SIGN_KEY = HGBytes.from('b23c2a470a20d105dc3f8c4438f8272ed46d6c89ffdcdedd5108698d26e9489d', 'hex');
const SBOX = HGBytes.from('53290fe9e51f316f90f74a7e034d367784ab49237cd0135cdc632c322fd3be0e2624a417ecd9151a7ff64f60730a87f9445ec6ada2f865d22b696c4188f24c0df37b75510b939f6bc2fe6883e68bc8c722181ba0bdb08c9871b50c9a16b46eea8eed20ba4b8a14e0fcf1468dbbef05a93e5a9d7dcf06898635c1fd99f5de287a80c594daaab19b6279fbd75070cb52eb2555c456e39e7839853874e2f0013ac0b64742d8ca10e4b79c955de8b843ce4ed464a6a72ed508091c92e7b3eedd1e1dd12afac321618fa3d65f9167c982f43d66a53c6a1997585b346dbf9672ff37cdbc073b2dae11453304df00815476b2a13fccdb30b957a8acafe127400248591238922563e36406d37a24100b7902a028044e218453c2a399199c9d13dc40c55ba67e502273850ebdc1a2e2188b8f2d9e3cb909b8c46a2a9f4a6dd93007eafa65b7b3a881aa908cc74f0ad76bbbb58617c37012ca05a469fd44e62eecf1e4272ce860c0ae5eadf99b20d8f0234174006f3f110d7657d01645d4eff8f71471cbfe1cb2f52648727bf3c9de55153e031b4d61757db63dbf7782eeafe9018a8891362fb14759ac32bab03b349aeb5a377c5156be4c8dfbe13a684bda39cf836697c894545fe0f2491acea9fc6252f4ff1e0fe72bd2df6e67a7f635e5bcc6d1a5dd951d89960887a18eb40c785cdb1f80ed42299333ab98cdd67f316cd54346585dccd759fb722789b08807cc0fda293f7e5e1819bb0353517020b31d3d00374952bea2c421e862040a9ec892a05b266b7a0d0cc316f483b81af39715657ffe32ad8de0c13077646035236ee5363e5f900e9a7cf850a81cd9960b6df73317226f99eaa6fff15cec34acb98246639b918ab2851466a7cdfc4ad1b52c2ae95a58d3734e47ddd5b7560193f644ef9c408b7dee39b4d6aabf4de761e3252d4c7ba3843187745d55e6a5db05d42b45caed43c0c5d0b64bfa9d94a4a9d8f2f0e1a108dcfd288fd2bc1fc7bd675412138169cb09249875ba3b68cfb11180afae104fc9789571c6dfce02413886796ae21e3c488cc21b9f423a066c2eabf98e2fdeeb5776e4f5d09a515ba58cbbab3e37b09fd4f6d9244df80512e84cd7956be301cf64f1429d58577cc241f3a2c655144f81aaf95a4e108da894b38970561ae9002619fbbac91fa922ed202bfc62cb08e0de2a7f3631435f8b47c8a3c563b4db4071ce74c46da6fa696a9e282d1e825d663b93bfd56c48dce1884bb10fccea063929f746443fd830a4232e53da21a1f2d1bdfebc3a02c10a1b8ad31d04fd616590d272ac737e98eb33af60528716bee78ec0ee8699031177277d9cff32542c67caf5f44591681335ae0e178f3409a7803db83892dde5b9b7f0c750e24aef077badd678a09b850b84ec1597e4963cb5e675df1c0d6fb618496ecd76c35c798325590c2fb27a5e', 'hex');
const HASH_TABLE = [0xebb64faf,0x7aadcc2,0xcf3187bf,0xe01138ff,0x6d0bfcff,0x5a30a3be,0xb41ad638,0x34180eb8,0xf233eb6f,0xb1a584cc,0xccc30dc7,0x47d1db51,0xd55653de,0x70a84fa1,0x57473c12,0xf76f0288,0x2c077f0a,0xda0dcad0,0xfbb86f6c,0xfdc4cf00,0x688a020d,0xe676c6a6,0x8cd6338b,0x1a3c8d0e,0xcce8b06b,0x6ad0ed0b,0xa0522717,0xdc71ac83,0x2285db71,0xd5b4dda6,0x736f8650,0x6560306c,0x617ce2a6,0xe423417e,0xa40e143,0x544e4032,0x88dffb2a,0x716c1ae0,0x4c467a88,0x5b23bb3,0xe1d0b866,0xbaa3dcb8,0xae3374d3,0xc3381a50,0x1702f75b,0xfe6da368,0xf0b4cf48,0x4e0ffbb8,0x72aad10d,0x26c53a3d,0xf2bce0f6,0xb4557581,0x4a257fdd,0x8c3182a2,0xab0b3b86,0x3d5dfb14,0x4f103634,0xd37b52d7,0x444eff16,0xeb0a33d1,0x6ca86f6e,0x284ba7,0x8387cfa,0x5fb37586];
const md5 = value => crypto.createHash('md5').update(value).digest();
const random32 = () => crypto.randomBytes(4).readUInt32LE();
const rol32 = (value, count) => ((value << (count & 31)) | (value >>> ((32 - count) & 31))) >>> 0;
const ror32 = (value, count) => rol32(value, -count);
const u64 = value => BigInt.asUintN(64, value);
const ror64 = (value, count) => u64((value >> BigInt(count)) | (value << BigInt(64 - count)));
function le32(value) { const out = HGBytes.alloc(4); out.writeUInt32LE(value >>> 0); return out; }
function xor(a, b) { return HGBytes.from(a.map((value, i) => value ^ b[i])); }
function varint(value) {
  let n = BigInt(value);
  const out = [];
  while (n > 127n) { out.push(Number(n & 127n) | 128); n >>= 7n; }
  out.push(Number(n));
  return HGBytes.from(out);
}
function proto(fields) {
  return HGBytes.concat(fields.map(([tag, value, type]) => {
    if (type === 'sint') {
      const n = BigInt(value);
      return HGBytes.concat([varint(tag * 8), varint(n < 0n ? -n * 2n - 1n : n * 2n)]);
    }
    const bytes = HGBytes.isBuffer(value) ? value : HGBytes.from(value);
    return bytes.length ? HGBytes.concat([varint(tag * 8 + 2), varint(bytes.length), bytes]) : HGBytes.alloc(0);
  }));
}
function getIv(initial, bytes) {
  let value = initial;
  for (let i = 0; i < bytes.length; i++) value = (i & 1) === 0
    ? (value >>> 4) ^ value ^ (value << 6) ^ bytes[i]
    : ~((value >>> 7) ^ value ^ (bytes[i] | (value << 12)));
  return value >>> 0;
}
function branch(query, body, ts) { return getIv(getIv(getIv(0x20230928, query), body), le32(ts)) & 15; }
function sumMd5(bytes) {
  let check = 0x20220420;
  for (let i = 0; i < 12; i++) {
    const temp = (check >>> ((i & 1) === 0 ? 3 : 5)) ^ check;
    check = ((i & 1) === 0 ? bytes[i] ^ (check << 7) : ~(bytes[i] | (check << 11))) ^ temp;
  }
  return ((check | 4) ^ 0x1000000) >>> 0;
}

function hashF13(query, body, ts) {
  if (branch(query, body, ts) !== 12) throw new Error('Unsupported v5 hash branch');
  const seed = 0x9d4a97c2, count = (seed + ts) >>> 0;
  const table = HASH_TABLE.map(value => ror32(value, count + 1));
  const shift = (count + 2) & 7;
  const pad = HGBytes.from([0xfa, 0x45, 0x61, 0xd7].map(value => ((value | (value << 8)) >>> shift) & 255));
  const data = HGBytes.concat([query, body, le32(ts), pad, HGBytes.from('00000000000001a0', 'hex')]);
  const schedule = [];
  for (let i = 0; i < data.length; i += 4) schedule.push(data.readUInt32BE(i));
  for (let i = 0; i < 112; i++) {
    const x = schedule[i + 1], y = schedule[i + 14];
    schedule.push((schedule[i] + schedule[i + 9] + (rol32(x, 14) ^ rol32(x, 25) ^ (x >>> 3))
      + (rol32(y, 13) ^ rol32(y, 15) ^ (y >>> 10))) >>> 0);
  }
  const initial = [0x7aba4fc8, 0x67166507, 0x6403fa00, 0x340f512f, 984304912, 3005047866, 2874125293, 2152413264]
    .map(value => ror32(value, count));
  const state = initial.slice();
  // v5 branch 12 state selection: (1,3,4,0,6,5,2,0,7,7), exactly 96 rounds.
  for (let i = 0; i < 96; i++) {
    const base = seed + i;
    const n1 = ((state[4] ^ state[0]) & state[1]) ^ state[4];
    const n2 = rol32(state[1], 26) ^ rol32(state[1], 21) ^ rol32(state[1], 7);
    const n4 = (schedule[base & 127] + n1 + n2 + table[base & 63] + state[6]) >>> 0;
    const n5 = rol32(state[3], 30) ^ rol32(state[3], 19) ^ rol32(state[3], 10);
    const n6 = (state[3] & state[5]) | ((state[3] | state[5]) & state[2]);
    const old = state[7];
    state.unshift(state.pop());
    state[7] = (n5 + n6 + n4) >>> 0;
    state[0] = (old + n4) >>> 0;
  }
  const output = HGBytes.alloc(32);
  for (let i = 0; i < 8; i++) output.writeUInt32BE((state[i] + initial[i]) >>> 0, i * 4);
  const folded = xor(output.subarray(0, 16), output.subarray(16));
  return HGBytes.concat([folded, le32(sumMd5(folded) | 0x20)]);
}

// Protocol-specific two-round carrier; this is not standard AES.
class CarrierV5 {
  constructor(key, ts) {
    const word = ts & 3;
    this.box = SBOX.subarray(word * 256, (word + 1) * 256);
    this.con = [[2,0,3,1], [1,3,2,0], [3,2,1,0], [2,3,1,0]][word];
    this.order = [
      [0,9,14,15,4,13,2,7,8,1,6,3,12,5,10,11],
      [0,9,14,11,4,13,2,3,8,1,6,15,12,5,10,7],
      [0,9,14,3,4,13,2,15,8,1,6,11,12,5,10,7],
      [0,9,14,15,4,13,2,3,8,1,6,11,12,5,10,7],
    ][word];
    const initial = [0xbbb5de72, 0xd4638d5b, 0x92a5f73b, 0x89f8a1c9][word];
    const expanded = HGBytes.concat([xor(HGBytes.concat(Array.from({ length: 4 }, () => le32(initial))), key), HGBytes.alloc(32)]);
    let rounds = 8;
    for (let i = 4; i < 12; i++) {
      const at = 4 * (i - 1);
      let a = expanded[at], b = expanded[at + 1], c = expanded[at + 2], d = expanded[at + 3];
      if ((i & 3) === 0) {
        const temp = ((initial >> (rounds & 24)) ^ this.box[b]) & 255;
        b = this.box[c]; c = this.box[d]; d = this.box[a]; a = temp;
      }
      rounds += 2;
      expanded[at + 4] = a ^ expanded[at - 12]; expanded[at + 5] = b ^ expanded[at - 11];
      expanded[at + 6] = c ^ expanded[at - 10]; expanded[at + 7] = d ^ expanded[at - 9];
    }
    this.keys = Array.from({ length: 12 }, (_, i) => expanded.subarray(i * 4, i * 4 + 4));
  }
  block(value) {
    let rows = Array.from({ length: 4 }, (_, i) => Array.from(value.subarray(i * 4, i * 4 + 4)));
    const add = offset => {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) rows[i][j] ^= this.keys[offset + i][this.con[j]];
    };
    add(0);
    for (let round = 1; round <= 2; round++) {
      const before = rows.map(row => row.map(value => this.box[value]));
      const flat = this.con.flatMap(i => before[i]);
      rows = Array.from({ length: 4 }, (_, i) => this.order.slice(i * 4, i * 4 + 4).map(at => flat[at]));
      if (round === 1) {
        rows = rows.map(row => this.con.map(at => row[at]));
        const xt = x => ((x << 1) ^ ((x & 128) ? 0x1b : 0)) & 255;
        for (let i = 0; i < 4; i++) {
          const t = rows[0][i] ^ rows[1][i] ^ rows[2][i] ^ rows[3][i], u = rows[0][i];
          rows[0][i] ^= t ^ xt(rows[0][i] ^ rows[1][i]);
          rows[1][i] ^= t ^ xt(rows[1][i] ^ rows[2][i]);
          rows[2][i] ^= t ^ xt(rows[2][i] ^ rows[3][i]);
          rows[3][i] ^= t ^ xt(rows[3][i] ^ u);
        }
      }
      add(round * 4);
    }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) rows[i][j] ^= this.keys[4 + i][j];
    return HGBytes.from(rows.flat());
  }
  encrypt(source, iv) {
    if (source.length < 248) throw new RangeError('V5 carrier requires at least 248 bytes');
    const wire = [6,5,3,4,2,7,1,0], compact = [1,7,3,6,2,0,4,5];
    const plaintext = HGBytes.alloc(32);
    for (let i = 0; i < 31; i++) for (let j = 0; j < 8; j++) {
      plaintext[i] |= ((source[i * 8 + j] >>> wire[j]) & 1) << compact[j];
    }
    plaintext[31] = 1;
    const first = this.block(xor(plaintext.subarray(0, 16), iv));
    const key = HGBytes.concat([first, this.block(xor(plaintext.subarray(16), first))]);
    const output = HGBytes.from(source);
    for (let i = 0; i < 31; i++) for (let j = 0; j < 8; j++) {
      const at = i * 8 + j;
      output[at] = (output[at] & ~(1 << wire[j])) | (((key[i] >>> compact[j]) & 1) << wire[j]);
    }
    return HGBytes.concat([key.subarray(31), output]);
  }
}

function xmxor(data, key) {
  const encoded = HGBytes.alloc(data.length);
  for (let i = 0; i < data.length; i++) {
    const at = (i * 4) & 28, d0 = key[at], d1 = key[at + 1];
    let value = (~((((data[i] << 4) | (data[i] >>> 4)) & 255) + d0)) ^ d1;
    value = (((value & 255) << 3) | ((value & 255) >>> 5)) & 255;
    encoded[data.length - i - 1] = ~(((value + d1) & 255) ^ d0) & 255;
  }
  const last = encoded.at(-1) ^ encoded.at(-2), first = encoded[0];
  encoded[0] = (~last + first) & 255;
  encoded[1] = ((encoded[0] ^ encoded.at(-1) ^ 254) + encoded[1]) & 255;
  encoded[2] = (encoded[2] + ((last - first) ^ (((encoded[1] << 3) | (encoded[1] >>> 5)) & 255) ^ 2)) & 255;
  for (let i = 0; i < encoded.length - 4; i++) {
    const temp = (((encoded[i + 2] << 3) | (encoded[i + 2] >>> 5)) & 255) ^ encoded[i + 1] ^ (i + 3);
    encoded[i + 3] = (~temp + encoded[i + 3]) & 255;
  }
  encoded[encoded.length - 1] ^= encoded.at(-2);
  let sum = 0;
  for (let i = 1; i < encoded.length; i++) sum += encoded[i];
  encoded[0] = ((encoded[0] ^ encoded[1]) + sum) & 255;
  return encoded;
}

function medusa(query, f13, ts, who, field21 = 377) {
  const flags = HGBytes.alloc(8);
  const device = proto([[1,1,'sint'], [2,2,'sint'], [3,'8662'], [4,who.device_id],
    [5,PROCESS_NONCE], [6,'!noperm!'], [12,'Asia/Shanghai,8'], [13,'zh_CN'],
    [22,who.os_version], [25,PROCESS_STARTED,'sint'], [30,who.device_type], [31,'HONOR'],
    [32,who.device_type], [34,'HONOR']]);
  const env = proto([[6,'v04.10.03.04-bugfix'], [8,who.channel], [12,device], [14,who.version_name]]);
  const message = proto([[1,MAGIC], [2,5,'sint'], [3,random32(),'sint'], [4,'8662'], [5,who.device_id],
    [6,'646637794'], [7,who.version_name], [8,'v04.10.03-ml-android'], [9,0x040a0300,'sint'],
    [10,flags], [12,ts,'sint'], [13,f13], [14,query.subarray(0,6)],
    [15,proto([[1,1,'sint'], [2,1,'sint'], [3,1,'sint'], [5,1,'sint']])],
    [17,ts,'sint'], [20,'none'], [21,field21,'sint'], [23,env],
    [24,'{"cmr":16777216,"cmr2":16777216,"un_h":11,"vpn":0,"kd":0,"dyn":"","do":1,"tk":true}']]);
  const nonce = random32(), high = (nonce >>> 16) & 255;
  const hash = sm3(HGBytes.concat([SIGN_KEY, le32(nonce), SIGN_KEY]));
  const seed = le32(~(((high << 11) | (nonce >>> 24)) ^ (high >>> 5) ^ high));
  const transformed = HGBytes.concat([flags, xmxor(message, hash)]).reverse();
  for (let i = 0; i < transformed.length; i++) transformed[i] ^= seed[(~i) & 3];
  const check = 0x18000001 | ((query[0] & 63) << 14) | ((f13[0] & 63) << 8);
  const packed = HGBytes.concat([HGBytes.from([0xca]), le32(random32()), le32(check), transformed,
    HGBytes.from([nonce >>> 16, nonce >>> 24])]);
  const encrypted = new CarrierV5(md5(SIGN_KEY.subarray(0,16)), ts).encrypt(packed, md5(SIGN_KEY.subarray(16)));
  const prefix = HGBytes.concat([le32(5), MAGIC]), time = le32(ts);
  for (let i = 0; i < prefix.length; i++) prefix[i] ^= time[i & 3];
  return HGBytes.concat([prefix, HGBytes.from([nonce, nonce >>> 8, 0, 1]), encrypted]).toString('base64');
}

function helios(ts) {
  const nonce = le32(random32());
  const ascii = HGBytes.from(md5(HGBytes.concat([nonce, HGBytes.from('8662')])).toString('hex'));
  const words = Array.from({ length: 4 }, (_, i) => ascii.readBigUInt64LE(i * 8));
  const table = [words[0]];
  let b0 = words.shift(), b8 = words.shift();
  for (let i = 0; i < 34; i++) {
    let value = u64(ror64(b8, 8) + b0) ^ BigInt(i);
    words.push(value); value = u64(value ^ ror64(b0, 61));
    table.push(value); b0 = value; b8 = words.shift();
  }
  const text = HGBytes.from(`${ts}-646637794-8662`);
  const padding = 16 - text.length % 16;
  const data = HGBytes.concat([text, HGBytes.alloc(padding, padding)]), output = HGBytes.alloc(data.length);
  for (let at = 0; at < data.length; at += 16) {
    let a = data.readBigUInt64LE(at), b = data.readBigUInt64LE(at + 8);
    for (let i = 0; i < 34; i++) { b = u64(table[i] ^ (a + ror64(b, 8))); a = u64(b ^ ror64(a, 61)); }
    output.writeBigUInt64LE(a, at); output.writeBigUInt64LE(b, at + 8);
  }
  return HGBytes.concat([nonce, output]).toString('base64');
}

function plainObject(value) {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null;
}
function encode(value) {
  // Match upstream URLEncoder: spaces are %20, '*' and '~' stay literal.
  return encodeURIComponent(value).replace(/[!'()]/g, ch => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}
function validatedValues(values) {
  if (!plainObject(values) || Object.getOwnPropertySymbols(values).length) throw new TypeError('V5 values must be a plain string record');
  const result = Object.create(null), entries = Object.entries(Object.getOwnPropertyDescriptors(values));
  if (entries.length > 128) throw new RangeError('Too many V5 query fields');
  for (const [key, descriptor] of entries) {
    const value = descriptor.value;
    if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value') || !key || key.length > 128 ||
        typeof value !== 'string' || value.length > 8192 || /[\u0000-\u001f\u007f-\u009f]/.test(key + value)) {
      throw new TypeError('V5 query fields must be bounded strings without control characters or accessors');
    }
    try { encode(key); encode(value); } catch { throw new TypeError('V5 query fields must be valid Unicode'); }
    result[key] = value;
  }
  for (const key of ['device_id', 'iid']) {
    if (!/^[1-9]\d{0,29}$/.test(result[key] || '')) throw new TypeError(`V5 ${key} must be a positive decimal string`);
  }
  for (const key of ['cdid', 'version_name', 'channel', 'os_version', 'device_type']) {
    if (!result[key] || !result[key].trim() || result[key].length > 128) throw new TypeError(`V5 ${key} is required and must be bounded`);
  }
  if (result.aid !== undefined && result.aid !== '8662') throw new TypeError('V5 aid must be 8662');
  return result;
}

function signPlaybackV5(input) {
  if (!plainObject(input)) throw new TypeError('V5 signing options are required');
  const { base, values, body, now = Date.now(), field21 = 377 } = input;
  if (typeof base !== 'string' || base.length > 8192 || /[\s?#]/.test(base)) throw new TypeError('V5 base must be an HTTPS URL without query or fragment');
  let parsed;
  try { parsed = host.parseUrl(base); } catch { throw new TypeError('V5 base must be a valid HTTPS URL'); }
  if (!parsed || parsed.scheme !== 'https' || parsed.userInfo || parsed.port && parsed.port !== '443') {
    throw new TypeError('V5 base must use HTTPS without credentials or a custom port');
  }
  if (!Number.isSafeInteger(now) || now < 0 || Math.floor(now / 1000) > 0x7fffffff) throw new RangeError('V5 now must be nonnegative integer milliseconds within signed timestamp range');
  if (!Number.isInteger(field21) || field21 < 0 || field21 > 0xffff) throw new RangeError('V5 field21 must be an unsigned 16-bit integer');
  const who = validatedValues(values);
  if (body !== null && !HGBytes.isBuffer(body)) throw new TypeError('V5 body must be the original gzip HGBytes');
  const hasBody = body !== null;
  if (hasBody && (body.length < 18 || body.length > 2 * 1024 * 1024 || body[0] !== 0x1f || body[1] !== 0x8b || body[2] !== 8)) {
    throw new TypeError('V5 body must be a bounded gzip HGBytes');
  }
  if (hasBody) try { gunzipSync(body, { maxOutputLength: 2 * 1024 * 1024 }); } catch { throw new TypeError('V5 body must contain valid bounded gzip data'); }
  const ts = Math.floor(now / 1000), bodyHash = hasBody ? md5(body) : md5(HGBytes.alloc(0));
  if (Object.hasOwn(who, 'ts')) who.ts = String(ts);
  for (let offset = 0; offset < 1024; offset++) {
    const ticket = String(now + offset);
    const query = Object.entries({ ...who, _rticket: ticket }).map(([key, value]) => `${encode(key)}=${encode(value)}`).join('&');
    const queryHash = sm3(HGBytes.from(query));
    if (branch(queryHash, bodyHash, ts) !== 12) continue;
    const f13 = hashF13(queryHash, bodyHash, ts);
    return { url: `${parsed.href}?${query}`, headers: {
      'x-khronos': String(ts), 'x-helios': helios(ts), 'x-medusa': medusa(queryHash, f13, ts, who, field21),
      ...(hasBody ? { 'x-ss-stub': bodyHash.toString('hex').toUpperCase() } : {}),
    } };
  }
  throw new Error('Unable to select V5 playback signature branch within 1024 tickets');
}

module.exports = { signPlaybackV5 };


};
__factories["playback-client"]=function(module,exports,host,moduleLoad){
// SPDX-License-Identifier: GPL-3.0-only
// V5-signed App play-model requests and conservative rendition selection.
// This module returns only verified HTTPS URLs from the official CDN allow-list.
const PRELOAD_API="https://reading.snssdk.com/novel/player/multi_video_model/preload/v1";
const MODEL_APIS=[
  "https://api5-normal-sinfonlinea.fqnovel.com/novel/player/video_model/v1/",
  "https://api5-normal-sinfonlinec.fqnovel.com/novel/player/video_model/v1/"
];
const VIDEO_UA="com.phoenix.read/71332 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3; Cronet/TTNetVersion:04657795 2026-01-23 QuicVersion:c67e9834 2025-09-08)";
const KEY_SALT=host.hexDecode("4dd4c2e6b83162090e52b3c7a6733ba41cb2462b829ab58a196b39db57177524f49baf7f08e8d68d26a72e37c1a95a2f1f05a51892aef2949732b62a38aadd58");
const QUALITY=["auto","1080p","720p","480p"];
const CDN=["qznovelvod.com","fqnovelvod.com","douyinvod.com"];

function appError(message,code){const e=new Error(message);e.code=code||"APP_PLAYBACK";return e;}
function join(parts){
  let size=0;
  for(const item of parts) size+=item.length;
  const out=new Uint8Array(size);let offset=0;
  for(const item of parts){out.set(item,offset);offset+=item.length;}
  return out;
}
function validateHttps(raw,domains){
  const parsed=host.parseUrl(String(raw||""));
  if(!parsed||parsed.scheme!=="https"||parsed.userInfo||(parsed.port&&parsed.port!=="443")) return "";
  const domain=String(parsed.hostname||"").toLowerCase();
  return domains.some(base=>domain===base||domain.endsWith("."+base))?parsed.href:"";
}
function parseJson(response,label){
  if(!response||response.blocked||response.oversized) throw appError(label+" 請求遭封鎖或超過大小限制","APP_BLOCKED");
  if(Number(response.status)!==200) {
    const error=appError(label+" 請求失敗（HTTP "+Number(response.status||0)+"）","APP_HTTP");
    error.status=Number(response.status||0);
    throw error;
  }
  try{
    const raw=String(response.body||"");
    return JSON.parse(typeof host.preserveIntegers==="function"?host.preserveIntegers(raw):raw);
  }catch(_){throw appError(label+" 返回格式無效","APP_SCHEMA");}
}
function applyBodyOverrides(base,extra){
  const result=JSON.parse(JSON.stringify(base));
  for(const [path,value] of Object.entries(extra||{})){
    const pieces=path.split(".");
    if(!pieces.length||pieces.some(part=>["__proto__","prototype","constructor"].includes(part))) throw appError("動態播放策略欄位無效","APP_POLICY");
    let node=result;
    for(let i=0;i<pieces.length-1;i++){
      if(!node[pieces[i]]||typeof node[pieces[i]]!=="object"||Array.isArray(node[pieces[i]])) node[pieces[i]]={};
      node=node[pieces[i]];
    }
    node[pieces[pieces.length-1]]=value;
  }
  return result;
}
function buildSigned(route,identity,videoId,contentType,kind,v5){
  const api=kind==="preload"?PRELOAD_API:route.base;
  const profile=kind==="preload"?{
    aid:"8662",app_name:"novelread",version_code:"74532",version_name:"7.4.5.32",
    update_version_code:"74532",manifest_version_code:"74532",os:"android",ssmix:"a",
    channel:"update_64",device_platform:"android",device_type:"25053RT47C",
    device_brand:"Redmi",os_version:"16",os_api:"36",ac:"wifi",language:"zh",
    host_abi:"arm64-v8a",iid:identity.iid,cdid:identity.cdid,device_id:identity.device_id
  }:{
    aid:"8662",app_name:"novelread",version_code:"74332",version_name:"7.4.3.32",
    channel:"vivo_8662_64",device_platform:"android",device_type:"PGT-AN10",os_version:"12",
    update_version_code:"74332",iid:identity.iid,cdid:identity.cdid,device_id:identity.device_id
  };
  const defaults=kind==="preload"?{
    biz_param:{detail_page_version:0,device_level:2,disable_digg_stat:false,disable_video_relate_book:false,
      need_all_video_definition:true,need_mp4_align:false,use_os_player:false,use_server_dns:false,video_platform:1024},
    mixed_video_id_map:{[contentType]:[String(videoId)]},dr_scene:"preload"
  }:{
    biz_param:{detail_page_version:0,device_level:3,disable_digg_stat:false,from_video_id:"",
      need_all_video_definition:true,need_mp4_align:false,source:9,use_os_player:false,use_server_dns:false,video_platform:3},
    content_type:Number(contentType),video_id:String(videoId)
  };
  const body=host.gzip(host.utf8Encode(JSON.stringify(applyBodyOverrides(defaults,route.body))));
  const values={...profile,...(route.values||{})};
  const signed=v5.signPlaybackV5({
    base:route.url||api,values,body,field21:route.field21==null?(kind==="preload"?312:377):Number(route.field21)
  });
  return {
    method:"POST",url:signed.url,body,
    headers:{
      ...signed.headers,
      "User-Agent":route.headers&&route.headers["user-agent"]||VIDEO_UA,
      Accept:route.headers&&route.headers.accept||"application/json",
      "Content-Type":"application/json; charset=utf-8",
      "Content-Encoding":"gzip"
    },
    timeoutMs:10000,limit:2*1024*1024,followRedirects:false
  };
}
function parseResponseModel(payload,vid,contentType){
  const code=Number(payload&& (payload.Code==null?payload.code:payload.Code)||0);
  if(code!==0) throw appError("App 播放模型接口拒絕請求（"+code+"）","APP_BUSINESS");
  const data=payload.data||{};
  const entries=data[contentType]||data.video_model_data||data;
  const entry=entries&&entries[String(vid)];
  const model=entry&&entry.video_model;
  const value=typeof model==="string"?JSON.parse(model):model;
  if(!value||typeof value!=="object"||Array.isArray(value)) throw appError("App 未返回所選集數的播放模型","APP_MODEL_MISSING");
  return value;
}
function decodeSpadeUrl(raw,seed){
  const encoded=String(raw||"");
  let bytes;
  try{bytes=host.base64Decode(encoded);}catch(_){throw appError("App 片源加密地址格式無效","APP_ENCRYPTED_URL");}
  if(bytes.length<20||bytes[0]!==0xa8||bytes[2]!==1||bytes[3]!==0) throw appError("App 片源加密地址標頭無效","APP_ENCRYPTED_URL");
  const count=Math.floor((bytes.length-4)/16)*16;
  if(!count) throw appError("App 片源加密地址長度無效","APP_ENCRYPTED_URL");
  const h1=host.sha512(seed),h2=host.sha512(join([h1,KEY_SALT]));
  let plain=host.aesCbcDecrypt(h2.subarray(0,16),h2.subarray(16,32),bytes.subarray(4,4+count));
  const pad=plain[plain.length-1];
  if(pad>=1&&pad<=16&&pad<=plain.length) plain=plain.subarray(0,plain.length-pad);
  while(plain.length&&plain[plain.length-1]===0) plain=plain.subarray(0,plain.length-1);
  return host.utf8Decode(plain);
}
function deriveContentKey(spade){
  let raw;
  try{raw=host.base64Decode(String(spade).replace(/-/g,"+").replace(/_/g,"/"));}catch(_){throw appError("App 內容金鑰格式無效","APP_KEY");}
  if(raw.length<3) throw appError("App 內容金鑰資料過短","APP_KEY");
  let size=raw.length-(raw[0]^raw[1]^raw[2])+47;
  size=Math.min(size,raw.length-1);
  if(size<33) throw appError("App 內容金鑰長度無效","APP_KEY");
  const work=new Uint8Array(raw.subarray(1,1+size));let a=85,b=246;
  for(let i=0;i<size;i++){
    const old=work[i],previous=(i&1)?a:b;
    if(i&1)a=old;else b=old;
    let bits=i,pop=0;while(bits){pop+=bits&1;bits>>>=1;}
    work[i]=(-21-pop+(previous^old))&255;
  }
  const hex=host.hexEncode(work.subarray(1,33));
  if(!/^[0-9a-f]{32}$/i.test(hex)) throw appError("App 內容金鑰無效","APP_KEY");
  return hex;
}
function parseRenditions(info,vid,quality){
  const rows=[];
  const table=info&&info.video_list&&typeof info.video_list==="object"?info.video_list:{};
  for(const item of Object.values(table)){
    if(!item||!(item.main_url||item.backup_url||Array.isArray(item.backup_url_list))) continue;
    const codec=String(item.codec_type||item.video_meta&&item.video_meta.codec_type||"").toLowerCase();
    const rank=["h264","avc","avc1"].includes(codec)?0:["hevc","h265","hvc1","hev1","bytevc1"].includes(codec)?1:codec==="bytevc2"?2:3;
    const meta=item.video_meta||{};
    const pair=[[item.vwidth,item.vheight],[item.width,item.height],[meta.vwidth,meta.vheight],[meta.width,meta.height]]
      .map(v=>v.map(Number)).find(v=>v.every(n=>Number.isFinite(n)&&n>0))||[0,0];
    const resolution=Math.min(...pair);
    const descriptor=String(item.quality_desc||item.definition||meta.definition||item.height||item.vheight||"");
    const pixels=resolution||Number((descriptor.match(/\d+/)||[])[0]||0);
    if(rank<2) rows.push({item,codec:codec==="bytevc1"?"hevc":codec,rank,width:pair[0],height:pair[1],pixels,descriptor});
  }
  const min=quality==="auto"?0:Number.parseInt(quality,10);
  const available=rows.filter(row=>quality==="auto"||row.width>0&&row.height>0&&row.pixels>=min);
  if(!available.length){
    const bytevc2=rows.some(row=>row.codec==="bytevc2");
    throw appError(bytevc2?"本集只返回 ByteVC2，JSSDK 解碼器不支援":"沒有尺寸可確認且符合所選清晰度的 H.264/HEVC 片源",
      quality==="auto"?"APP_NO_COMPATIBLE_SOURCE":"APP_QUALITY_UNAVAILABLE");
  }
  available.sort((a,b)=>a.rank-b.rank||(quality==="auto"?b.pixels-a.pixels:a.pixels-b.pixels));
  const best=quality==="auto"?available[0]:available[0];
  const sameTier=available.filter(row=>row.pixels===best.pixels&&row.rank<3);
  const variants=[];
  const seen=Object.create(null);
  for(const row of sameTier){
    const spade=row.item.spade_a||row.item.encrypt_info&&row.item.encrypt_info.spade_a;
    const encrypted=row.item.encrypt_info&&row.item.encrypt_info.encrypt!=null?row.item.encrypt_info.encrypt:row.item.encrypt;
    const encryptionRequired=![false,0,"0","false"].includes(encrypted);
    if(encryptionRequired||spade) {
      // The provider must carry the derived key to the native player; it must not silently
      // label a key-bound stream as playable when the key transport is not supported.
      throw appError(spade
        ?"App 片源需要 Spade 內容金鑰；原生播放器金鑰傳遞尚未接通"
        :"App 片源標示需要解密，但沒有提供可驗證金鑰","APP_CONTENT_KEY_UNAVAILABLE");
    }
    const candidates=[row.item.main_url,row.item.backup_url,row.item.backup_url_1,...(Array.isArray(row.item.backup_url_list)?row.item.backup_url_list:[])];
    for(let candidate of candidates){
      if(typeof candidate!=="string"||!candidate) continue;
      if(info.key_seed) {
        const seed=host.base64Decode(String(info.key_seed));
        candidate=decodeSpadeUrl(candidate,seed);
      }
      let url=validateHttps(candidate,CDN);
      if(!url) continue;
      if(seen[url]) continue;seen[url]=true;
      variants.push({url,quality:row.pixels||Number(row.descriptor.match(/\d+/)?.[0]||0),codec:row.codec,
        width:row.width,height:row.height,source:"app",sourceProvider:"official",vid:String(vid),referer:"https://reading.snssdk.com/"});
    }
  }
  if(!variants.length) throw appError("App 播放模型沒有通過網域驗證的有效片源","APP_MEDIA_URL");
  return { ...variants[0], variants };
}
function createAppPlaybackClient(hostApi,v5,deviceApi,sourcePolicy){
  function resolve(videoId,options){
    const vid=String(videoId||"");
    if(!/^[1-9]\d{0,29}$/.test(vid)) throw appError("紅果 App 分集編號無效","APP_INPUT");
    const contentType=["1001","1004"].includes(String(options&&options.contentType))?String(options.contentType):"1004";
    const quality=String(options&&options.quality||"auto");
    if(!QUALITY.includes(quality)) throw appError("清晰度只能選自動、1080p 或 720p","APP_QUALITY");
    const identity=deviceApi.registerAnonymousDevice();
    const defaults=[
      {id:"preload_current",order:10,base:PRELOAD_API,kind:"preload",field21:312},
      ...MODEL_APIS.map((base,index)=>({id:"model_"+index,order:50+index*10,base,kind:"model",field21:377}))
    ];
    const routes=sourcePolicy&&typeof sourcePolicy.applyRoutes==="function"
      ?sourcePolicy.applyRoutes(defaults):defaults;
    let model=null,lastError=null;
    for(const route of routes){
      if(!defaults.some(item=>item.id===route.id)) continue;
      if(route.auth&&route.auth!=="v5") continue;
      const request=buildSigned(route,identity,vid,contentType,route.kind==="preload"?"preload":"model",v5);
      const response=hostApi.fetch(request);
      try{
        const payload=parseJson(response,"App 播放模型");
        model=parseResponseModel(payload,vid,contentType);
        if(model) break;
      }catch(error){
        lastError=error;
        if(error.status===403||error.status===429||error.code==="APP_BLOCKED") throw error;
      }
    }
    if(!model) throw lastError||appError("App 所有官方播放入口均未返回所選集數","APP_MODEL_EMPTY");
    let info=model;
    if(!(info.video_list&&typeof info.video_list==="object")){
      const fallback=String(info.fallback_api||"");
      const fallbackUrl=validateHttps(fallback,["fqnovel.com","snssdk.com"]);
      if(!fallbackUrl) throw appError("App 未返回可驗證的片源模型備援地址","APP_FALLBACK_URL");
      const fallbackResponse=hostApi.fetch({
        method:"GET",url:fallbackUrl,headers:{"User-Agent":VIDEO_UA,Accept:"application/json"},
        timeoutMs:8000,limit:2*1024*1024,followRedirects:false
      });
      const fallbackPayload=parseJson(fallbackResponse,"App 片源備援");
      if([fallbackPayload,fallbackPayload.video_info].some(value=>Number(value&& (value.Code==null?value.code:value.Code)||0)!==0))
        throw appError("App 片源備援未返回有效資料","APP_FALLBACK_RESPONSE");
      info=fallbackPayload.video_info&&fallbackPayload.video_info.data;
    }
    return parseRenditions(info,vid,quality);
  }
  return {resolve};
}
module.exports={createAppPlaybackClient,parseRenditions,deriveContentKey,decodeSpadeUrl};


};
__factories["official-web"]=function(module,exports,host,moduleLoad){
// SPDX-License-Identifier: GPL-3.0-only
// Derived from jackotom/hongguo-drama src/native/catalog.js,
// src/native/hongguo-search.js and website parsing in src/native/hongguo.js.
// Upstream snapshot: 9177ed785b1a258d178b0a3113d3d80700229d96.
// This module only uses public official website pages/endpoints. It does not
// bypass protected playback, login checks, or content encryption.

const SITE = "https://hongguoduanju.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
const CATEGORIES = [
  { id: "real-drama", name: "真人短劇" },
  { id: "comic-drama", name: "漫劇" },
  { id: "comic", name: "漫劇（相容分類）" },
  { id: "ai-drama", name: "AI 短劇" }
];
const VALID_CATEGORIES = ["real-drama", "comic-drama", "comic", "ai-drama"];
const RANKINGS = ["hot-drama", "hot-real-drama", "hot-comic-drama", "hot-ai-drama"];
const SEARCH_LIMIT = 50;
const PAGE_LIMIT = 8 * 1024 * 1024;
const MEDIA_HOSTS = ["fqnovelvod.com", "qznovelvod.com", "douyinvod.com"];

function fail(message) { throw new Error(String(message || "紅果官網來源暫不可用")); }
function text(value) {
  return String(value == null ? "" : value).replace(/<[^>]*>/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}
function safeId(value) {
  const id = String(value == null ? "" : value);
  return /^\d{1,30}$/.test(id) ? id : "";
}
function urlHost(raw) {
  try { return host.parseUrl(String(raw || "")); } catch (_) { return null; }
}
function allowedMediaUrl(raw) {
  const parsed = urlHost(raw);
  if (!parsed || parsed.scheme !== "https" || parsed.userInfo || (parsed.port && parsed.port !== "443")) return "";
  const hostname = String(parsed.hostname || "").toLowerCase();
  if (!MEDIA_HOSTS.some(domain => hostname === domain || hostname.endsWith("." + domain))) return "";
  return parsed.href;
}
function fetchText(address, referer) {
  const parsed = urlHost(address);
  if (!parsed || parsed.scheme !== "https" || parsed.hostname !== "hongguoduanju.com") {
    fail("拒絕存取非紅果官方網站地址");
  }
  const response = host.fetchText({
    url: parsed.href,
    referer: referer || SITE + "/",
    userAgent: UA,
    noCache: true
  });
  if (!response || typeof response.body !== "string" || !response.body) fail("紅果官網未返回網頁內容");
  return response.body;
}
function fetchJson(address, method, body, referer) {
  const parsed = urlHost(address);
  if (!parsed || parsed.scheme !== "https" || parsed.hostname !== "hongguoduanju.com") {
    fail("拒絕存取非紅果官方 API");
  }
  const response = host.fetch({
    method: method || "GET",
    url: parsed.href,
    headers: {
      "User-Agent": UA,
      "Accept": "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9",
      "Referer": referer || SITE + "/",
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    body: body ? JSON.stringify(body) : "",
    timeoutMs: 10000,
    limit: PAGE_LIMIT,
    followRedirects: false
  });
  if (!response || response.blocked || response.oversized) fail("紅果官方 API 回應遭封鎖或超出大小限制");
  if (response.status !== 200) fail("紅果官方 API 請求失敗（HTTP " + response.status + "）");
  try { return JSON.parse(String(response.body || "")); }
  catch (_) { fail("紅果官方 API 返回格式無效"); }
}
function readRouterData(html) {
  const source = String(html || "");
  const match = /(?:window\.)?_ROUTER_DATA\s*=\s*(\{)/.exec(source);
  if (!match) fail("官網頁面未提供目錄資料");
  const start = match.index + match[0].lastIndexOf("{");
  let depth = 0, quoted = false, escaped = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(source.slice(start, i + 1)); }
        catch (_) { fail("官網目錄 JSON 無法解析"); }
      }
    }
  }
  fail("官網目錄 JSON 不完整");
}
function routerData(html, keys) {
  const router = readRouterData(html);
  const loader = router && router.loaderData && typeof router.loaderData === "object" ? router.loaderData : {};
  for (const key of keys) {
    if (loader[key]) return loader[key];
  }
  if (loader.detail_page) return loader.detail_page;
  return null;
}
function cover(value) {
  const raw = String(value || "").trim().replace(/\\u002F/g, "/").replace(/&amp;/g, "&");
  const parsed = urlHost(raw);
  return parsed && (parsed.scheme === "https" || parsed.scheme === "http") && !parsed.userInfo ? parsed.href : "";
}
function mapDrama(row) {
  const id = safeId(row && (row.series_id || row.seriesId));
  const title = text(row && (row.series_name || row.series_title || row.title));
  if (!id || !title) return null;
  const count = Number(row.episode_cnt || (Array.isArray(row.episodeVids) ? row.episodeVids.length : 0)) || 0;
  const tags = Array.isArray(row.tags) ? row.tags.filter(x => typeof x === "string").map(text).filter(Boolean).slice(0, 4) : [];
  const completion = text(row.episode_right_text || "");
  return {
    id: host.dramaId(id), source: host.source, sourceId: id,
    title, name: title, desc: text(row.series_intro || row.video_desc || ""),
    intro: text(row.series_intro || row.video_desc || ""),
    cover: cover(row.series_cover || row.cover || ""),
    totalEpisode: count, episodeCount: count,
    tags, categoryName: tags[0] || "",
    releaseStatus: /^(全\s*\d+\s*集|已完結|完結)$/.test(completion) ? "completed"
      : /連載|更新至\s*\d+\s*集/.test(completion) ? "ongoing" : "unknown",
    url: SITE + "/detail?series_id=" + id
  };
}
function normalizeCategory(category) {
  const id = String(category || "real-drama");
  return VALID_CATEGORIES.indexOf(id) >= 0 ? id : "";
}
function validCategory(category) {
  return normalizeCategory(category) !== "" || category === "";
}
function parsePageItems(html, category, page, sourceUrl) {
  const router = readRouterData(html);
  const loader = router && router.loaderData ? router.loaderData : {};
  let data = null;
  const keys = Object.keys(loader);
  for (let i = 0; i < keys.length; i++) {
    const value = loader[keys[i]];
    if (value && value.categoryRoute && value.categoryRoute.contentType === category) {
      data = value; break;
    }
  }
  if (!data || data.isSuccess === false || !Array.isArray(data.recommendList)) {
    fail("紅果官網分類資料結構已變更");
  }
  const seen = {}, items = [];
  for (const raw of data.recommendList) {
    const item = mapDrama(raw);
    if (!item || seen[item.sourceId]) continue;
    seen[item.sourceId] = true;
    items.push(item);
  }
  const nextPage = Number(data.pagination && data.pagination.pageNum) || page;
  const totalPages = Number(data.pagination && data.pagination.totalPages) || nextPage;
  return { items, hasMore: nextPage < totalPages && page < 50 };
}
function decodeHtml(value) {
  return String(value || "").replace(/&(?:amp|lt|gt|quot|apos|#39|#0?39);/g, entity => {
    const map = {"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'","&#39;":"'","&#039;":"'","&#039;":"'"}; 
    return map[entity] || entity;
  }).replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, code) => String.fromCodePoint(parseInt(code, 16)));
}
function parseRanking(html, category, page) {
  const content = String(html || "");
  let data = null;
  for (const script of content.matchAll(/<script\b([^>]*)>/gi)) {
    if (!/data-fn-name=["']mergeLoaderData["']/.test(script[1])) continue;
    const encoded = /data-fn-args=(?:"([^"]*)"|'([^']*)')/.exec(script[1]);
    if (!encoded) continue;
    try {
      const args = JSON.parse(decodeHtml(encoded[1] == null ? encoded[2] : encoded[1]));
      if (args[0] !== "rank_" + category + "/page" || !Array.isArray(args[1])) continue;
      const contentRow = args[1].find(item => item && item.key === "content" && item.routerDataFnName === "p");
      if (contentRow && contentRow.routerDataFnArgs && contentRow.routerDataFnArgs[0]) {
        data = JSON.parse(contentRow.routerDataFnArgs[0]);
      }
    } catch (_) { /* Use rendered SSR cards if the streamed payload is unavailable. */ }
  }
  const seen = new Set();
  const normalize = item => {
    const id = safeId(item && (item.seriesId || item.series_id));
    const title = text(item && (item.title || item.series_title || item.series_name));
    const rank = Number(item && item.rank);
    if (!id || !title || !Number.isSafeInteger(rank) || rank < 1 || seen.has(id)) return null;
    seen.add(id);
    const drama = {
      id: host.dramaId(id), source: host.source, sourceId: id,
      title, name: title, desc: "", intro: "",
      cover: cover(item.cover || item.series_cover || ""),
      totalEpisode: Array.isArray(item.episodeVids) ? item.episodeVids.length : Number(item.episode_cnt) || 0,
      episodeCount: Array.isArray(item.episodeVids) ? item.episodeVids.length : Number(item.episode_cnt) || 0,
      tags: Array.isArray(item.tags) ? item.tags.filter(tag => typeof tag === "string").map(text).filter(Boolean).slice(0,4) : [],
      sortName: String(rank), url: SITE + "/detail?series_id=" + id
    };
    return { rank, drama, metric: text(item.heatText || item.heat || "") };
  };
  let items = data && data.isSuccess !== false && Array.isArray(data.rankList)
    ? data.rankList.map(normalize).filter(Boolean) : [];
  if (!items.length) {
    for (const match of content.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)) {
      const article = match[1];
      const heading = /<h2\b[^>]*\bid=["']rank-title-(\d+)["'][^>]*>([\s\S]*?)<\/h2>/i.exec(article);
      if (!heading || article.indexOf("/detail?series_id=" + heading[1]) < 0) continue;
      const img = /<img\b[^>]*\bsrc=(?:"([^"]*)"|'([^']*)')/i.exec(article);
      const tagBlock = /<p\b[^>]*class=["'][^"']*pc-categories-[^"']*["'][^>]*>([\s\S]*?)<\/p>/i.exec(article);
      const tags = tagBlock ? Array.from(tagBlock[1].matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/gi), tag => text(tag[1])) : [];
      const plain = text(article);
      const heat = /[\d.,]+\s*[万亿]?\s*热度/.exec(plain);
      const item = normalize({
        seriesId: heading[1], title: decodeHtml(heading[2]),
        rank: /<span\b[^>]*>\s*(\d+)\s*<\/span>/i.exec(article)?.[1],
        heatText: heat ? heat[0] : "", cover: decodeHtml(img && (img[1] || img[2]) || ""), tags
      });
      if (item) items.push(item);
    }
  }
  if (!items.length) fail("紅果官網榜單資料無法識別");
  const nav = /<nav\b[^>]*aria-label=["']榜单分页["'][^>]*>([\s\S]*?)<\/nav>/i.exec(content);
  const pages = [];
  if (nav) {
    for (const link of nav[1].matchAll(/href=["']([^"']+)["']/g)) {
      try {
        const parsed = host.parseUrl(host.resolveUrl(SITE + "/", decodeHtml(link[1])));
        if (parsed.scheme === "https" && parsed.hostname === "hongguoduanju.com" &&
            parsed.path === "/rank/" + category) {
          const query = parsed.query || "";
          const next = /(?:^|&)page=(\d+)/.exec(query);
          pages.push(next ? Number(next[1]) : 1);
        }
      } catch (_) { /* Ignore invalid external pagination links. */ }
    }
  }
  const current = Number(data && data.pagination && data.pagination.pageNum) || page;
  const totalPages = Number(data && data.pagination && data.pagination.totalPages) || Math.max(current, ...pages);
  return { boardId: category, page: current, items, hasMore: current < totalPages,
    totalPages, updatedText: "" };
}
function categories() {
  return CATEGORIES;
}
function rankingPage(board, page) {
  const kind = String(board || "");
  const pg = Number(page);
  if (RANKINGS.indexOf(kind) < 0 || !Number.isInteger(pg) || pg < 1 || pg > 50) fail("紅果官網榜單或頁碼無效");
  const address = SITE + "/rank/" + encodeURIComponent(kind) + (pg > 1 ? "?page=" + pg : "");
  return parseRanking(fetchText(address, SITE + "/"), kind, pg);
}
function catalogPage(page, category) {
  const pg = Number(page);
  if (!Number.isInteger(pg) || pg < 1 || pg > 50) fail("紅果官網頁碼無效");
  const kind = String(category || "real-drama");
  if (RANKINGS.indexOf(kind) >= 0) {
    const rankUrl = SITE + "/rank/" + encodeURIComponent(kind) + (pg > 1 ? "?page=" + pg : "");
    return parseRanking(fetchText(rankUrl, SITE + "/"), kind, pg);
  }
  const selected = normalizeCategory(kind);
  if (!selected) fail("紅果官網分類無效");
  const address = SITE + "/category/" + encodeURIComponent(selected) + (pg > 1 ? "?page=" + pg : "");
  return parsePageItems(fetchText(address, SITE + "/"), selected, pg, address);
}
function normalizeKeyword(value) {
  return String(value == null ? "" : value).trim().normalize("NFKC");
}
function search(page, query) {
  const keyword = normalizeKeyword(query);
  const pg = Number(page);
  if (!keyword || keyword.length > 200 || !Number.isInteger(pg) || pg < 1 || pg > SEARCH_LIMIT) {
    fail("紅果官網搜尋詞或頁碼無效");
  }
  const address = SITE + "/api/search/result?aid=8662&query=" +
    encodeURIComponent(keyword) + "&page=" + String(pg);
  const payload = fetchJson(address, "GET", null, SITE + "/");
  if (!payload || !Array.isArray(payload.searchList)) fail("紅果官網搜尋回應結構已變更");
  const seen = {}, items = [];
  for (const row of payload.searchList) {
    const video = row && row.video_data && Object.keys(row.video_data).length ? row.video_data : row;
    const id = safeId(video && (video.series_id || row.series_id || row.keyword));
    const title = text(video && (video.series_name || video.series_title || row.name || video.title));
    if (!id || !title || seen[id]) continue;
    seen[id] = true;
    items.push({
      id: host.dramaId(id), source: host.source, sourceId: id,
      title, name: title, desc: text(video && video.series_intro || ""),
      intro: text(video && video.series_intro || ""),
      cover: cover(video && (video.series_cover || video.cover) || ""),
      totalEpisode: Number(video && video.episode_cnt) || 0,
      episodeCount: Number(video && video.episode_cnt) || 0,
      url: SITE + "/detail?series_id=" + id
    });
  }
  if (!items.length && payload.searchList.length > 0) fail("紅果官網搜尋欄位無法識別");
  const total = Number(payload.totalCount) || items.length;
  const totalPages = Number(payload.totalPages) || pg;
  return { items, hasMore: payload.hasMore === true && pg < totalPages && pg < SEARCH_LIMIT };
}
function findSeriesDetail(html, id) {
  const data = routerData(html, [
    "player_(series_id)/page",
    "player_(series_id)/(vid)/page"
  ]);
  const detail = data && data.seriesDetail;
  if (!data || data.isSuccess === false || !detail || String(detail.series_id || "") !== id ||
      (data.series_id != null && String(data.series_id) !== id) || !Array.isArray(detail.vid_list)) {
    fail("紅果官網詳情與請求的劇集不一致");
  }
  const vids = detail.vid_list.map(String);
  if (!vids.length || vids.some(x => !safeId(x)) || new Set(vids).size !== vids.length) {
    fail("紅果官網分集清單不完整或含無效集數");
  }
  return { data, detail, vids };
}
function detail(sourceId) {
  const id = safeId(sourceId);
  if (!id) fail("紅果官網劇集 ID 無效");
  const pageUrl = SITE + "/player/" + id;
  const html = fetchText(pageUrl, SITE + "/");
  const parsed = findSeriesDetail(html, id);
  const d = parsed.detail;
  const drama = mapDrama({
    series_id: id, series_name: d.series_name, series_cover: d.series_cover,
    series_intro: d.series_intro, episode_cnt: d.episode_cnt || (d.series_episode_info && d.series_episode_info.episode_cnt)
  });
  if (!drama) fail("紅果官網詳情缺少劇集基本資料");
  const total = Number(d.episode_cnt || (d.series_episode_info && d.series_episode_info.episode_cnt)) || parsed.vids.length;
  const rawAccessible = d.accessible_episode_cnt;
  const accessible = rawAccessible != null && /^\d+$/.test(String(rawAccessible))
    ? Math.min(Number(rawAccessible), parsed.vids.length) : null;
  const chapters = parsed.vids.map((vid, index) => {
    const n = index + 1;
    const url = SITE + "/player/" + id + "/" + vid;
    return {
      id: host.chapterId(id, vid), source: host.source,
      title: "第 " + n + " 集", currentEpisode: n,
      pageUrl: url, referer: pageUrl,
      vip: accessible !== null && n > accessible
    };
  });
  drama.totalEpisode = total;
  return { drama, chapters };
}
function parseVideoObject(html, seriesId, vid) {
  for (const match of String(html).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (!/\btype\s*=\s*["']application\/ld\+json["']/i.test(match[1])) continue;
    let video;
    try { video = JSON.parse(match[2]); } catch (_) { continue; }
    if (!video || video["@type"] !== "VideoObject") continue;
    const playerUrl = urlHost(video.url);
    const mediaAddress = urlHost(String(video.contentUrl || ""));
    const media = allowedMediaUrl(String(video.contentUrl || ""));
    const expected = SITE + "/player/" + seriesId + "/" + vid;
    const exactPlayer = playerUrl && playerUrl.href === expected;
    const canonicalPlayer = playerUrl && playerUrl.href === SITE + "/player/" + seriesId &&
      mediaAddress && mediaAddress.path.indexOf("/video/public/" + vid + "/") === 0;
    if (!playerUrl || playerUrl.scheme !== "https" || playerUrl.hostname !== "hongguoduanju.com" ||
        (!exactPlayer && !canonicalPlayer) || !media) continue;
    if (video["@id"] && video["@id"] !== expected && video["@id"] !== playerUrl.href) continue;
    return media;
  }
  return "";
}
function resolveMedia(task) {
  const chapter = task && task.chapter ? task.chapter : {};
  if (chapter.vip === true) fail("此集未被官網標示為可公開播放，請使用有權限的官方方式觀看");
  const page = String(chapter.pageUrl || "");
  const parsed = urlHost(page);
  if (!parsed || parsed.scheme !== "https" || parsed.hostname !== "hongguoduanju.com") {
    fail("章節缺少有效的紅果官方播放頁地址");
  }
  const match = /^\/player\/(\d{1,30})\/(\d{1,30})$/.exec(parsed.path);
  if (!match) fail("紅果官方播放頁路徑無效");
  const seriesId = match[1], vid = match[2];
  const html = fetchText(page, SITE + "/");
  const data = routerData(html, ["player_(series_id)/(vid)/page"]);
  if (!data || data.isSuccess === false || String(data.series_id || "") !== seriesId ||
      String(data.vid || "") !== vid || String(data.seriesDetail && data.seriesDetail.series_id || "") !== seriesId) {
    fail("紅果官網播放資料與所選劇集／集數不一致");
  }
  if (data.protectedPlayback === true || (data.publicVideoSeo && data.publicVideoSeo.available === false)) {
    fail("此集僅提供預覽或受保護播放；不會嘗試繞過限制");
  }
  const seo = data.publicVideoSeo || {};
  if (seo.available !== true || String(seo.itemId || "") !== vid || String(seo.seriesId || "") !== seriesId) {
    fail("紅果官網未宣告此集可公開播放");
  }
  const direct = parseVideoObject(html, seriesId, vid);
  if (direct) return { url: direct, referer: SITE + "/", quality: 360 };
  const fallback = fetchJson(SITE + "/api/video/protected/fallback-play-info", "POST", { item_id: vid }, SITE + "/");
  if (!fallback || Number(fallback.base_resp && fallback.base_resp.StatusCode || fallback.code || 0) !== 0) {
    fail("紅果官網公開播放備援未授權或不可用");
  }
  const fallbackUrl = allowedMediaUrl(fallback.main_url || "");
  if (!fallbackUrl) fail("紅果官網備援未返回有效公開 MP4 地址");
  const expires = Number(fallback.url_expire || 0);
  if (expires > 0 && expires * (expires < 100000000000 ? 1000 : 1) <= Date.now()) fail("紅果官網播放連結已過期");
  return { url: fallbackUrl, referer: SITE + "/", quality: 360 };
}

module.exports = {
  validCategory,
  categories,
  catalogPage,
  rankingPage,
  search,
  detail,
  resolveMedia
};


};

function __createLoader(runtimeHost){
  const cache=Object.create(null);
  return function moduleLoad(name){
    const id=String(name||"").replace(/^\.\//,"");
    if(cache[id]) return cache[id].exports;
    const factory=__factories[id];
    if(typeof factory!=="function") throw new Error("未找到 Goja 模組相依："+id);
    const module={exports:{}};
    cache[id]=module;
    factory(module,module.exports,runtimeHost,moduleLoad);
    return module.exports;
  };
}
const APP_ID="hongguo-app-dynamic";
const appHost=Object.assign({},host,{
  source:APP_ID,
  dramaId:id=>host.dramaId(String(id)),
  chapterId:(sid,vid)=>host.chapterId(String(sid),String(vid))
});
const webHost=Object.assign({},host,{
  source:"hongguo-official-web",
  dramaId:id=>"hongguo-official-web:"+String(id),
  chapterId:(sid,vid)=>"hongguo-official-web:"+String(sid)+":"+String(vid)
});
const appLoad=__createLoader(appHost);
const webLoad=__createLoader(webHost);
const signer=appLoad("search-signature");
const searchParser=appLoad("search");
const device=appLoad("device");
const appSearch=appLoad("app-client").createAppSearchClient(appHost,signer,searchParser,device);
const appCatalog=appLoad("catalog-client").createAppCatalogClient(appHost,signer);
const appDetail=appLoad("detail-client").createAppDetailClient(appHost,appLoad("playback-v5"),device);
const appPolicy=appLoad("source-pack").createSourcePackService(appHost);
const appPlayback=appLoad("playback-client").createAppPlaybackClient(appHost,appLoad("playback-v5"),device,appPolicy);
const website=webLoad("official-web");

function numericPage(page){
  const value=Number(page);
  if(!Number.isSafeInteger(value)||value<1||value>50) throw new Error("頁碼需為 1 至 50");
  return value;
}
function sourceId(value){
  const raw=String(value==null?"":value);
  const match=/^(?:hongguo-app-dynamic|hongguo-official-web):(.+)$/.exec(raw);
  return match?match[1]:raw;
}
function remapDrama(drama){
  const id=String(drama&&(drama.sourceId||sourceId(drama.id))||"");
  if(!/^\d{1,30}$/.test(id)) throw new Error("短劇 ID 無效");
  return Object.assign({},drama,{id:appHost.dramaId(id),source:APP_ID,sourceId:id});
}
function episodeId(chapter){
  const page=String(chapter&&chapter.pageUrl||"");
  let parsed=null;
  try{parsed=host.parseUrl(page);}catch(_){}
  const match=parsed&&/^\/player\/(\d{1,30})\/(\d{1,30})$/.exec(parsed.path||"");
  if(match) return {seriesId:match[1],videoId:match[2]};
  const parts=String(chapter&&chapter.id||"").split(":");
  if(parts.length>=3) return {seriesId:parts[parts.length-2],videoId:parts[parts.length-1]};
  return null;
}
function remapChapters(chapters,seriesId){
  return (Array.isArray(chapters)?chapters:[]).map(chapter=>{
    const ids=episodeId(chapter);
    if(!ids||ids.seriesId!==String(seriesId)) throw new Error("官網分集與所選劇集不一致");
    return Object.assign({},chapter,{id:appHost.chapterId(seriesId,ids.videoId),source:APP_ID});
  });
}
function webFallbackPage(result){
  const items=(result&&Array.isArray(result.items)?result.items:[]).map(remapDrama);
  return {items,hasMore:!!(result&&result.hasMore),warning:"官網公開內容備援",source:"official-web"};
}
function publicWebDetail(id){
  const result=website.detail(id);
  return {drama:remapDrama(result.drama),chapters:remapChapters(result.chapters,id)};
}
function validCategory(category){
  return appCatalog.validCategory(category)||website.validCategory(category);
}
function categories(force){
  const values=appCatalog.categories();
  return values.length?values:website.categories();
}
function catalogPage(page,category){
  const pg=numericPage(page),selected=String(category||"real-drama");
  const app=appCatalog.catalogPage(pg,selected);
  if(!app.warning||app.unsupported) return app;
  try{return webFallbackPage(website.catalogPage(pg,selected));}
  catch(error){return {items:app.items||[],hasMore:false,warning:String(error&&error.message||app.warning)};}
}
function rankingPage(board,page){
  const pg=numericPage(page);
  try{return appCatalog.rankingPage(board,pg);}
  catch(_){
    const fallback=website.rankingPage(board,pg);
    return {
      boardId:String(board),page:pg,
      items:(fallback.items||[]).map((item,index)=>({
        rank:Number(item.rank)||index+1,drama:remapDrama(item.drama||item),metric:item.metric||""
      })),
      hasMore:fallback.hasMore===true,totalPages:fallback.totalPages||0,
      updatedText:fallback.updatedText||"",fetchedAt:fallback.fetchedAt||new Date().toISOString()
    };
  }
}
function search(page,query){
  const pg=numericPage(page),needle=String(query||"").trim();
  try{return appSearch.search(pg,needle,null);}
  catch(appError){
    try{return webFallbackPage(website.search(pg,needle));}
    catch(webError){throw new Error("App 搜尋失敗："+String(appError.message||appError)+"；官網備援失敗："+String(webError.message||webError));}
  }
}
function suggestions(query){return appSearch.suggest(query).items;}
function detail(id){
  const sid=sourceId(id);
  try{return appDetail.detail(sid);}
  catch(appError){
    try{return publicWebDetail(sid);}
    catch(webError){throw new Error("App 詳情失敗："+String(appError.message||appError)+"；官網詳情備援失敗："+String(webError.message||webError));}
  }
}
function mediaResult(value){
  return {
    url:value.url,referer:value.referer||"",quality:Number(value.quality)||0,
    variants:(value.variants||[]).map(item=>({url:item.url,referer:item.referer||"",quality:Number(item.quality)||0}))
  };
}
function resolveMedia(task){
  const chapter=task&&task.chapter?task.chapter:{};
  if(chapter.vip===true) throw new Error("此集未標示為可公開播放，拒絕繞過限制");
  const ids=episodeId(chapter);
  if(!ids) throw new Error("章節缺少可驗證的官方劇集／分集編號");
  try{
    appPolicy.check({force:false});
    const requested=Number(task&&task.downloadQuality)||0;
    const quality=requested>=1080?"1080p":requested>=720?"720p":requested>=480?"480p":"auto";
    return mediaResult(appPlayback.resolve(ids.videoId,{contentType:"1004",quality}));
  }catch(appError){
    if(["APP_BLOCKED","APP_HTTP"].includes(appError.code)||[403,429].includes(Number(appError.status))) throw appError;
    try{return mediaResult(website.resolveMedia(task));}
    catch(webError){throw new Error("App 播放解析失敗："+String(appError.message||appError)+"；官網公開播放備援失敗："+String(webError.message||webError));}
  }
}
function devices(register){
  if(register===false){
    appSearch.reset();
    appCatalog.reset();
    device.resetAnonymousDevice();
    return false;
  }
  device.registerAnonymousDevice();
  return true;
}
function resetDevice(){return devices(false);}
function sourcePolicyStatus(){return appPolicy.status();}
module.exports={validCategory,categories,catalogPage,rankingPage,search,suggestions,detail,resolveMedia,devices,resetDevice,sourcePolicyStatus};
