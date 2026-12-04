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
