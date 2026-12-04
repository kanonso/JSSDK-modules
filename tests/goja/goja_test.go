package main

import (
	"bytes"
	"compress/gzip"
	"crypto/aes"
	"crypto/cipher"
	"crypto/sha512"
	"crypto/ed25519"
	"errors"
	"crypto/md5"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/url"
	"io"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/dop251/goja"
)

func jsBytes(rt *goja.Runtime, data []byte) goja.Value {
	array := rt.NewArray()
	for i, value := range data {
		_ = array.Set(strconv.Itoa(i), int(value))
	}
	return array
}

func bytesFromJS(rt *goja.Runtime, value goja.Value) []byte {
	object := value.ToObject(rt)
	length := int(object.Get("length").ToInteger())
	output := make([]byte, length)
	for i := range output {
		output[i] = byte(object.Get(strconv.Itoa(i)).ToInteger())
	}
	return output
}

func newHost(rt *goja.Runtime) *goja.Object {
	host := rt.NewObject()
	_ = host.Set("utf8Encode", func(call goja.FunctionCall) goja.Value {
		return jsBytes(rt, []byte(call.Argument(0).String()))
	})
	_ = host.Set("hexEncode", func(value goja.Value) string {
		return hex.EncodeToString(bytesFromJS(rt, value))
	})
	_ = host.Set("source", "hongguo-app-dynamic")
	_ = host.Set("dramaId", func(id string) string { return "hongguo-app-dynamic:" + id })
	_ = host.Set("md5", func(call goja.FunctionCall) goja.Value {
		sum := md5.Sum(bytesFromJS(rt, call.Argument(0)))
		return jsUint8(rt, sum[:])
	})
	return host
}

func loadModule(t *testing.T, rt *goja.Runtime, relativePath string) *goja.Object {
	t.Helper()
	code, err := os.ReadFile(relativePath)
	if err != nil {
		t.Fatal(err)
	}
	module := rt.NewObject()
	exports := rt.NewObject()
	_ = module.Set("exports", exports)
	_ = rt.Set("module", module)
	_ = rt.Set("host", newHost(rt))
	wrapped := "(function(module,exports,host){" + string(code) + "\n})(module,module.exports,host);"
	if _, err := rt.RunString(wrapped); err != nil {
		t.Fatalf("execute %s in Goja: %v", relativePath, err)
	}
	return module.Get("exports").ToObject(rt)
}

func TestAppSM3VectorsInGoja(t *testing.T) {
	rt := goja.New()
	exports := loadModule(t, rt, "../../modules/hongguo-app-dynamic/sm3.js")
	sm3, ok := goja.AssertFunction(exports.Get("sm3"))
	if !ok {
		t.Fatal("SM3 export is missing")
	}
	vectors := []struct {
		input string
		want  string
	}{
		{"", "1ab21d8355cfa17f8e61194831e81a8f22bec8c728fefb747ed035eb5082aa2b"},
		{"abc", "66c7f0f462eeedd9d1f2d46bdc10e4e24167c4875cf2f7a2297da02b8f4ba8e0"},
	}
	for _, vector := range vectors {
		value, err := sm3(goja.Undefined(), rt.ToValue(vector.input))
		if err != nil {
			t.Fatalf("SM3(%q): %v", vector.input, err)
		}
		actual := hex.EncodeToString(bytesFromJS(rt, value))
		if actual != vector.want {
			t.Errorf("SM3(%q) = %s, want %s", vector.input, actual, vector.want)
		}
	}
}

func TestAppBytePrimitivesInGoja(t *testing.T) {
	rt := goja.New()
	loadModule(t, rt, "../../modules/hongguo-app-dynamic/bytes.js")
	var result map[string]any
	script := `
(function(api) {
  const bytes = api.concatBytes(
    api.encodeProtoField(1, 210, "uint"),
    api.encodeProtoField(2, "test_device_id"),
    api.encodeProtoField(3, new Uint8Array([1,2,3]), "bytes")
  );
  const word = new Uint8Array(4);
  api.write32BE(word, 0, 0x89abcdef);
  const be = api.read32BE(word, 0);
  api.write32LE(word, 0, 0x89abcdef);
  const toHex = value => Array.prototype.map.call(value, byte =>
    byte.toString(16).padStart(2, "0")).join("");
  return {
    proto: toHex(bytes),
    bigEndian: be,
    littleEndian: api.read32LE(word, 0),
    md5: toHex(host.md5(api.asBytes("abc"))),
    query: api.pythonUrlEncode({text:"中文 !*'()~ +&=%"})
  };
})(module.exports)
`
	if err := rt.Set("host", newHost(rt)); err != nil {
		t.Fatal(err)
	}
	value, err := rt.RunString(script)
	if err != nil {
		t.Fatal(err)
	}
	if err := rt.ExportTo(value, &result); err != nil {
		t.Fatal(err)
	}
	if result["proto"] != "08d201120e746573745f6465766963655f69641a03010203" {
		t.Errorf("protobuf encoding = %v", result["proto"])
	}
	if result["bigEndian"] != int64(0x89abcdef) && result["bigEndian"] != float64(0x89abcdef) {
		t.Errorf("big endian word = %v", result["bigEndian"])
	}
	if result["littleEndian"] != int64(0x89abcdef) && result["littleEndian"] != float64(0x89abcdef) {
		t.Errorf("little endian word = %v", result["littleEndian"])
	}
	if result["md5"] != "900150983cd24fb0d6963f7d28e17f72" {
		t.Errorf("MD5 = %v", result["md5"])
	}
	if result["query"] != "text=%E4%B8%AD%E6%96%87%20%21*%27%28%29~%20%2B%26%3D%25" {
		t.Errorf("query encoding = %v", result["query"])
	}
}


