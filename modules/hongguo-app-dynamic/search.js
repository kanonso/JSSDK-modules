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
