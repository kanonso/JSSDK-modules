const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const sourcePack = require("../modules/hongguo-app-dynamic/source-pack.js");

const code = fs.readFileSync(path.join(__dirname, "../modules/hongguo-official-web/main.js"), "utf8");

function buildHost(fixtures = {}) {
  const calls = [];
  const host = {
    source: "hongguo-official-web",
    dramaId: id => "hongguo-official-web:" + id,
    chapterId: (sid, vid) => "hongguo-official-web:" + sid + ":" + vid,
    parseUrl(raw) {
      const url = new URL(raw);
      return { scheme:url.protocol.replace(":",""), host:url.host, hostname:url.hostname,
        port:url.port, path:url.pathname, query:url.search.replace(/^\?/,""),
        fragment:url.hash.replace(/^#/,""), userInfo:!!url.username, href:url.href };
    },
    fetchText(request) {
      calls.push({kind:"text",request});
      const key = new URL(request.url).pathname;
      if (!(key in fixtures.pages)) throw new Error("fixture missing: " + key);
      return { body:fixtures.pages[key], url:request.url };
    },
    fetch(request) {
      calls.push({kind:"fetch",request});
      return { status:200, blocked:false, oversized:false,
        body:JSON.stringify(fixtures.json || { searchList:[] }) };
    }
  };
  const module = { exports:{} };
  vm.runInNewContext("(function(module,exports,host){" + code + "\n})", {
    URL, Set, Map, Date, JSON, Math, String, Number, Object, Array, RegExp, Error,
    encodeURIComponent, decodeURIComponent, isNaN, parseInt, parseFloat
  })(module,module.exports,host);
  return { api:module.exports, calls };
}

function html(router, extra) {
  return "<html><head></head><body>" + (extra || "") +
    "<script>window._ROUTER_DATA = " + JSON.stringify(router) + ";</script></body></html>";
}

{
  const {api} = buildHost();
  assert.equal(api.validCategory(""), true);
  assert.equal(api.validCategory("real-drama"), true);
  assert.equal(api.validCategory("comic"), true);
  assert.equal(api.validCategory("fake-category"), false);
  assert.equal(api.categories().length, 4);
}

{
  const router = { loaderData:{ categoryRoute:{ categoryRoute:{contentType:"real-drama"},
    isSuccess:true, recommendList:[
      {series_id:"1234567890123456789",series_name:"測試短劇",series_cover:"https://img.example/cover.jpg",
       episode_cnt:30,tags:["都市","愛情"],episode_right_text:"更新至 20 集"},
      {series_id:"1234567890123456789",series_name:"重複項目"}
    ], pagination:{pageNum:1,totalPages:2} } } };
  const {api} = buildHost({pages:{"/category/real-drama":html(router)}});
  const result = api.catalogPage(1,"real-drama");
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].sourceId,"1234567890123456789");
  assert.equal(result.items[0].releaseStatus,"ongoing");
  assert.equal(result.hasMore,true);
}

{
  const {api} = buildHost({json:{
    searchList:[{video_data:{series_id:"1234567890123456789",series_name:"搜尋短劇",
      series_cover:"https://img.example/s.jpg",episode_cnt:48,series_intro:"描述"}}],
    totalCount:1,totalPages:1,hasMore:false
  }});
  const result=api.search(1,"搜尋短劇");
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].title,"搜尋短劇");
  assert.equal(result.items[0].totalEpisode,48);
}

{
  const sid="1234567890123456789";
  const router={loaderData:{"player_(series_id)/page":{
    isSuccess:true,seriesDetail:{series_id:sid,series_name:"詳情短劇",series_cover:"https://img.example/c.jpg",
      episode_cnt:3,accessible_episode_cnt:1,vid_list:["900001","900002","900003"]}
  }}};
  const {api}=buildHost({pages:{["/player/"+sid]:html(router)}});
  const result=api.detail(sid);
  assert.equal(result.drama.sourceId,sid);
  assert.equal(result.chapters.length,3);
  assert.equal(result.chapters[0].vip,false);
  assert.equal(result.chapters[1].vip,true);
  assert.match(result.chapters[0].pageUrl,/\/player\/1234567890123456789\/900001$/);
}

{
  const sid="1234567890123456789", vid="900001";
  const router={loaderData:{"player_(series_id)/(vid)/page":{
    isSuccess:true,series_id:sid,vid,seriesDetail:{series_id:sid},
    publicVideoSeo:{available:true,itemId:vid,seriesId:sid},protectedPlayback:false
  }}};
  const ld={"@type":"VideoObject",url:"https://hongguoduanju.com/player/"+sid+"/"+vid,
    "@id":"https://hongguoduanju.com/player/"+sid+"/"+vid,
    contentUrl:"https://cdn.fqnovelvod.com/video/public/"+vid+"/360p.mp4"};
  const page=html(router,'<script type="application/ld+json">'+JSON.stringify(ld)+'</script>');
  const {api}=buildHost({pages:{["/player/"+sid+"/"+vid]:page}});
  const result=api.resolveMedia({chapter:{pageUrl:"https://hongguoduanju.com/player/"+sid+"/"+vid}});
  assert.equal(result.quality,360);
  assert.equal(result.url,ld.contentUrl);
}

{
  const {api}=buildHost();
  assert.throws(()=>api.resolveMedia({chapter:{vip:true,pageUrl:"https://hongguoduanju.com/player/123456/900001"}}),
    /未被官網標示為可公開播放/);
}


{
  const sid="1234567890123456789";
  const article='<article><h2 id="rank-title-'+sid+'">排行榜測試劇</h2>'+
    '<span>1</span><a href="/detail?series_id='+sid+'">詳情</a>'+
    '<img src="https://img.example/rank.jpg">'+
    '<p class="pc-categories-tags"><span>都市</span><span>愛情</span></p></article>';
  const {api}=buildHost({pages:{"/rank/hot-drama": "<html><body>"+article+"</body></html>"}});
  const result=api.rankingPage("hot-drama",1);
  assert.equal(result.boardId,"hot-drama");
  assert.equal(result.page,1);
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].rank,1);
  assert.equal(result.items[0].drama.sourceId,sid);
  assert.deepEqual(Array.from(result.items[0].drama.tags),["都市","愛情"]);
}



{
  const fs = require("node:fs");
  const path = require("node:path");
  const sm3Code = fs.readFileSync(path.join(__dirname, "../modules/hongguo-app-dynamic/sm3.js"), "utf8");
  const host = {
    utf8Encode: value => new Uint8Array(Buffer.from(value, "utf8")),
    hexEncode: value => Buffer.from(value).toString("hex")
  };
  const module = { exports:{} };
  vm.runInNewContext("(function(module,exports,host){" + sm3Code + "\n})", {
    Uint8Array, Uint32Array, Number, Math, Error, String, Object, Array, JSON
  })(module,module.exports,host);
  const sm3 = module.exports.sm3;
  assert.equal(host.hexEncode(sm3("abc")),
    "66c7f0f462eeedd9d1f2d46bdc10e4e24167c4875cf2f7a2297da02b8f4ba8e0");
  assert.equal(host.hexEncode(sm3("")),
    "1ab21d8355cfa17f8e61194831e81a8f22bec8c728fefb747ed035eb5082aa2b");
  assert.equal(host.hexEncode(sm3(new Uint8Array([0x61,0x62,0x63]))),
    "66c7f0f462eeedd9d1f2d46bdc10e4e24167c4875cf2f7a2297da02b8f4ba8e0");
}



{
  const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
  const bytesCode = fs.readFileSync(path.join(__dirname, "../modules/hongguo-app-dynamic/bytes.js"), "utf8");
  const host = {
    utf8Encode: value => new Uint8Array(Buffer.from(value, "utf8")),
    hexEncode: value => Buffer.from(value).toString("hex"),
    md5: value => new Uint8Array(crypto.createHash("md5").update(Buffer.from(value)).digest())
  };
  const module = { exports:{} };
  vm.runInNewContext("(function(module,exports,host){" + bytesCode + "\n})", {
    Uint8Array, Uint32Array, ArrayBuffer, Number, Math, Error, TypeError, RangeError,
    String, Object, Array, JSON, encodeURIComponent
  })(module,module.exports,host);
  const api = module.exports;
  const packed = api.concatBytes(api.encodeProtoField(1, 210, "uint"),
    api.encodeProtoField(2, "test_device_id"), api.encodeProtoField(3, new Uint8Array([1,2,3]), "bytes"));
  assert.equal(host.hexEncode(packed), "08d201120e746573745f6465766963655f69641a03010203");
  const word = new Uint8Array(4);
  api.write32BE(word,0,0x89abcdef);
  assert.equal(api.read32BE(word,0),0x89abcdef);
  api.write32LE(word,0,0x89abcdef);
  assert.equal(api.read32LE(word,0),0x89abcdef);
  assert.equal(api.md5Hex("abc"),"900150983cd24fb0d6963f7d28e17f72");
  assert.equal(api.pythonUrlEncode({text:"中文 !*'()~ +&=%"}),
    "text=%E4%B8%AD%E6%96%87%20%21*%27%28%29~%20%2B%26%3D%25");
}



