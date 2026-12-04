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