func TestAppSearchPayloadParserInGoja(t *testing.T) {
	rt := goja.New()
	exports := loadModule(t, rt, "../../modules/hongguo-app-dynamic/search.js")
	parse, ok := goja.AssertFunction(exports.Get("parseAppSearchPayload"))
	if !ok {
		t.Fatal("App search parser export is missing")
	}
	payload, err := rt.RunString(`JSON.parse('{"code":0,"search_tabs":[{"tab_type":11,"has_more":true,"next_offset":20,"search_id":"sid-1","passback":"pb-1","data":[{"search_high_light":{"title":{"text":"測試短劇"}},"video_data":[{"series_id":"1234567890123456789","cover":"https://img.example/a.jpg","episode_cnt":88}]},{"video_data":[]}] }]}')`)
	if err != nil {
		t.Fatal(err)
	}
	result, err := parse(goja.Undefined(), payload, rt.ToValue(map[string]any{"page": 1}))
	if err != nil {
		t.Fatalf("parse App search response: %v", err)
	}
	items := result.ToObject(rt).Get("items").ToObject(rt)
	if items.Get("length").ToInteger() != 1 {
		t.Fatalf("unexpected App search items: %s", items.String())
	}
	first := items.Get("0").ToObject(rt)
	if got := first.Get("title").String(); got != "測試短劇" {
		t.Errorf("App search title = %q", got)
	}
	if got := first.Get("sourceId").String(); got != "1234567890123456789" {
		t.Errorf("App search source ID = %q", got)
	}
	if got := first.Get("totalEpisode").ToInteger(); got != 88 {
		t.Errorf("App search episode count = %d", got)
	}
	if got := first.Get("id").String(); got != "hongguo-app-dynamic:1234567890123456789" {
		t.Errorf("App search drama ID = %q", got)
	}
	cursor := result.ToObject(rt).Get("cursor").ToObject(rt)
	if got := cursor.Get("next_offset").ToInteger(); got != 20 {
		t.Errorf("App search next offset = %d", got)
	}
}