{
  const fs = require("node:fs"), path = require("node:path");
  const source = fs.readFileSync(path.join(__dirname, "../modules/hongguo-app-dynamic/search.js"), "utf8");
  const host = { source:"hongguo-app-dynamic", dramaId:id => "hongguo-app-dynamic:"+id };
  const module = { exports:{} };
  vm.runInNewContext("(function(module,exports,host){" + source + "\n})", {
    Set, Uint8Array, Number, Math, Error, TypeError, RangeError, String, Object, Array, JSON, RegExp
  })(module,module.exports,host);
  const api=module.exports;
  const payload={code:0,search_tabs:[{
    tab_type:11,has_more:true,next_offset:20,search_id:"sid-1",passback:"pb-1",
    data:[
      {book_id:"123",search_high_light:{title:{text:"測試短劇"}},
        video_data:[{series_id:"123",title:"ignored",cover:"https://img.example/a.jpg",episode_cnt:88}]},
      {video_data:[]}
    ]
  }]};
  const parsed=api.parseAppSearchPayload(payload,{page:1});
  assert.equal(parsed.items.length,1);
  assert.equal(parsed.items[0].sourceId,"123");
  assert.equal(parsed.items[0].title,"測試短劇");
  assert.equal(parsed.items[0].totalEpisode,88);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.cursor)),{search_id:"sid-1",passback:"pb-1",next_offset:20});
  const album=api.parseAppSearchPayload({code:0,search_tabs:[{tab_type:11,data:[
    {search_high_light:{title:{text:"創作者合集"}},video_data:[{series_id:"7676321126145854488",content_type:1003,
      album_info:{album_id_str:"7676321126145854488",title:"創作者合集",episode_cnt:20}}]},
    {search_high_light:{title:{text:"正常短劇"}},video_data:[{series_id:"7670427740574600216",content_type:1004,episode_cnt:71}]}
  ]}]});
  assert.deepEqual(Array.from(album.items,x=>[x.title,x.sourceId,x.contentType,x.totalEpisode]),[
    ["創作者合集","7676321126145854488","1003",20],
    ["正常短劇","7670427740574600216","1004",71]
  ]);
  const heic=api.parseAppSearchPayload({code:0,search_tabs:[{tab_type:11,data:[
    {search_high_light:{title:{text:"HEIC 剧"}},video_data:[{series_id:"456",cover:"https://img.example/a.heic?x=1"}]}
  ]}]});
  assert.equal(heic.items[0].cover,"");
  assert.throws(()=>api.parseAppSearchPayload({code:7,search_tabs:[]}),/業務錯誤/);
}

console.log("official website and App crypto/search parser tests passed");


