package main

import (
	"crypto/md5"
	"encoding/hex"
	"os"
	"strconv"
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
	_ = host.Set("hexEncode", func(call goja.FunctionCall) string {
		return hex.EncodeToString(bytesFromJS(rt, call.Argument(0)))
	})
	_ = host.Set("source", "hongguo-app-dynamic")
	_ = host.Set("dramaId", func(id string) string { return "hongguo-app-dynamic:" + id })
	_ = host.Set("md5", func(call goja.FunctionCall) goja.Value {
		sum := md5.Sum(bytesFromJS(rt, call.Argument(0)))
		return jsBytes(rt, sum[:])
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
	exports := loadModule(t, rt, "../../modules/hongguo-app-dynamic/bytes.js")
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
  return {
    proto: host.hexEncode(bytes),
    bigEndian: be,
    littleEndian: api.read32LE(word, 0),
    md5: api.md5Hex("abc"),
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