func sourcePackHost(rt *goja.Runtime) *goja.Object {
	host := rt.NewObject()
	state := map[string]string{}
	_ = host.Set("base64Decode", func(encoded string) goja.Value {
		decoded, err := base64.StdEncoding.DecodeString(encoded)
		if err != nil { panic(rt.NewGoError(err)) }
		return jsBytes(rt, decoded)
	})
	_ = host.Set("utf8Decode", func(value goja.Value) string {
		return string(bytesFromJS(rt, value))
	})
	_ = host.Set("verifyEd25519", func(publicKeyValue, messageValue, signatureValue goja.Value) bool {
		publicKey := bytesFromJS(rt, publicKeyValue)
		message := bytesFromJS(rt, messageValue)
		signature := bytesFromJS(rt, signatureValue)
		if len(publicKey) != ed25519.PublicKeySize || len(signature) != ed25519.SignatureSize { return false }
		return ed25519.Verify(ed25519.PublicKey(publicKey), message, signature)
	})
	_ = host.Set("parseUrl", func(address string) (*goja.Object, error) {
		parsed, err := url.Parse(address)
		if err != nil { return nil, err }
		value := rt.NewObject()
		_ = value.Set("scheme", parsed.Scheme)
		_ = value.Set("hostname", parsed.Hostname())
		_ = value.Set("port", parsed.Port())
		_ = value.Set("query", parsed.RawQuery)
		_ = value.Set("fragment", parsed.Fragment)
		_ = value.Set("userInfo", parsed.User != nil)
		_ = value.Set("href", parsed.String())
		return value, nil
	})
	_ = host.Set("loadState", func(key string) string { return state[key] })
	_ = host.Set("saveState", func(key, value string) { state[key] = value })
	_ = host.Set("exclusive", func(callbackValue goja.Value) (goja.Value, error) {
		callback, ok := goja.AssertFunction(callbackValue)
		if !ok { return nil, errors.New("exclusive expects a function") }
		return callback(goja.Undefined())
	})
	_ = host.Set("fetch", func(call goja.FunctionCall) *goja.Object {
		response := rt.NewObject()
		_ = response.Set("status", 404)
		_ = response.Set("body", "")
		_ = response.Set("blocked", false)
		_ = response.Set("oversized", false)
		return response
	})
	return host
}
func TestHongguoSignedPolicyEnvelopeInGoja(t *testing.T) {
	rt := goja.New()
	host := sourcePackHost(rt)
	moduleCode, err := os.ReadFile("../../modules/hongguo-app-dynamic/source-pack.js")
	if err != nil { t.Fatal(err) }
	module := rt.NewObject()
	exports := rt.NewObject()
	_ = module.Set("exports", exports)
	if err := rt.Set("module", module); err != nil { t.Fatal(err) }
	if err := rt.Set("host", host); err != nil { t.Fatal(err) }
	wrapped := "(function(module,exports,host){" + string(moduleCode) + "\n})(module,module.exports,host);"
	if _, err := rt.RunString(wrapped); err != nil {
		t.Fatalf("execute source-pack helper in Goja: %v", err)
	}
	api := module.Get("exports").ToObject(rt)
	createService, ok := goja.AssertFunction(api.Get("createSourcePackService"))
	if !ok { t.Fatal("createSourcePackService export is missing") }

	envelopeRaw, err := os.ReadFile("../../upstream/jackotom-hongguo-drama/source-packs/hongguo-playback.pack.json")
	if err != nil { t.Fatal(err) }
	var envelope map[string]any
	if err := json.Unmarshal(envelopeRaw, &envelope); err != nil { t.Fatal(err) }
	// Call the parser directly first so Goja errors are not hidden by the
	// service's last-known-good fallback handling.
	parsePack, ok := goja.AssertFunction(api.Get("parsePack"))
	if !ok { t.Fatal("parsePack export is missing") }
	nowFunction := rt.ToValue(func() int64 { return 1796371200000 })
	_, parseErr := parsePack(goja.Undefined(), rt.ToValue(envelope), rt.ToValue("embedded"), host,
		api.Get("SOURCE_PACK_KEYS"), nowFunction)
	if parseErr != nil { t.Fatalf("verify upstream policy envelope in Goja: %v", parseErr) }

	options := rt.NewObject()
	_ = options.Set("bundledEnvelope", envelope)
	serviceValue, err := createService(goja.Undefined(), host, options)
	if err != nil { t.Fatalf("construct policy service: %v", err) }
	service := serviceValue.ToObject(rt)
	statusFunction, ok := goja.AssertFunction(service.Get("status"))
	if !ok { t.Fatal("policy status method is missing") }
	statusValue, err := statusFunction(service)
	if err != nil { t.Fatal(err) }
	status := statusValue.ToObject(rt)
	if got := status.Get("revision").ToInteger(); got != 1 {
		t.Fatalf("verified upstream policy revision = %d, want 1", got)
	}
	if got := status.Get("source").String(); got != "embedded" {
		t.Fatalf("policy source = %q, want embedded", got)
	}

	defaults, err := rt.RunString("[{id:'preload_current',order:100,enabled:true,auth:'none'},{id:'video_tab',order:101,enabled:true,auth:'none'},{id:'player_b',order:102,enabled:true,auth:'none'},{id:'player_a',order:103,enabled:true,auth:'none'},{id:'model_0',order:104,enabled:true,auth:'none'},{id:'model_1',order:105,enabled:true,auth:'none'},{id:'legacy',order:106,enabled:true,auth:'none'}]")
	if err != nil { t.Fatal(err) }
	applyRoutes, ok := goja.AssertFunction(service.Get("applyRoutes"))
	if !ok { t.Fatal("policy applyRoutes method is missing") }
	routesValue, err := applyRoutes(service, defaults)
	if err != nil { t.Fatalf("apply verified policy routes: %v", err) }
	routes := routesValue.ToObject(rt)
	if routes.Get("length").ToInteger() != 7 {
		t.Fatalf("policy route count = %d, want 7", routes.Get("length").ToInteger())
	}
	first := routes.Get("0").ToObject(rt)
	if got := first.Get("id").String(); got != "preload_current" { t.Fatalf("first policy route = %q", got) }
	if got := first.Get("order").ToInteger(); got != 10 { t.Fatalf("first policy route priority = %d, want 10", got) }
	legacy := routes.Get("6").ToObject(rt)
	if got := legacy.Get("auth").String(); got != "player" { t.Fatalf("legacy auth strategy = %q, want player", got) }

	tampered := make(map[string]any, len(envelope))
	for key, value := range envelope { tampered[key] = value }
	payloadBytes, err := base64.StdEncoding.DecodeString(envelope["payload"].(string))
	if err != nil { t.Fatal(err) }
	payloadBytes[len(payloadBytes)-1] ^= 1
	tampered["payload"] = base64.StdEncoding.EncodeToString(payloadBytes)
	options2 := rt.NewObject()
	_ = options2.Set("bundledEnvelope", tampered)
	service2Value, err := createService(goja.Undefined(), host, options2)
	if err != nil { t.Fatal(err) }
	service2 := service2Value.ToObject(rt)
	status2Function, ok := goja.AssertFunction(service2.Get("status"))
	if !ok { t.Fatal("tampered policy status method is missing") }
	status2Value, err := status2Function(service2)
	if err != nil { t.Fatal(err) }
	if got := status2Value.ToObject(rt).Get("revision").ToInteger(); got != 0 {
		t.Fatalf("tampered policy became active at revision %d", got)
	}
}