function policyTestHost(initialRemote = null) {
  const state = {};
  const requests = [];
  let remoteEnvelope = initialRemote;
  const host = {
    base64Decode(value) { return Uint8Array.from(Buffer.from(value, "base64")); },
    utf8Decode(value) { return Buffer.from(value).toString("utf8"); },
    verifyEd25519(publicKey, message, signature) {
      if (publicKey.length !== 32 || signature.length !== 64) return false;
      const der = Buffer.concat([
        Buffer.from("302a300506032b6570032100", "hex"),
        Buffer.from(publicKey)
      ]);
      const key = crypto.createPublicKey({ key: der, format: "der", type: "spki" });
      return crypto.verify(null, Buffer.from(message), key, Buffer.from(signature));
    },
    parseUrl(value) {
      const url = new URL(value);
      return {
        scheme: url.protocol.replace(":", ""),
        hostname: url.hostname,
        port: url.port,
        query: url.search.replace(/^\?/, ""),
        fragment: url.hash.replace(/^#/, ""),
        userInfo: !!(url.username || url.password),
        href: url.href
      };
    },
    loadState(name) { return state[name] || ""; },
    saveState(name, value) { state[name] = value; },
    exclusive(callback) { return callback(); },
    fetch(request) {
      requests.push(request);
      if (!remoteEnvelope) throw new Error("no remote fixture");
      return {
        status: 200,
        body: JSON.stringify(remoteEnvelope),
        blocked: false,
        oversized: false
      };
    }
  };
  return {
    host, state, requests,
    setRemote(value) { remoteEnvelope = value; }
  };
}

function signedPolicyEnvelope(privateKey, keyId, revision, auth, destination = "https://api5-normal-sinfonlineb.fqnovel.com/novel/player/multi_video_model/player/v1") {
  const payload = {
    format: 2,
    id: "hongguo-playback",
    keyId,
    revision,
    issuedAt: "2026-12-04T08:00:00.000Z",
    policy: {
      routes: [{
        id: "player_b",
        order: 30,
        enabled: true,
        auth,
        url: destination
      }]
    }
  };
  const raw = Buffer.from(sourcePack.canonicalize(payload), "utf8");
  return {
    format: 2,
    keyId,
    payload: raw.toString("base64"),
    signature: crypto.sign(null, raw, privateKey).toString("base64")
  };
}

{
  const officialEnvelope = JSON.parse(fs.readFileSync(
    path.join(__dirname, "../upstream/jackotom-hongguo-drama/source-packs/hongguo-playback.pack.json"),
    "utf8"
  ));
  const {host} = policyTestHost();
  const service = sourcePack.createSourcePackService(host, {
    bundledEnvelope: officialEnvelope,
    now: () => Date.parse("2026-12-04T08:00:00.000Z")
  });
  assert.equal(service.status().revision, 1);
  assert.equal(service.status().source, "embedded");
  const defaults = sourcePack.ROUTE_IDS.map((id, index) => ({
    id, order: 100 + index, enabled: true, auth: "none"
  }));
  const routes = service.applyRoutes(defaults);
  assert.equal(routes[0].id, "preload_current");
  assert.equal(routes[0].order, 10);
  assert.equal(routes.find(route => route.id === "legacy").auth, "player");
  assert.equal(service.route("player_b").auth, "v5");
}

{
  const pair = crypto.generateKeyPairSync("ed25519");
  const publicDer = pair.publicKey.export({ format: "der", type: "spki" });
  const keyring = { test: publicDer.toString("base64") };
  let clock = Date.parse("2026-12-04T08:00:00.000Z");
  const initial = signedPolicyEnvelope(pair.privateKey, "test", 10, "v5");
  const remote = signedPolicyEnvelope(pair.privateKey, "test", 11, "none");
  const fixture = policyTestHost(remote);
  const service = sourcePack.createSourcePackService(fixture.host, {
    keyring, bundledEnvelope: initial, now: () => clock
  });
  const updated = service.check({force:true});
  assert.equal(updated.updated, true);
  assert.equal(service.status().revision, 11);
  assert.equal(service.route("player_b").auth, "none");
  assert.equal(service.status().canRollback, true);
  assert.equal(fixture.requests.length, 1);
  assert.equal(fixture.requests[0].followRedirects, false);

  const rolledBack = service.rollback();
  assert.equal(rolledBack.rolledBack, true);
  assert.equal(service.status().revision, 10);
  assert.equal(service.status().suppressedRevision, 11);

  clock += sourcePack.CHECK_INTERVAL_MS + 1000;
  const suppressed = service.check({force:false});
  assert.equal(suppressed.suppressed, true);
  assert.equal(service.status().revision, 10);
  assert.equal(service.status().source, "embedded");

  const invalid = signedPolicyEnvelope(pair.privateKey, "test", 12, "none");
  invalid.signature = invalid.signature.slice(0, -4) + "AAAA";
  fixture.setRemote(invalid);
  clock += sourcePack.CHECK_INTERVAL_MS + 1000;
  const failed = service.check({force:true});
  assert.equal(failed.revision, 10);
  assert.match(failed.error, /策略更新檢查失敗/);
}

{
  const pair = crypto.generateKeyPairSync("ed25519");
  const publicDer = pair.publicKey.export({ format: "der", type: "spki" });
  const keyring = { test: publicDer.toString("base64") };
  const invalid = signedPolicyEnvelope(
    pair.privateKey, "test", 20, "v5", "https://untrusted.example.invalid/player"
  );
  const {host} = policyTestHost();
  assert.throws(() => sourcePack.parsePack(
    invalid, "test", host, keyring, () => Date.parse("2026-12-04T08:00:00.000Z")
  ), /受支援的官方 HTTPS 域名/);
}

console.log("official App dynamic strategy policy-pack tests passed");


{
  const upstreamPath = path.join(__dirname, "../upstream/jackotom-hongguo-drama/src/native/app-source.js");
  const upstream = fs.readFileSync(upstreamPath, "utf8");
  const start = upstream.indexOf("// 6.7 unified release.");
  const split = upstream.indexOf("function parseSearchInteger(", start);
  const signStart = upstream.indexOf("function signedSearchRequest(", split);
  const signEnd = upstream.indexOf("// Catalogue cursors", signStart);
  assert.ok(start >= 0 && split > start && signStart > split && signEnd > signStart);

  const prefix = upstream.slice(start, split);
  const parser = upstream.slice(split, signStart);
  const signer = upstream.slice(signStart, signEnd);
  const extraGorgon = `
function gorgonInput(query, body, timestamp) {
  const sdk = Buffer.alloc(4); sdk.writeUInt32LE(67503104);
  return Buffer.concat([crypto.createHash('md5').update(query).digest().subarray(0,4),
    body ? crypto.createHash('md5').update(body).digest().subarray(0,4) : Buffer.alloc(4),
    Buffer.alloc(4),sdk,Buffer.from([timestamp>>>24,(timestamp>>>16)&255,(timestamp>>>8)&255,timestamp&255])]);
}
`;
  const metadataStart = upstream.indexOf("const metadataDevice =");
  const metadataEnd = upstream.indexOf("function signedAccountRequest(", metadataStart);
  const metadataCode = upstream.slice(metadataStart, metadataEnd);
  const upstreamCode = prefix + parser + signer + metadataCode + extraGorgon +
    "\nmodule.exports = { signedSearchRequest, signedMetadataRequest, branchOf, sm3, xGorgon, helios, rc4Gorgon, gorgonInput, reverseBits };";
  const fixedNow = 1800000000000;
  class FixedDate extends Date { static now() { return fixedNow; } }
  const fixedMath = Object.create(Math);
  fixedMath.random = () => 0.123456789;
  const deterministicCrypto = {
    randomBytes(size) { return Buffer.alloc(size, 0x23); },
    createHash: crypto.createHash.bind(crypto)
  };
  const upstreamModule = { exports:{} };
  const upstreamRequire = name => {
    if (name === "node:crypto") return deterministicCrypto;
    if (name === "node:zlib") return { gzipSync: value => Buffer.from(value) };
    if (name === "node:timers/promises") return { setTimeout: () => Promise.resolve() };
    if (name === "./playback-device" || name === "./sdk-playback") return {};
    if (name === "./source-policy") return { route: () => null };
    if (name === "./playback-signature") return { signPlayer: () => ({}) };
    if (name === "./playback-v5") return { signPlaybackV5: () => ({}) };
    if (name === "./request-signal") return {
      abortError: () => new Error("aborted"), throwIfAborted: () => {},
      boundedSignal: () => ({ signal:null, dispose(){} }), networkFailure: () => null
    };
    if (name === "./sm3") return require("../upstream/jackotom-hongguo-drama/src/native/sm3.js");
    if (name === "./download-quality") return { normalizeDownloadQuality: value => value, meetsDownloadQuality: () => true };
    throw new Error("unexpected upstream require: " + name);
  };
  vm.runInNewContext("(function(require,module,exports){" + upstreamCode +
    "\n})(require,module,module.exports);", {
      require: upstreamRequire, module: upstreamModule, Buffer, BigInt, Date:FixedDate, Math:fixedMath,
      Uint8Array, Uint32Array, ArrayBuffer, DataView, Promise, Map, Set, Object, Array, String, Number,
      RegExp, Error, TypeError, RangeError, JSON
    });

  const signatureCode = fs.readFileSync(path.join(__dirname, "../modules/hongguo-app-dynamic/search-signature.js"), "utf8");
  const portHost = {
    utf8Encode: value => new Uint8Array(Buffer.from(value, "utf8")),
    utf8Decode: value => Buffer.from(value).toString("utf8"),
    hexEncode: value => Buffer.from(value).toString("hex"),
    hexDecode: value => new Uint8Array(Buffer.from(value, "hex")),
    base64Encode: value => Buffer.from(value).toString("base64"),
    base64Decode: value => new Uint8Array(Buffer.from(value, "base64")),
    md5: value => new Uint8Array(crypto.createHash("md5").update(Buffer.from(value)).digest()),
    randomBytes: size => new Uint8Array(Buffer.alloc(size, 0x23))
  };
  const portModule = { exports:{} };
  vm.runInNewContext("(function(module,exports,host){" + signatureCode +
    "\n})(module,module.exports,host);", {
      module:portModule, host:portHost, BigInt, Uint8Array, Uint32Array, ArrayBuffer, DataView,
      Date:FixedDate, Math:fixedMath, Promise, Map, Set, Object, Array, String, Number,
      RegExp, Error, TypeError, RangeError, JSON
    });
  const identity = {
    device_id:"7000000000000000001",
    iid:"7000000000000000002",
    cdid:"00000000-0000-4000-8000-000000000003"
  };
  const args = { keyword:"測試短劇 !*'()", page:1, cursor:null, identity };
  const expected = upstreamModule.exports.signedSearchRequest(args);
  const actual = portModule.exports.signedSearchRequest(args);
  const expectedQuery = new URL(expected.url).search.slice(1);
  const expectedSM3 = upstreamModule.exports.sm3(expectedQuery);
  const actualSM3 = portModule.exports.sm3(expectedQuery);
  assert.equal(Buffer.from(actualSM3).toString("hex"), Buffer.from(expectedSM3).toString("hex"), "App search query SM3 must match upstream");
  assert.equal(portModule.exports.branchOf(expected.url, null, Math.floor(fixedNow / 1000)),
    upstreamModule.exports.branchOf(expected.url, null, Math.floor(fixedNow / 1000)), "App search branch must match upstream");
  const signingRandom = Math.floor(0.123456789 * 65536);
  const signingTime = Math.floor(fixedNow / 1000);
  assert.equal(portModule.exports.md5Hex(expectedQuery),
    crypto.createHash("md5").update(expectedQuery).digest("hex"), "Host MD5 string hashing must match Node UTF-8");
  assert.equal(Buffer.from(portHost.utf8Encode(expectedQuery)).toString("hex"),
    Buffer.from(expectedQuery, "utf8").toString("hex"), "Host UTF-8 input bytes must match Node");
  const expectedInput = upstreamModule.exports.gorgonInput(expectedQuery, null, signingTime);
  const actualInput = portModule.exports.gorgonInput(expectedQuery, null, signingTime);
  assert.equal(Buffer.from(actualInput).toString("hex"), Buffer.from(expectedInput).toString("hex"), "x-Gorgon input bytes must match");
  const gorgonKey = [0x4a,0x40,0x16,(signingRandom>>8)&255,0x47,0x6c,0x01,signingRandom&255];
  const expectedRC4 = upstreamModule.exports.rc4Gorgon([...expectedInput], gorgonKey);
  const actualRC4 = portModule.exports.rc4Gorgon([...actualInput], gorgonKey);
  assert.equal(Buffer.from(actualRC4).toString("hex"), Buffer.from(expectedRC4).toString("hex"), "x-Gorgon RC4 stream must match");
  assert.equal(portModule.exports.xGorgon(expectedQuery, null, signingTime, signingRandom),
    upstreamModule.exports.xGorgon(expectedQuery, null, signingTime, signingRandom), "x-Gorgon helper must match upstream");
  assert.equal(portModule.exports.helios(Math.floor(fixedNow / 1000)),
    upstreamModule.exports.helios(Math.floor(fixedNow / 1000)), "Helios helper must match upstream");
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), JSON.parse(JSON.stringify(expected)));
  assert.equal(portModule.exports.branchOf(actual.url, null, Math.floor(fixedNow / 1000)), 0);
  assert.ok(actual.headers["x-gorgon"]);
  assert.ok(actual.headers["x-helios"]);
  assert.ok(actual.headers["x-medusa"]);
  const metadataArgs = {
    apiPath:"/reading/distribution/category/landpage/v/",
    values:{filter_ids:"",limit:"15",offset:"0",client_req_type:"3"},
    payload:{filter_ids:"",req_scene:"default",offset:0,need_selector_panel:true,limit:15,
      select_items:{genre:["short_play"],sort:["hot_score"],category_dim_theme:[]},
      session_id:"",req_type:"default",client_req_type:3}
  };
  const expectedMetadata = upstreamModule.exports.signedMetadataRequest(metadataArgs.apiPath,metadataArgs.values,metadataArgs.payload);
  const actualMetadata = portModule.exports.signedMetadataRequest(metadataArgs.apiPath,metadataArgs.values,metadataArgs.payload);
  assert.equal(actualMetadata.url,expectedMetadata.url,"App metadata URL must match upstream");
  assert.deepEqual(JSON.parse(JSON.stringify(actualMetadata.headers)),JSON.parse(JSON.stringify(expectedMetadata.headers)),"App metadata signature headers must match upstream");
  assert.equal(Buffer.from(actualMetadata.body).toString("hex"),Buffer.from(expectedMetadata.body).toString("hex"),"App metadata JSON body bytes must match upstream");
  console.log("Goja-compatible App search signer matches upstream URL and signature headers");
}


