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