func TestPolicyVerifierRejectsWrongEd25519Inputs(t *testing.T) {
	publicKey, privateKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil { t.Fatal(err) }
	message := []byte("JSSDK policy")
	signature := ed25519.Sign(privateKey, message)
	if !ed25519.Verify(publicKey, message, signature) { t.Fatal("generated Ed25519 test signature did not verify") }
	signature[0] ^= 1
	if ed25519.Verify(publicKey, message, signature) { t.Fatal("modified Ed25519 signature unexpectedly verified") }
}


func newSearchSignerHost(rt *goja.Runtime) *goja.Object {
	host := rt.NewObject()
	_ = host.Set("utf8Encode", func(value string) goja.Value { return jsBytes(rt, []byte(value)) })
	_ = host.Set("utf8Decode", func(value goja.Value) string { return string(bytesFromJS(rt, value)) })
	_ = host.Set("hexEncode", func(value goja.Value) string { return hex.EncodeToString(bytesFromJS(rt, value)) })
	_ = host.Set("hexDecode", func(value string) (goja.Value, error) {
		decoded, err := hex.DecodeString(value)
		if err != nil { return nil, err }
		return jsUint8(rt, decoded), nil
	})
	_ = host.Set("base64Encode", func(value goja.Value) string {
		return base64.StdEncoding.EncodeToString(bytesFromJS(rt, value))
	})
	_ = host.Set("base64Decode", func(value string) (goja.Value, error) {
		decoded, err := base64.StdEncoding.DecodeString(value)
		if err != nil { return nil, err }
		return jsBytes(rt, decoded), nil
	})
	_ = host.Set("md5", func(value goja.Value) goja.Value {
		sum := md5.Sum(bytesFromJS(rt, value))
		return jsBytes(rt, sum[:])
	})
	_ = host.Set("randomBytes", func(size int) (goja.Value, error) {
		if size < 0 || size > 1024 { return nil, errors.New("random byte size out of range") }
		return jsBytes(rt, bytes.Repeat([]byte{0x23}, size)), nil
	})
	return host
}

func TestAppSearchSignerInGoja(t *testing.T) {
	rt := goja.New()
	host := newSearchSignerHost(rt)
	if _, err := rt.RunString("Date.now = function(){ return 1800000000000; }; Math.random = function(){ return 0.123456789; };"); err != nil {
		t.Fatal(err)
	}
	code, err := os.ReadFile("../../modules/hongguo-app-dynamic/search-signature.js")
	if err != nil { t.Fatal(err) }
	module := rt.NewObject()
	exports := rt.NewObject()
	_ = module.Set("exports", exports)
	_ = rt.Set("module", module)
	_ = rt.Set("host", host)
	wrapped := "(function(module,exports,host){" + string(code) + "\n})(module,module.exports,host);"
	if _, err := rt.RunString(wrapped); err != nil { t.Fatalf("execute App search signer in Goja: %v", err) }
	api := module.Get("exports").ToObject(rt)
	sign, ok := goja.AssertFunction(api.Get("signedSearchRequest"))
	if !ok { t.Fatal("signedSearchRequest export is missing") }
	identity := map[string]any{
		"device_id":"7000000000000000001",
		"iid":"7000000000000000002",
		"cdid":"00000000-0000-4000-8000-000000000003",
	}
	args := map[string]any{"keyword":"測試短劇 !*'()", "page":1, "cursor":nil, "identity":identity}
	result, err := sign(goja.Undefined(), rt.ToValue(args))
	if err != nil { t.Fatalf("sign App search request: %v", err) }
	value := result.ToObject(rt)
	url := value.Get("url").String()
	headers := value.Get("headers").ToObject(rt)
	if !strings.HasPrefix(url, "https://api5-normal-sinfonlinea.fqnovel.com/reading/bookapi/search/tab/v?") {
		t.Fatalf("unexpected signed App search URL: %s", url)
	}
	branch, ok := goja.AssertFunction(api.Get("branchOf"))
	if !ok { t.Fatal("branchOf export is missing") }
	branchValue, err := branch(goja.Undefined(), rt.ToValue(url), goja.Null(), rt.ToValue(1800000000))
	if err != nil { t.Fatalf("check App signing branch: %v", err) }
	if branchValue.ToInteger() != 0 { t.Fatalf("App search signature branch = %d, want 0", branchValue.ToInteger()) }
	for _, name := range []string{"x-gorgon","x-helios","x-medusa","x-ladon","x-argus"} {
		if headers.Get(name).String() == "" { t.Errorf("App search header %s is empty", name) }
	}
	if headers.Get("User-Agent").String() == "" { t.Error("App search User-Agent is missing") }
}