{
  const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
  const zlib = require("node:zlib");
  const load = (relative, host) => {
    const source = fs.readFileSync(path.join(__dirname, relative), "utf8");
    const module = { exports:{} };
    vm.runInNewContext("(function(module,exports,host){" + source + "\n})(module,module.exports,host);", {
      module, host, Uint8Array, Uint32Array, ArrayBuffer, DataView, BigInt, Date, Math,
      Map, Set, Object, Array, String, Number, RegExp, Error, TypeError, RangeError, JSON, encodeURIComponent
    });
    return module.exports;
  };
  const requests = [];
  let randomCounter = 0;
  const host = {
    source:"hongguo-app-dynamic",
    dramaId:id=>"hongguo-app-dynamic:"+id,
    utf8Encode:value=>new Uint8Array(Buffer.from(value,"utf8")),
    utf8Decode:value=>Buffer.from(value).toString("utf8"),
    hexEncode:value=>Buffer.from(value).toString("hex"),
    hexDecode:value=>new Uint8Array(Buffer.from(value,"hex")),
    base64Encode:value=>Buffer.from(value).toString("base64"),
    base64Decode:value=>new Uint8Array(Buffer.from(value,"base64")),
    md5:value=>new Uint8Array(crypto.createHash("md5").update(Buffer.from(value)).digest()),
    sha512:value=>new Uint8Array(crypto.createHash("sha512").update(Buffer.from(value)).digest()),
    randomBytes:size=>new Uint8Array(Buffer.alloc(size,++randomCounter)),
    gzip:value=>new Uint8Array(zlib.gzipSync(Buffer.from(value))),
    aesCbcEncrypt:(key,iv,data)=>{
      const cipher=crypto.createCipheriv("aes-128-cbc",Buffer.from(key),Buffer.from(iv));
      cipher.setAutoPadding(false);
      return new Uint8Array(Buffer.concat([cipher.update(Buffer.from(data)),cipher.final()]));
    },
    fetch(request) {
      requests.push(request);
      if (request.url.startsWith("https://log5-applog-lf.fqnovel.com/")) {
        return {status:200,blocked:false,oversized:false,body:JSON.stringify({
          code:0,device_id_str:"7000000000000000001",install_id_str:"7000000000000000002"
        })};
      }
      return {status:200,blocked:false,oversized:false,body:JSON.stringify({
        code:0,search_tabs:[{tab_type:11,has_more:false,search_id:"search-1",passback:"",next_offset:0,
          data:[{search_high_light:{title:{text:"測試短劇"}},video_data:[{
            series_id:"1234567890123456789",content_type:1004,title:"測試短劇",
            cover:"https://img.example/cover.jpg",episode_cnt:18,series_intro:"測試描述"
          }]}]}]
      })};
    }
  };
  const signer=load("../modules/hongguo-app-dynamic/search-signature.js",host);
  const parser=load("../modules/hongguo-app-dynamic/search.js",host);
  const device=load("../modules/hongguo-app-dynamic/device.js",host);
  const clientModule=load("../modules/hongguo-app-dynamic/app-client.js",host);
  const client=clientModule.createAppSearchClient(host,signer,parser,device);
  const result=client.search(1,"測試短劇",null);
  assert.equal(requests.length,2);
  assert.match(requests[0].url,/log5-applog-lf\.fqnovel\.com\/service\/2\/device_register/);
  assert.equal(requests[0].method,"POST");
  assert.ok(requests[0].body instanceof Uint8Array);
  assert.equal(Object.keys(requests[0].headers).some(key=>/cookie|authorization/i.test(key)),false);
  assert.match(requests[1].url,/api5-normal-sinfonlinea\.fqnovel\.com\/reading\/bookapi\/search\/tab\/v\?/);
  assert.equal(requests[1].method,"GET");
  assert.ok(requests[1].headers["x-gorgon"]);
  assert.ok(requests[1].headers["x-helios"]);
  assert.ok(requests[1].headers["x-medusa"]);
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].sourceId,"1234567890123456789");
  assert.equal(result.items[0].title,"測試短劇");
  assert.equal(client.suggest("測").items[0],"測試短劇");
  assert.equal(client.suggest("測").remote,false);
  assert.equal(client.search(1,"測試短劇",null).items.length,1);
  assert.equal(requests.length,2,"identical searches should use the short in-memory cache");
  client.reset();
  assert.equal(client.suggest("").items.length,0);
  console.log("anonymous App registration and signed search Host flow passed");
}


