// SPDX-License-Identifier: GPL-3.0-only
// Byte primitives for the Hongguo App protocol, adapted for JSSDK Goja.
// No Node Buffer/crypto dependencies: all bytes use Uint8Array and host helpers.
function asBytes(value) {
  if (typeof value === "string") return host.utf8Encode(value);
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (Array.isArray(value)) return new Uint8Array(value);
  if (value && value.buffer instanceof ArrayBuffer) return new Uint8Array(value.buffer, value.byteOffset || 0, value.byteLength);
  throw new TypeError("expected UTF-8 text or byte array");
}
function concatBytes() {
  const arrays = Array.prototype.map.call(arguments, asBytes);
  let total = 0;
  for (const array of arrays) total += array.length;
  const output = new Uint8Array(total);
  let offset = 0;
  for (const array of arrays) {
    output.set(array, offset);
    offset += array.length;
  }
  return output;
}
function read32BE(bytes, offset) {
  return (((bytes[offset] << 24) | (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0);
}
function read32LE(bytes, offset) {
  return (((bytes[offset + 3] << 24) | (bytes[offset + 2] << 16) |
    (bytes[offset + 1] << 8) | bytes[offset]) >>> 0);
}
function write32BE(bytes, offset, value) {
  bytes[offset] = value >>> 24;
  bytes[offset + 1] = value >>> 16;
  bytes[offset + 2] = value >>> 8;
  bytes[offset + 3] = value;
}
function write32LE(bytes, offset, value) {
  bytes[offset] = value;
  bytes[offset + 1] = value >>> 8;
  bytes[offset + 2] = value >>> 16;
  bytes[offset + 3] = value >>> 24;
}
function encodeVarint(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError("varint requires a non-negative safe integer");
  const output = [];
  let remaining = value;
  while (remaining > 127) {
    output.push((remaining % 128) | 128);
    remaining = Math.floor(remaining / 128);
  }
  output.push(remaining);
  return new Uint8Array(output);
}
function encodeProtoField(tag, value, type) {
  const kind = type || "string";
  if (value === undefined || value === null || value === "") return new Uint8Array(0);
  if (kind === "bytes" || kind === "string" || kind === "message") {
    const body = kind === "string" ? asBytes(String(value)) : asBytes(value);
    return concatBytes(encodeVarint(tag * 8 + 2), encodeVarint(body.length), body);
  }
  if (kind === "uint" || kind === "sint") {
    if (!Number.isSafeInteger(value)) throw new RangeError("protobuf integer is not safe");
    const encoded = kind === "sint" ? (value < 0 ? -value * 2 - 1 : value * 2) : value;
    return concatBytes(encodeVarint(tag * 8), encodeVarint(encoded));
  }
  throw new TypeError("unsupported protobuf field type: " + kind);
}
function pythonUrlEncode(values) {
  const entries = Object.keys(values).map(key => [key, values[key]]);
  const encode = value => encodeURIComponent(String(value == null ? "" : value))
    .replace(/[!'()]/g, ch => "%" + ch.charCodeAt(0).toString(16).toUpperCase());
  return entries.map(([key,value]) => encode(key) + "=" + encode(value)).join("&");
}
function md5Hex(value) {
  return host.hexEncode(host.md5(asBytes(value)));
}
module.exports = {
  asBytes, concatBytes, read32BE, read32LE, write32BE, write32LE,
  encodeVarint, encodeProtoField, pythonUrlEncode, md5Hex
};