func jsUint8(rt *goja.Runtime, data []byte) goja.Value {
	value, err := rt.New(rt.Get("Uint8Array"), rt.ToValue(rt.NewArrayBuffer(data)))
	if err != nil { panic(err) }
	return value
}

func newAppSearchHost(rt *goja.Runtime, requests *int) *goja.Object {
	host := rt.NewObject()
	state := map[string]string{}
	processState := map[string]string{}
	_ = host.Set("loadState", func(key string) string { return state[key] })
	_ = host.Set("saveState", func(key, value string) { state[key] = value })
	_ = host.Set("loadProcessState", func(key string) string { return processState[key] })
	_ = host.Set("saveProcessState", func(key, value string) { if value == "" { delete(processState,key) } else { processState[key] = value } })
	_ = host.Set("verifyEd25519", func(publicKey, message, signature goja.Value) bool { return false })
	_ = host.Set("exclusive", func(callbackValue goja.Value) (goja.Value, error) {
		callback, ok := goja.AssertFunction(callbackValue); if !ok { return nil, errors.New("exclusive expects function") }
		return callback(goja.Undefined())
	})
	_ = host.Set("preserveIntegers", func(raw string) string { return raw })
	_ = host.Set("parseUrl", func(address string) (*goja.Object, error) {
		parsed, err := url.Parse(address); if err != nil { return nil, err }
		value := rt.NewObject()
		_ = value.Set("scheme", parsed.Scheme); _ = value.Set("host", parsed.Host)
		_ = value.Set("hostname", parsed.Hostname()); _ = value.Set("path", parsed.Path)
		_ = value.Set("port", parsed.Port()); _ = value.Set("query", parsed.RawQuery)
		_ = value.Set("fragment", parsed.Fragment); _ = value.Set("userInfo", parsed.User != nil)
		_ = value.Set("href", parsed.String()); return value, nil
	})
	_ = host.Set("aesCbcDecrypt", func(keyValue, ivValue, sealedValue goja.Value) (goja.Value, error) {
		key, iv, sealed := bytesFromJS(rt,keyValue), bytesFromJS(rt,ivValue), bytesFromJS(rt,sealedValue)
		block, err := aes.NewCipher(key); if err != nil { return nil, err }
		if len(iv)!=aes.BlockSize || len(sealed)%aes.BlockSize!=0 { return nil, errors.New("invalid CBC vector or size") }
		plain:=append([]byte(nil),sealed...); cipher.NewCBCDecrypter(block,iv).CryptBlocks(plain,plain)
		return jsUint8(rt,plain),nil
	})
	_ = host.Set("gunzip", func(value goja.Value) (goja.Value,error) {
		reader,err:=gzip.NewReader(bytes.NewReader(bytesFromJS(rt,value))); if err!=nil{return nil,err}
		defer reader.Close(); data,err:=io.ReadAll(reader); if err!=nil{return nil,err}
		return jsUint8(rt,data),nil
	})
	_ = host.Set("fetchText", func(call goja.FunctionCall) *goja.Object {
		result:=rt.NewObject(); _=result.Set("body",""); _=result.Set("url",""); return result
	})
	_ = host.Set("source", "hongguo-app-dynamic")
	_ = host.Set("dramaId", func(id string) string { return "hongguo-app-dynamic:" + id })
	_ = host.Set("chapterId", func(sid, vid string) string { return "hongguo-app-dynamic:" + sid + ":" + vid })
	_ = host.Set("utf8Encode", func(value string) goja.Value { return jsUint8(rt, []byte(value)) })
	_ = host.Set("utf8Decode", func(value goja.Value) string { return string(bytesFromJS(rt, value)) })
	_ = host.Set("hexEncode", func(value goja.Value) string { return hex.EncodeToString(bytesFromJS(rt, value)) })
	_ = host.Set("hexDecode", func(value string) (goja.Value, error) {
		decoded, err := hex.DecodeString(value); if err != nil { return nil, err }; return jsUint8(rt, decoded), nil
	})
	_ = host.Set("base64Encode", func(value goja.Value) string { return base64.StdEncoding.EncodeToString(bytesFromJS(rt, value)) })
	_ = host.Set("base64Decode", func(value string) (goja.Value, error) {
		decoded, err := base64.StdEncoding.DecodeString(value); if err != nil { return nil, err }; return jsUint8(rt, decoded), nil
	})
	_ = host.Set("md5", func(value goja.Value) goja.Value { sum := md5.Sum(bytesFromJS(rt, value)); return jsUint8(rt, sum[:]) })
	_ = host.Set("sha512", func(value goja.Value) goja.Value { sum := sha512.Sum512(bytesFromJS(rt, value)); return jsUint8(rt, sum[:]) })
	_ = host.Set("randomBytes", func(size int) (goja.Value, error) {
		if size < 0 || size > 1024 { return nil, errors.New("random size out of range") }
		return jsUint8(rt, bytes.Repeat([]byte{0x23}, size)), nil
	})
	_ = host.Set("gzip", func(value goja.Value) (goja.Value, error) {
		var buffer bytes.Buffer
		writer := gzip.NewWriter(&buffer)
		if _, err := writer.Write(bytesFromJS(rt, value)); err != nil { return nil, err }
		if err := writer.Close(); err != nil { return nil, err }
		return jsUint8(rt, buffer.Bytes()), nil
	})
	_ = host.Set("aesCbcEncrypt", func(keyValue, ivValue, plainValue goja.Value) (goja.Value, error) {
		if goja.IsUndefined(keyValue) || goja.IsNull(keyValue) { return nil, errors.New("test Host AES key argument is null") }
		if goja.IsUndefined(ivValue) || goja.IsNull(ivValue) { return nil, errors.New("test Host AES IV argument is null") }
		if goja.IsUndefined(plainValue) || goja.IsNull(plainValue) { return nil, errors.New("test Host AES data argument is null") }
		key, iv, plain := bytesFromJS(rt, keyValue), bytesFromJS(rt, ivValue), bytesFromJS(rt, plainValue)
		block, err := aes.NewCipher(key); if err != nil { return nil, err }
		if len(iv) != aes.BlockSize || len(plain)%aes.BlockSize != 0 { return nil, errors.New("invalid CBC vector or size") }
		encrypted := append([]byte(nil), plain...)
		cipher.NewCBCEncrypter(block, iv).CryptBlocks(encrypted, encrypted)
		return jsUint8(rt, encrypted), nil
	})
	_ = host.Set("__fetchJSON", func(raw string) string {
		*requests++
		request := map[string]any{}
		if err := json.Unmarshal([]byte(raw), &request); err != nil {
			panic(rt.NewGoError(errors.New("test Host request JSON is invalid")))
		}
		address, _ := request["url"].(string)
		headers, _ := request["headers"].(map[string]any)
		body, _ := request["body"].(map[string]any)
		for key := range headers {
			if strings.EqualFold(key, "cookie") || strings.EqualFold(key, "authorization") {
				panic(rt.NewGoError(errors.New("anonymous App request must not include account credentials")))
			}
		}
		response := map[string]any{"status":200,"blocked":false,"oversized":false}
		if strings.Contains(address, "log5-applog-lf.fqnovel.com") {
			if len(body) < 100 {
				panic(rt.NewGoError(errors.New("anonymous registration body unexpectedly small")))
			}
			response["body"] = `{"code":0,"device_id_str":"7000000000000000001","install_id_str":"7000000000000000002"}`
		} else if strings.Contains(address, "/reading/bookapi/search/tab/v?") {
			for _, name := range []string{"x-gorgon","x-helios","x-medusa","x-ladon","x-argus"} {
				if headers[name] == nil || headers[name] == "" {
					panic(rt.NewGoError(errors.New("missing signed App search header: "+name)))
				}
			}
			response["body"] = `{"code":0,"search_tabs":[{"tab_type":11,"has_more":false,"search_id":"search-1","passback":"","next_offset":0,"data":[{"search_high_light":{"title":{"text":"測試短劇"}},"video_data":[{"series_id":"1234567890123456789","content_type":1004,"title":"測試短劇","cover":"https://img.example/cover.jpg","episode_cnt":18,"series_intro":"測試描述"}]}]}]}`
		} else if strings.Contains(address, "/reading/distribution/category/landpage/v/") {
			response["body"] = `{"code":0,"data":{"video_data":[{"series_id":"1234567890123456789","content_type":1004,"title":"分類測試短劇","content_type":1,"cover":"https://img.example/cat.jpg","episode_cnt":2}],"has_more":false}}`
		} else if strings.Contains(address, "/novel/player/video_detail/v1/") {
			response["body"] = `{"code":0,"data":{"video_data":{"series_id":"1234567890123456789","series_title":"測試短劇","series_cover":"https://img.example/detail.jpg","series_intro":"Goja 詳情","episode_cnt":2,"content_type":1004,"video_list":[{"vid":"2234567890123456789","vid_index":1,"title":"第一集","series_id":"1234567890123456789","disable_play":false},{"vid":"3234567890123456789","vid_index":2,"title":"第二集","series_id":"1234567890123456789","disable_play":false}]}}}`
		} else if strings.Contains(address, "/multi_video_model/preload/v1") || strings.Contains(address, "/video_model/v1/") {
			response["body"] = `{"code":0,"data":{"1004":{"2234567890123456789":{"video_model":{"video_id":"test-video","video_duration":120,"video_list":{"high":{"main_url":"https://v1.qznovelvod.com/public/1080.mp4","codec_type":"h264","vwidth":1920,"vheight":1080,"quality_desc":"1080p","encrypt":false},"medium":{"main_url":"https://v1.qznovelvod.com/public/720.mp4","codec_type":"h264","vwidth":1280,"vheight":720,"quality_desc":"720p","encrypt":false}}}}}}}`
		} else if strings.Contains(address, "source-packs/hongguo-playback.pack.json") {
			response["status"] = 404; response["body"] = ""
		} else {
			response["status"] = 404; response["body"] = ""
		}
		encoded, err := json.Marshal(response)
		if err != nil { panic(rt.NewGoError(err)) }
		return string(encoded)
	})
	if err := rt.Set("host", host); err != nil { panic(err) }
	if _, err := rt.RunString(`host.fetch = function(request) { return JSON.parse(host.__fetchJSON(JSON.stringify(request))); };`); err != nil {
		panic(err)
	}
	return host
}