{
  const fs=require("node:fs"), path=require("node:path"), crypto=require("node:crypto");
  const signerCode=fs.readFileSync(path.join(__dirname,"../modules/hongguo-app-dynamic/search-signature.js"),"utf8");
  const catalogCode=fs.readFileSync(path.join(__dirname,"../modules/hongguo-app-dynamic/catalog-client.js"),"utf8");
  const stored={};
  const requests=[];
  let seq=0;
  const host={
    source:"hongguo-app-dynamic",
    dramaId:id=>"hongguo-app-dynamic:"+id,
    utf8Encode:value=>new Uint8Array(Buffer.from(value,"utf8")),
    utf8Decode:value=>Buffer.from(value).toString("utf8"),
    hexEncode:value=>Buffer.from(value).toString("hex"),
    hexDecode:value=>new Uint8Array(Buffer.from(value,"hex")),
    base64Encode:value=>Buffer.from(value).toString("base64"),
    base64Decode:value=>new Uint8Array(Buffer.from(value,"base64")),
    md5:value=>new Uint8Array(crypto.createHash("md5").update(Buffer.from(value)).digest()),
    randomBytes:size=>new Uint8Array(Buffer.alloc(size,++seq)),
    parseUrl(raw){const u=new URL(raw);return {scheme:u.protocol.slice(0,-1),hostname:u.hostname,port:u.port,userInfo:!!u.username,href:u.href};},
    loadState:key=>stored[key]||"",
    saveState:(key,value)=>{stored[key]=value;},
    loadProcessState:key=>volatile[key]||"",
    saveProcessState:(key,value)=>{if(value)volatile[key]=value;else delete volatile[key];},
    fetch(request){
      requests.push(request);
      if(request.method==="POST") {
        const pageOne={
          code:0,data:{
            video_data:[
              {series_id:"1234567890123456789",content_type:1,title:"App 真人短劇第一頁",
               cover:"https://img.example/app-1.jpg",episode_cnt:24,video_desc:"測試描述",
               sub_title_list:[{content:"都市"},{content:"愛情"}]}
            ],
            selector_rows:[{type:"category_dim_theme",items:[{selector_item_id:"cate_7",show_name:"都市"}]}],
            has_more:true,next_offset:15,session_id:"catalog-session-1"
          }
        };
        const pageTwo={
          code:0,data:{
            video_data:[
              {series_id:"2234567890123456789",content_type:1,title:"App 真人短劇第二頁",
               cover:"https://img.example/app-2.jpg",episode_cnt:12}
            ],
            has_more:false,next_offset:30,session_id:"catalog-session-1"
          }
        };
        const requestBody=JSON.parse(Buffer.from(request.body).toString("utf8"));
        return {status:200,blocked:false,oversized:false,body:JSON.stringify(requestBody.offset===15?pageTwo:pageOne)};
      }
      const rank={
        code:0,data:{
          cell_view:{
            cell_data:[{video_data:[
              {series_id:"3234567890123456789",content_type:1,title:"App 榜單冠軍",cover:"https://img.example/rank.jpg",episode_cnt:30}
            ]}],
            has_more:false,
            cell_selector:{outer_row:{items:[]}}
          }
        }
      };
      return {status:200,blocked:false,oversized:false,body:JSON.stringify(rank)};
    }
  };
  const load=(source)=>{const module={exports:{}};vm.runInNewContext("(function(module,exports,host){"+source+"\n})(module,module.exports,host);",{
    module,host,Uint8Array,Uint32Array,ArrayBuffer,DataView,BigInt,Date,Math,Promise,Map,Set,Object,Array,String,Number,RegExp,Error,TypeError,RangeError,JSON,encodeURIComponent
  });return module.exports;};
  const signer=load(signerCode);
  const client=load(catalogCode).createAppCatalogClient(host,signer);
  assert.deepEqual(client.categories().map(x=>x.id),["real-drama","comic-drama","ai-drama"]);
  assert.equal(client.validCategory("real-drama"),true);
  assert.equal(client.validCategory("fake"),false);
  const page1=client.catalogPage(1,"real-drama");
  assert.equal(page1.items.length,1);
  assert.equal(page1.items[0].sourceId,"1234567890123456789");
  assert.equal(page1.hasMore,true);
  assert.equal(page1.items[0].tags[0],"都市");
  const page2=client.catalogPage(2,"real-drama");
  assert.equal(page2.items[0].sourceId,"2234567890123456789");
  assert.equal(page2.hasMore,false);
  const pageTwoBody=JSON.parse(Buffer.from(requests[1].body).toString("utf8"));
  assert.equal(pageTwoBody.offset,15);
  assert.equal(pageTwoBody.session_id,"catalog-session-1");
  const ranking=client.rankingPage("hot-real-drama",1);
  assert.equal(ranking.items.length,1);
  assert.equal(ranking.items[0].rank,1);
  assert.equal(ranking.items[0].drama.title,"App 榜單冠軍");
  assert.equal(ranking.boardId,"hot-real-drama");
  const unsupported=client.catalogPage(1,"comic");
  assert.equal(unsupported.unsupported,true);
  assert.match(unsupported.warning,/暫不支援影片/);
  assert.equal(requests.every(x=>x.headers && !("Cookie" in x.headers) && !("Authorization" in x.headers)),true);
  console.log("App category pagination and ranking client tests passed");
}


{
  const vm=require("node:vm"), fs=require("node:fs"), path=require("node:path");
  const zlib=require("node:zlib");
  const upstreamV5Path=path.join(__dirname,"../upstream/jackotom-hongguo-drama/src/native/playback-v5.js");
  const f13Dir=path.join(__dirname,"../upstream/jackotom-hongguo-drama/src/native/fixtures/playback-v5-vectors");
  const f13Rows=JSON.parse(fs.readFileSync(path.join(f13Dir,"signing-v5-f13.json"),"utf8"));
  const carrierRows=JSON.parse(fs.readFileSync(path.join(f13Dir,"signing-v5-carrier.json"),"utf8"));
  const fixedNow=1800000000000;
  class FixedDate extends Date { static now(){ return fixedNow; } }
  const host={
    utf8Encode:value=>new Uint8Array(Buffer.from(value,"utf8")),
    utf8Decode:value=>Buffer.from(value).toString("utf8"),
    hexEncode:value=>Buffer.from(value).toString("hex"),
    hexDecode:value=>new Uint8Array(Buffer.from(value,"hex")),
    base64Encode:value=>Buffer.from(value).toString("base64"),
    base64Decode:value=>new Uint8Array(Buffer.from(value,"base64")),
    md5:value=>new Uint8Array(crypto.createHash("md5").update(Buffer.from(value)).digest()),
    randomBytes:size=>new Uint8Array(Buffer.alloc(size,0x80)),
    gunzip:value=>new Uint8Array(zlib.gunzipSync(Buffer.from(value))),
    parseUrl(raw){const u=new URL(raw);return {scheme:u.protocol.slice(0,-1),hostname:u.hostname,port:u.port,userInfo:!!u.username,href:u.href};}
  };
  const sm3Module=require("../modules/hongguo-app-dynamic/sm3.js");
  const signerSource=fs.readFileSync(path.join(__dirname,"../modules/hongguo-app-dynamic/search-signature.js"),"utf8");
  const signerModule={exports:{}};
  vm.runInNewContext("(function(module,exports,host){"+signerSource+"\n})(module,module.exports,host);",{
    module:signerModule,host,Uint8Array,Uint32Array,ArrayBuffer,DataView,BigInt,Date:FixedDate,Math,
    Object,Array,String,Number,RegExp,Error,TypeError,RangeError,JSON,Map,Set,Promise,encodeURIComponent
  });
  const v5Source=fs.readFileSync(path.join(__dirname,"../modules/hongguo-app-dynamic/playback-v5.js"),"utf8");
  const v5Module={exports:{}};
  const localRequire=name=>{
    if(name==="./search-signature") return signerModule.exports;
    if(name==="./sm3") return sm3Module;
    throw new Error("unexpected playback V5 dependency: "+name);
  };
  vm.runInNewContext("(function(module,exports,moduleLoad,host){"+v5Source+"\nmodule.exports.__test={hashF13,CarrierV5,getIv,le32,helios};\n})(module,module.exports,require,host);",{
    module:v5Module,require:localRequire,host,Uint8Array,Uint32Array,ArrayBuffer,DataView,BigInt,
    Date:FixedDate,Math,Object,Array,String,Number,RegExp,Error,TypeError,RangeError,JSON,Map,Set,Promise,
    URL,encodeURIComponent
  });
  const internals=v5Module.exports.__test;
  assert.equal(f13Rows.length,32);
  for(const [index,row] of f13Rows.entries()){
    const actual=internals.hashF13(Buffer.from(row.query,"hex"),Buffer.from(row.body,"hex"),row.ts);
    assert.equal(Buffer.from(actual.subarray(0,16)).toString("hex"),row.digest,"F13 vector "+index);
    assert.equal(actual.length,20);
  }
  assert.equal(carrierRows.length,4);
  for(const [index,row] of carrierRows.entries()){
    const actual=new internals.CarrierV5(Buffer.from(row.key,"hex"),row.ts).encrypt(
      Buffer.from(row.source,"hex"),Buffer.from(row.iv,"hex"));
    assert.equal(Buffer.from(actual).toString("hex"),row.encrypted,"CarrierV5 vector "+index);
  }
  const body=zlib.gzipSync(Buffer.from('{"mixed_video_id_map":{"1004":["123"]},"dr_scene":"player"}'));
  const values={aid:"8662",app_name:"novelread",device_id:"1234567890123456789",
    iid:"2234567890123456789",cdid:"synthetic-device",version_name:"7.4.3.32",
    channel:"vivo_8662_64",os_version:"12",device_type:"PGT-AN10",_rticket:"1",
    text:"中文 !*'()~ +&=%",empty:""};
  const signed=v5Module.exports.signPlaybackV5({
    base:"https://example.test/model",values,body:new Uint8Array(body),now:fixedNow
  });
  const query=signed.url.split("?")[1];
  assert.match(query,/text=%E4%B8%AD%E6%96%87%20%21\*%27\%28\%29~%20%2B%26%3D%25/);
  assert.equal(signed.headers["x-khronos"],"1800000000");
  assert.ok(signed.headers["x-helios"]);
  assert.ok(signed.headers["x-medusa"]);
  assert.ok(signed.headers["x-ss-stub"]);
  assert.deepEqual(Object.keys(signed.headers).sort(),["x-helios","x-khronos","x-medusa","x-ss-stub"]);
  console.log("Goja V5 playback signer passed 32 F13, 4 CarrierV5 and final request vectors");
}


