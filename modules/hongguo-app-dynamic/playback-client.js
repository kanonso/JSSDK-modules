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