func loadModuleWithHost(t *testing.T, rt *goja.Runtime, relativePath string, host *goja.Object) *goja.Object {
	t.Helper()
	code, err := os.ReadFile(relativePath); if err != nil { t.Fatal(err) }
	module := rt.NewObject(); exports := rt.NewObject(); _ = module.Set("exports", exports)
	_ = rt.Set("module", module); _ = rt.Set("host", host)
	wrapped := "(function(module,exports,host){" + string(code) + "\n})(module,module.exports,host);"
	if _, err := rt.RunString(wrapped); err != nil { t.Fatalf("execute %s in Goja: %v", relativePath, err) }
	return module.Get("exports").ToObject(rt)
}

func TestAnonymousAppSearchClientInGoja(t *testing.T) {
	rt := goja.New()
	requests := 0
	host := newAppSearchHost(rt, &requests)
	signer := loadModuleWithHost(t, rt, "../../modules/hongguo-app-dynamic/search-signature.js", host)
	parser := loadModuleWithHost(t, rt, "../../modules/hongguo-app-dynamic/search.js", host)
	device := loadModuleWithHost(t, rt, "../../modules/hongguo-app-dynamic/device.js", host)
	clientModule := loadModuleWithHost(t, rt, "../../modules/hongguo-app-dynamic/app-client.js", host)
	create, ok := goja.AssertFunction(clientModule.Get("createAppSearchClient"))
	if !ok { t.Fatal("createAppSearchClient export is missing") }
	clientValue, err := create(goja.Undefined(), host, signer, parser, device)
	if err != nil { t.Fatalf("create App search client: %v", err) }
	client := clientValue.ToObject(rt)
	search, ok := goja.AssertFunction(client.Get("search"))
	if !ok { t.Fatal("App search method is missing") }
	result, err := search(client, rt.ToValue(1), rt.ToValue("測試短劇"), goja.Null())
	if err != nil { t.Fatalf("App search flow in Goja: %v", err) }
	if requests != 2 { t.Fatalf("Host request count = %d, want registration + search", requests) }
	items := result.ToObject(rt).Get("items").ToObject(rt)
	if items.Get("length").ToInteger() != 1 { t.Fatalf("App result count = %d", items.Get("length").ToInteger()) }
	item := items.Get("0").ToObject(rt)
	if item.Get("sourceId").String() != "1234567890123456789" { t.Fatalf("App source ID = %s", item.Get("sourceId").String()) }
	if item.Get("title").String() != "測試短劇" { t.Fatalf("App title = %s", item.Get("title").String()) }
	suggest, ok := goja.AssertFunction(client.Get("suggest"))
	if !ok { t.Fatal("App local suggestion method is missing") }
	suggestionValue, err := suggest(client, rt.ToValue("測"))
	if err != nil { t.Fatal(err) }
	suggestions := suggestionValue.ToObject(rt)
	if suggestions.Get("remote").ToBoolean() { t.Fatal("local search history must not be labelled as remote suggestions") }
}