{
  const zlib=require("node:zlib");
  const source=fs.readFileSync(path.join(__dirname,"../modules/hongguo-app-dynamic/detail-client.js"),"utf8");
  const requests=[];
  const identity={device_id:"7000000000000000001",iid:"7000000000000000002",cdid:"00000000-0000-4000-8000-000000000003"};
  const host={
    source:"hongguo-app-dynamic",
    dramaId:id=>"hongguo-app-dynamic:"+id,
    chapterId:(sid,vid)=>"hongguo-app-dynamic:"+sid+":"+vid,
    gzip:value=>new Uint8Array(zlib.gzipSync(Buffer.from(value))),
    utf8Encode:value=>new Uint8Array(Buffer.from(value,"utf8")),
    parseUrl(raw){const u=new URL(raw);return {scheme:u.protocol.slice(0,-1),userInfo:!!u.username,href:u.href};},
    preserveIntegers(raw){return raw.replace(/("(?:series_id|vid)"\s*:\s*)(\d{16,})(?=\s*[,}])/g,'$1"$2"');},
    fetch(request){
      requests.push(request);
      return {status:200,blocked:false,oversized:false,body:JSON.stringify({code:0,data:{video_data:{
        series_id:"1234567890123456789",series_title:"App 詳情測試",series_cover:"https://img.example/series.jpg",
        series_intro:"官方 App 詳情說明",episode_cnt:2,content_type:1004,
        video_list:[
          {vid:"2234567890123456789",vid_index:2,title:"第二集",series_id:"1234567890123456789"},
          {vid:"3234567890123456789",vid_index:1,title:"第一集",series_id:"1234567890123456789",disable_play:false}
        ]
      }}})};
    }
  };
  const module={exports:{}};
  vm.runInNewContext("(function(module,exports,host){"+source+"\n})(module,module.exports,host);",{
    module,host,Uint8Array,ArrayBuffer,DataView,BigInt,Date,Math,URL,Map,Set,Object,Array,String,Number,RegExp,Error,TypeError,RangeError,JSON,Promise
  });
  let registered=0;
  const device={registerAnonymousDevice:()=>{registered++;return identity;}};
  let signedArgs=null;
  const v5={signPlaybackV5(args){
    signedArgs=args;
    return {url:"https://api5-normal-sinfonlineb.fqnovel.com/novel/player/video_detail/v1/?signed=1",
      headers:{"x-khronos":"1800000000","x-helios":"h","x-medusa":"m","x-ss-stub":"s"}};
  }};
  const client=module.exports.createAppDetailClient(host,v5,device);
  const result=client.detail("1234567890123456789");
  assert.equal(registered,1);
  assert.equal(requests.length,1);
  assert.equal(requests[0].method,"POST");
  assert.equal(requests[0].followRedirects,false);
  assert.equal(requests[0].headers["x-medusa"],"m");
  assert.equal("Cookie" in requests[0].headers,false);
  assert.equal(signedArgs.field21,312);
  assert.equal(signedArgs.values.device_id,identity.device_id);
  const uncompressed=zlib.gunzipSync(Buffer.from(signedArgs.body));
  const payload=JSON.parse(uncompressed.toString("utf8"));
  assert.equal(payload.series_id,"1234567890123456789");
  assert.equal(result.drama.title,"App 詳情測試");
  assert.equal(result.chapters.length,2);
  assert.equal(result.chapters[0].currentEpisode,1);
  assert.equal(result.chapters[0].id,"hongguo-app-dynamic:1234567890123456789:3234567890123456789");
  assert.equal(result.chapters[1].pageUrl,"https://hongguoduanju.com/player/1234567890123456789/2234567890123456789");
  console.log("V5-signed App detail and large episode-ID parsing tests passed");
}


{
  const source=fs.readFileSync(path.join(__dirname,"../modules/hongguo-app-dynamic/playback-client.js"),"utf8");
  const calls=[];
  const host={
    utf8Encode:value=>new Uint8Array(Buffer.from(value,"utf8")),
    hexDecode:value=>new Uint8Array(Buffer.from(value,"hex")),
    hexEncode:value=>Buffer.from(value).toString("hex"),
    base64Decode:value=>new Uint8Array(Buffer.from(value,"base64")),
    base64Encode:value=>Buffer.from(value).toString("base64"),
    gzip:value=>new Uint8Array(zlib.gzipSync(Buffer.from(value))),
    sha512:value=>new Uint8Array(crypto.createHash("sha512").update(Buffer.from(value)).digest()),
    aesCbcDecrypt:(key,iv,data)=>{
      const decipher=crypto.createDecipheriv("aes-128-cbc",Buffer.from(key),Buffer.from(iv));
      decipher.setAutoPadding(false);
      return new Uint8Array(Buffer.concat([decipher.update(Buffer.from(data)),decipher.final()]));
    },
    parseUrl(raw){const u=new URL(raw);return {scheme:u.protocol.slice(0,-1),hostname:u.hostname,port:u.port,userInfo:!!u.username,href:u.href};},
    fetch(request){
      calls.push(request);
      const payload={code:0,data:{"1004":{"2234567890123456789":{video_model:{
        video_id:"test-video",video_duration:120,
        video_list:{
          high:{main_url:"https://v1.qznovelvod.com/public/1080.mp4",codec_type:"h264",vwidth:1920,vheight:1080,quality_desc:"1080p",encrypt:false},
          medium:{main_url:"https://v1.qznovelvod.com/public/720.mp4",codec_type:"h264",vwidth:1280,vheight:720,quality_desc:"720p",encrypt:false},
          low:{main_url:"https://v1.qznovelvod.com/public/480.mp4",codec_type:"h264",vwidth:854,vheight:480,quality_desc:"480p",encrypt:false}
        }
      }}}}};
      return {status:200,blocked:false,oversized:false,body:JSON.stringify(payload)};
    }
  };
  const module={exports:{}};
  vm.runInNewContext("(function(module,exports,host){"+source+"\n})(module,module.exports,host);",{
    module,host,Uint8Array,ArrayBuffer,DataView,BigInt,Date,Math,URL,Map,Set,Object,Array,String,Number,RegExp,Error,TypeError,RangeError,JSON,Promise
  });
  const device={registerAnonymousDevice:()=>({device_id:"7000000000000000001",iid:"7000000000000000002",cdid:"00000000-0000-4000-8000-000000000003"})};
  const signer={signPlaybackV5:args=>({url:args.base+"?signed=1",headers:{"x-khronos":"1","x-helios":"h","x-medusa":"m"}})};
  const policy={applyRoutes:routes=>routes};
  const client=module.exports.createAppPlaybackClient(host,signer,device,policy);
  const automatic=client.resolve("2234567890123456789",{contentType:"1004",quality:"auto"});
  assert.equal(automatic.url,"https://v1.qznovelvod.com/public/1080.mp4");
  assert.equal(automatic.quality,1080);
  const requested720=client.resolve("2234567890123456789",{contentType:"1004",quality:"720p"});
  assert.equal(requested720.url,"https://v1.qznovelvod.com/public/720.mp4");
  const requested480=client.resolve("2234567890123456789",{contentType:"1004",quality:"480p"});
  assert.equal(requested480.url,"https://v1.qznovelvod.com/public/480.mp4");
  assert.equal(calls.length,3);
  assert.throws(()=>client.resolve("2234567890123456789",{quality:"4k"}),/清晰度/);
  console.log("App V5 playback model route, CDN validation and 480/720/1080 quality tests passed");
}


