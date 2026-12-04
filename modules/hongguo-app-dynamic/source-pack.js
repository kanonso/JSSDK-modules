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