func TestUnifiedAppModuleInGoja(t *testing.T) {
	rt := goja.New()
	requests := 0
	host := newAppSearchHost(rt, &requests)
	exports := loadModuleWithHost(t, rt, "../../modules/hongguo-app-dynamic/main.js", host)
	call := func(name string, args ...goja.Value) goja.Value {
		t.Helper()
		fn, ok := goja.AssertFunction(exports.Get(name))
		if !ok { t.Fatalf("module export %q is missing", name) }
		value, err := fn(goja.Undefined(), args...)
		if err != nil { t.Fatalf("%s failed in Goja: %v", name, err) }
		return value
	}
	search := call("search", rt.ToValue(1), rt.ToValue("測試短劇")).ToObject(rt)
	items := search.Get("items").ToObject(rt)
	if items.Get("length").ToInteger() != 1 { t.Fatalf("search result count = %d",items.Get("length").ToInteger()) }
	suggestions := call("suggestions",rt.ToValue("測")).ToObject(rt)
	if suggestions.Get("length").ToInteger() < 1 { t.Fatal("local App suggestions did not retain the search term") }
	catalog := call("catalogPage",rt.ToValue(1),rt.ToValue("real-drama")).ToObject(rt)
	catalogItems := catalog.Get("items").ToObject(rt)
	if catalogItems.Get("length").ToInteger()!=1 { t.Fatalf("catalog result count = %d",catalogItems.Get("length").ToInteger()) }
	detail := call("detail",rt.ToValue("1234567890123456789")).ToObject(rt)
	chapters := detail.Get("chapters").ToObject(rt)
	if chapters.Get("length").ToInteger()!=2 { t.Fatalf("chapter count = %d",chapters.Get("length").ToInteger()) }
	chapter := chapters.Get("0").ToObject(rt)
	task := map[string]any{"chapter":map[string]any{
		"id":chapter.Get("id").String(),"pageUrl":chapter.Get("pageUrl").String(),"vip":false,
	},"downloadQuality":720}
	media := call("resolveMedia",rt.ToValue(task)).ToObject(rt)
	if media.Get("url").String()!="https://v1.qznovelvod.com/public/720.mp4" {
		t.Fatalf("App playback URL = %s",media.Get("url").String())
	}
	if media.Get("quality").ToInteger()!=720 { t.Fatalf("App playback quality = %d",media.Get("quality").ToInteger()) }
	reset := call("devices",rt.ToValue(false))
	if reset.ToBoolean() { t.Fatal("devices(false) should reset and return false") }
	registered := call("devices",rt.ToValue(true))
	if !registered.ToBoolean() { t.Fatal("devices(true) should register a fresh anonymous device") }
	if requests < 7 { t.Fatalf("Goja Host request count = %d, want search/detail/playback and re-register",requests) }
}