{
  const mainSource=fs.readFileSync(path.join(__dirname,"../modules/hongguo-app-dynamic/main.js"),"utf8");
  const stored={},volatile={},calls=[];
  const seriesId="1234567890123456789",episodeId="2234567890123456789";
  let randomCounter=0;
  const host={
    source:"hongguo-app-dynamic",
    dramaId:id=>"hongguo-app-dynamic:"+id,
    chapterId:(sid,vid)=>"hongguo-app-dynamic:"+sid+":"+vid,
    utf8Encode:value=>new Uint8Array(Buffer.from(value,"utf8")),
    utf8Decode:value=>Buffer.from(value).toString("utf8"),
    hexEncode:value=>Buffer.from(value).toString("hex"),
    hexDecode:value=>new Uint8Array(Buffer.from(value,"hex")),
    base64Encode:value=>Buffer.from(value).toString("base64"),
    base64Decode:value=>new Uint8Array(Buffer.from(value,"base64")),
    md5:value=>new Uint8Array(crypto.createHash("md5").update(Buffer.from(value)).digest()),
    sha512:value=>new Uint8Array(crypto.createHash("sha512").update(Buffer.from(value)).digest()),
    randomBytes:size=>new Uint8Array(Buffer.alloc(size,++randomCounter)),
    gzip:value=>new Uint8Array(zlib.gzipSync(Buffer.from(value))),
    gunzip:value=>new Uint8Array(zlib.gunzipSync(Buffer.from(value))),
    aesCbcEncrypt:(key,iv,data)=>{
      const cipher=crypto.createCipheriv("aes-128-cbc",Buffer.from(key),Buffer.from(iv));cipher.setAutoPadding(false);
      return new Uint8Array(Buffer.concat([cipher.update(Buffer.from(data)),cipher.final()]));
    },
    aesCbcDecrypt:(key,iv,data)=>{
      const decipher=crypto.createDecipheriv("aes-128-cbc",Buffer.from(key),Buffer.from(iv));decipher.setAutoPadding(false);
      return new Uint8Array(Buffer.concat([decipher.update(Buffer.from(data)),decipher.final()]));
    },
    preserveIntegers:raw=>raw.replace(/("(?:series_id|vid|device_id|install_id)"\s*:\s*)(\d{16,})(?=\s*[,}])/g,'$1"$2"'),
    parseUrl(raw){const u=new URL(raw);return {scheme:u.protocol.slice(0,-1),host:u.host,hostname:u.hostname,port:u.port,path:u.pathname,query:u.search.replace(/^\?/,""),fragment:u.hash.replace(/^#/,""),userInfo:!!u.username,href:u.href};},
    loadState:key=>stored[key]||"",
    saveState:(key,value)=>{stored[key]=value;},
    verifyEd25519:()=>false,
    exclusive:callback=>callback(),
    fetchText:()=>{throw new Error("website fallback was not expected in App primary path");},
    fetch(request){
      calls.push(request);
      for(const key of Object.keys(request.headers||{})){
        if(["cookie","authorization"].includes(key.toLowerCase())) throw new Error("App request unexpectedly contains account credentials");
      }
      const address=String(request.url||"");
      let payload;
      if(address.includes("log5-applog-lf.fqnovel.com")){
        payload={code:0,device_id_str:"7000000000000000001",install_id_str:"7000000000000000002"};
      }else if(address.includes("/reading/bookapi/search/tab/v")){
        payload={code:0,search_tabs:[{tab_type:11,has_more:false,search_id:"s1",passback:"",next_offset:0,data:[{
          search_high_light:{title:{text:"整合測試短劇"}},
          video_data:[{series_id:seriesId,content_type:1004,title:"整合測試短劇",cover:"https://img.example/cover.jpg",episode_cnt:2,series_intro:"測試"}]
        }]}]};
      }else if(address.includes("/reading/distribution/category/landpage/v/")){
        payload={code:0,data:{video_data:[{series_id:seriesId,content_type:1004,title:"分類測試短劇",content_type:1,cover:"https://img.example/cat.jpg",episode_cnt:2}],has_more:false}};
      }else if(address.includes("/novel/player/video_detail/v1/")){
        payload={code:0,data:{video_data:{series_id:seriesId,series_title:"整合測試短劇",series_cover:"https://img.example/detail.jpg",series_intro:"測試詳情",episode_cnt:2,content_type:1004,video_list:[
          {vid:episodeId,vid_index:1,title:"第一集",series_id:seriesId,disable_play:false},
          {vid:"3234567890123456789",vid_index:2,title:"第二集",series_id:seriesId,disable_play:false}
        ]}}};
      }else if(address.includes("/multi_video_model/preload/v1")||address.includes("/video_model/v1/")){
        payload={code:0,data:{"1004":{[episodeId]:{video_model:{
          video_id:"synthetic-video",video_duration:120,
          video_list:{
            high:{main_url:"https://v1.qznovelvod.com/public/1080.mp4",codec_type:"h264",vwidth:1920,vheight:1080,quality_desc:"1080p",encrypt:false},
            medium:{main_url:"https://v1.qznovelvod.com/public/720.mp4",codec_type:"h264",vwidth:1280,vheight:720,quality_desc:"720p",encrypt:false}
          }
        }}}}};
      }else if(address.includes("source-packs/hongguo-playback.pack.json")){
        return {status:404,blocked:false,oversized:false,body:""};
      }else{
        throw new Error("unexpected App integration URL: "+address);
      }
      return {status:200,blocked:false,oversized:false,body:JSON.stringify(payload)};
    }
  };
  const module={exports:{}};
  vm.runInNewContext("(function(module,exports,host){"+mainSource+"\n})(module,module.exports,host);",{
    module,host,Uint8Array,Uint32Array,ArrayBuffer,DataView,BigInt,Date,Math,URL,Map,Set,Object,Array,String,Number,RegExp,Error,TypeError,RangeError,JSON,Promise,encodeURIComponent
  });
  const api=module.exports;
  assert.equal(api.validCategory("real-drama"),true);
  assert.ok(api.categories().some(item=>item.id==="real-drama"));
  const found=api.search(1,"整合測試短劇");
  assert.equal(found.items[0].sourceId,seriesId);
  assert.ok(api.suggestions("整合").includes("整合測試短劇"));
  const category=api.catalogPage(1,"real-drama");
  assert.equal(category.items[0].sourceId,seriesId);
  const detail=api.detail(seriesId);
  assert.equal(detail.drama.sourceId,seriesId);
  assert.equal(detail.chapters.length,2);
  assert.equal(detail.chapters[0].currentEpisode,1);
  const media=api.resolveMedia({chapter:detail.chapters[0],downloadQuality:720});
  assert.equal(media.url,"https://v1.qznovelvod.com/public/720.mp4");
  assert.equal(media.quality,720);
  const beforeReset=calls.filter(item=>String(item.url).includes("device_register")).length;
  assert.equal(api.devices(false),false);
  assert.equal(api.devices(true),true);
  const afterReset=calls.filter(item=>String(item.url).includes("device_register")).length;
  assert.equal(afterReset,beforeReset+1);
  const repeated=api.search(1,"整合測試短劇");
  assert.equal(repeated.items[0].sourceId,seriesId);

  // A failed App search must stay failed; the official website is a separate
  // provider and must never be called as an implicit fallback.
  let websiteFallbackCalls=0;
  let appPrimaryCalls=0;
  const failureProcessState={};
  const failureHost=Object.assign({},host,{
    loadProcessState:key=>failureProcessState[key]||"",
    saveProcessState:(key,value)=>{failureProcessState[key]=value;},
    fetchText:()=>{websiteFallbackCalls++;throw new Error("WEBSITE_MUST_NOT_BE_CALLED");},
    fetch:()=>{appPrimaryCalls++;throw new Error("APP_PRIMARY_SEARCH_FAILED");}
  });
  const failureModule={exports:{}};
  vm.runInNewContext("(function(module,exports,host){"+mainSource+"\n})(module,module.exports,host);",{
    module:failureModule,host:failureHost,Uint8Array,Uint32Array,ArrayBuffer,DataView,BigInt,
    Date,Math,URL,Map,Set,Object,Array,String,Number,RegExp,Error,TypeError,RangeError,
    JSON,Promise,encodeURIComponent
  });
  assert.throws(
    ()=>failureModule.exports.search(1,"不觸發官網備援的測試詞"),
    /APP_PRIMARY_SEARCH_FAILED/
  );
  assert.equal(appPrimaryCalls,1);
  assert.equal(websiteFallbackCalls,0);
  console.log("Unified Goja App entrypoint passed App-only search/catalog/detail/episode/playback/device-reset flow");
}

{
  const source=fs.readFileSync(path.join(__dirname,"../modules/hongguo-js/main.js"),"utf8");
  const stored={},processState={},calls=[],textCalls=[];
  const seriesId="1234567890123456789",episodeId="2234567890123456789";
  let randomCounter=0;
  const categoryRouter={loaderData:{categoryRoute:{categoryRoute:{contentType:"real-drama"},
    isSuccess:true,recommendList:[{
      series_id:seriesId,series_name:"紅果 JS 分類測試",series_cover:"https://img.example/js-category.jpg",
      episode_cnt:2,tags:["都市"],episode_right_text:"更新至 2 集"
    }],pagination:{pageNum:1,totalPages:1}}}};
  const detailRouter={loaderData:{"player_(series_id)/page":{
    isSuccess:true,seriesDetail:{
      series_id:seriesId,series_name:"紅果 JS 詳情測試",series_cover:"https://img.example/js-detail.jpg",
      series_intro:"公開詳情",episode_cnt:2,accessible_episode_cnt:2,vid_list:[episodeId,"3234567890123456789"]
    }
  }}};
  const playRouter={loaderData:{"player_(series_id)/(vid)/page":{
    isSuccess:true,series_id:seriesId,vid:episodeId,seriesDetail:{series_id:seriesId},
    publicVideoSeo:{available:true,itemId:episodeId,seriesId},protectedPlayback:false
  }}};
  const jsonLd={"@type":"VideoObject",url:"https://hongguoduanju.com/player/"+seriesId+"/"+episodeId,
    "@id":"https://hongguoduanju.com/player/"+seriesId+"/"+episodeId,
    contentUrl:"https://cdn.fqnovelvod.com/video/public/"+episodeId+"/360p.mp4"};
  const pages={
    ["/category/real-drama"]:html(categoryRouter),
    ["/player/"+seriesId]:html(detailRouter),
    ["/player/"+seriesId+"/"+episodeId]:html(playRouter,'<script type="application/ld+json">'+JSON.stringify(jsonLd)+'</script>')
  };
  const host={
    source:"hongguo-js",
    dramaId:id=>"hongguo-js:"+id,
    chapterId:(sid,vid)=>"hongguo-js:"+sid+":"+vid,
    utf8Encode:value=>new Uint8Array(Buffer.from(value,"utf8")),
    utf8Decode:value=>Buffer.from(value).toString("utf8"),
    hexEncode:value=>Buffer.from(value).toString("hex"),
    hexDecode:value=>new Uint8Array(Buffer.from(value,"hex")),
    base64Encode:value=>Buffer.from(value).toString("base64"),
    base64Decode:value=>new Uint8Array(Buffer.from(value,"base64")),
    md5:value=>new Uint8Array(crypto.createHash("md5").update(Buffer.from(value)).digest()),
    sha512:value=>new Uint8Array(crypto.createHash("sha512").update(Buffer.from(value)).digest()),
    randomBytes:size=>new Uint8Array(Buffer.alloc(size,++randomCounter)),
    gzip:value=>new Uint8Array(zlib.gzipSync(Buffer.from(value))),
    gunzip:value=>new Uint8Array(zlib.gunzipSync(Buffer.from(value))),
    aesCbcEncrypt:(key,iv,data)=>{
      const cipher=crypto.createCipheriv("aes-128-cbc",Buffer.from(key),Buffer.from(iv));cipher.setAutoPadding(false);
      return new Uint8Array(Buffer.concat([cipher.update(Buffer.from(data)),cipher.final()]));
    },
    aesCbcDecrypt:(key,iv,data)=>{
      const decipher=crypto.createDecipheriv("aes-128-cbc",Buffer.from(key),Buffer.from(iv));decipher.setAutoPadding(false);
      return new Uint8Array(Buffer.concat([decipher.update(Buffer.from(data)),decipher.final()]));
    },
    preserveIntegers:raw=>raw.replace(/("(?:series_id|vid|device_id|install_id)"\s*:\s*)(\d{16,})(?=\s*[,}])/g,'$1"$2"'),
    parseUrl(raw){const u=new URL(raw);return {scheme:u.protocol.slice(0,-1),host:u.host,hostname:u.hostname,port:u.port,path:u.pathname,query:u.search.replace(/^\?/,""),fragment:u.hash.replace(/^#/,""),userInfo:!!u.username,href:u.href};},
    loadState:key=>stored[key]||"",
    saveState:(key,value)=>{stored[key]=value;},
    loadProcessState:key=>processState[key]||"",
    saveProcessState:(key,value)=>{if(value==="") delete processState[key]; else processState[key]=value;},
    verifyEd25519:()=>false,
    exclusive:callback=>callback(),
    fetchText(request){
      textCalls.push(request);
      const pathname=new URL(request.url).pathname;
      if(!(pathname in pages)) throw new Error("unexpected public website path: "+pathname);
      return {body:pages[pathname],url:request.url};
    },
    fetch(request){
      calls.push(request);
      for(const key of Object.keys(request.headers||{})){
        if(["cookie","authorization"].includes(key.toLowerCase())) throw new Error("account credential unexpectedly included");
      }
      const address=String(request.url||"");
      let payload;
      if(address.includes("log5-applog-lf.fqnovel.com")){
        payload={code:0,device_id_str:"7000000000000000001",install_id_str:"7000000000000000002"};
      }else if(address.includes("/reading/bookapi/search/tab/v")){
        payload={code:0,search_tabs:[{tab_type:11,has_more:false,search_id:"s1",passback:"",next_offset:0,data:[{
          search_high_light:{title:{text:"紅果 JS 搜尋測試"}},
          video_data:[{series_id:seriesId,content_type:1004,title:"紅果 JS 搜尋測試",cover:"https://img.example/js-search.jpg",episode_cnt:2,series_intro:"測試"}]
        }]}]};
      }else{
        throw new Error("unexpected App API path: "+address);
      }
      return {status:200,blocked:false,oversized:false,body:JSON.stringify(payload)};
    }
  };
  const module={exports:{}};
  vm.runInNewContext("(function(module,exports,host){"+source+"\n})(module,module.exports,host);",{
    module,host,Uint8Array,Uint32Array,ArrayBuffer,DataView,BigInt,Date,Math,URL,Map,Set,Object,Array,String,Number,RegExp,Error,TypeError,RangeError,JSON,Promise,encodeURIComponent
  });
  const api=module.exports;
  assert.equal(api.validCategory("real-drama"),true);
  const found=api.search(1,"紅果 JS 搜尋測試");
  assert.equal(found.items[0].source,"hongguo-js");
  assert.equal(found.items[0].id,"hongguo-js:"+seriesId);
  assert.equal(found.items[0].sourceId,seriesId);
  assert.ok(api.suggestions("紅果").includes("紅果 JS 搜尋測試"));
  assert.ok(calls.some(request=>String(request.url).includes("/reading/bookapi/search/tab/v")));
  assert.equal(textCalls.length,0,"search must not silently switch to website search");

  const category=api.catalogPage(1,"real-drama");
  assert.equal(category.items[0].source,"hongguo-js");
  const detail=api.detail(seriesId);
  assert.equal(detail.drama.source,"hongguo-js");
  assert.equal(detail.chapters.length,2);
  const media=api.resolveMedia({chapter:detail.chapters[0]});
  assert.equal(media.url,jsonLd.contentUrl);
  assert.equal(textCalls.length,3);

  const beforeReset=calls.filter(request=>String(request.url).includes("device_register")).length;
  assert.equal(api.devices(false),false);
  assert.equal(api.devices(true),true);
  const afterReset=calls.filter(request=>String(request.url).includes("device_register")).length;
  assert.equal(afterReset,beforeReset+1);

  let websiteFallbackCalls=0, appSearchCalls=0;
  const failedProcessState={};
  const failedHost=Object.assign({},host,{
    loadProcessState:key=>failedProcessState[key]||"",
    saveProcessState:(key,value)=>{if(value==="") delete failedProcessState[key]; else failedProcessState[key]=value;},
    fetchText:()=>{websiteFallbackCalls++;throw new Error("WEBSITE_SEARCH_FALLBACK_FORBIDDEN");},
    fetch(request){
      const address=String(request.url||"");
      if(address.includes("log5-applog-lf.fqnovel.com")){
        return {status:200,blocked:false,oversized:false,body:JSON.stringify({code:0,device_id_str:"7000000000000000003",install_id_str:"7000000000000000004"})};
      }
      if(address.includes("/reading/bookapi/search/tab/v")){
        appSearchCalls++;
        throw new Error("APP_SEARCH_SOURCE_FAILED");
      }
      throw new Error("unexpected request: "+address);
    }
  });
  const failedModule={exports:{}};
  vm.runInNewContext("(function(module,exports,host){"+source+"\n})(module,module.exports,host);",{
    module:failedModule,host:failedHost,Uint8Array,Uint32Array,ArrayBuffer,DataView,BigInt,Date,Math,URL,Map,Set,Object,Array,String,Number,RegExp,Error,TypeError,RangeError,JSON,Promise,encodeURIComponent
  });
  assert.throws(()=>failedModule.exports.search(1,"不切換來源"),/APP_SEARCH_SOURCE_FAILED/);
  assert.equal(appSearchCalls,1);
  assert.equal(websiteFallbackCalls,0);
  console.log("Hongguo JS independent-provider search, public detail/playback and no-search-fallback tests passed");
}
