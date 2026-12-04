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