func TestHongguoJSIndependentProviderInGoja(t *testing.T) {
	rt := goja.New()
	requests := 0
	host := newAppSearchHost(rt, &requests)
	if err := host.Set("source", "hongguo-js"); err != nil {
		t.Fatal(err)
	}
	if err := host.Set("dramaId", func(id string) string { return "hongguo-js:" + id }); err != nil {
		t.Fatal(err)
	}
	if err := host.Set("chapterId", func(series, video string) string {
		return "hongguo-js:" + series + ":" + video
	}); err != nil {
		t.Fatal(err)
	}
	websiteCalls := 0
	if err := host.Set("fetchText", func(call goja.FunctionCall) *goja.Object {
		websiteCalls++
		response := rt.NewObject()
		_ = response.Set("body", "")
		_ = response.Set("url", "")
		return response
	}); err != nil {
		t.Fatal(err)
	}

	exports := loadModuleWithHost(t, rt, "../../modules/hongguo-js/main.js", host)
	call := func(name string, args ...goja.Value) goja.Value {
		t.Helper()
		fn, ok := goja.AssertFunction(exports.Get(name))
		if !ok {
			t.Fatalf("Hongguo JS export %q is missing", name)
		}
		value, err := fn(goja.Undefined(), args...)
		if err != nil {
			t.Fatalf("Hongguo JS %s failed in Goja: %v", name, err)
		}
		return value
	}

	categories := call("categories", rt.ToValue(false)).ToObject(rt)
	if categories.Get("length").ToInteger() == 0 {
		t.Fatal("Hongguo JS public categories are empty")
	}
	found := call("search", rt.ToValue(1), rt.ToValue("測試短劇")).ToObject(rt)
	items := found.Get("items").ToObject(rt)
	if items.Get("length").ToInteger() != 1 {
		t.Fatalf("Hongguo JS search result count = %d", items.Get("length").ToInteger())
	}
	first := items.Get("0").ToObject(rt)
	if got := first.Get("source").String(); got != "hongguo-js" {
		t.Fatalf("Hongguo JS result source = %q", got)
	}
	if got := first.Get("id").String(); got != "hongguo-js:1234567890123456789" {
		t.Fatalf("Hongguo JS result ID = %q", got)
	}
	if got := first.Get("sourceId").String(); got != "1234567890123456789" {
		t.Fatalf("Hongguo JS upstream ID = %q", got)
	}
	if websiteCalls != 0 {
		t.Fatalf("App search made %d website requests; search must remain App-only", websiteCalls)
	}
	if requests < 2 {
		t.Fatalf("App Host request count = %d, want anonymous registration + search", requests)
	}
}
