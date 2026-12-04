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
