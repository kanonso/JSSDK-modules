# hongguo-official-web

**狀態：未簽署、不可安裝（開發分支）**

此站源模組將紅果官方網站的公開頁面和公開 API 獨立於 JSSDK APK。模組使用 JSSDK Goja Host API，單一 JavaScript entryPoint，不依賴 Node/Electron。

## 功能

- 官方網站分類頁：真人短劇、漫劇、AI 短劇。
- 官方網站排行榜頁（頁面 SSR 卡片解析）。
- 官網搜尋 API：搜尋、分頁。
- 官網播放器 SSR 資料：劇集詳情、分集列表、免費可訪問集數標記。
- 公開播放頁解析：必須同時符合劇集 ID、集數 ID、官方播放器 URL、官方 SEO 可用狀態和公開影片來源域名。

## 安全限制

- 不解析或執行網站回傳的 JavaScript，只解析 `_ROUTER_DATA` JSON 和 JSON-LD。
- 不處理登入 cookie、不繞過受保護播放、不嘗試解密 CENC/DRM。
- 非公開集數會在 ResolveMedia 中明確拒絕。
- 媒體地址只允許 HTTPS，並限制在 manifest 宣告的官方媒體網域。
- 如果官網 schema 變更，模組會報錯，不會將無法驗證的數據當成可播放媒體。

## 打包

套件 manifest 必須將 `files.main.js` 更新為實際 SHA-256，並以離線保存的 ECDSA P-256 私鑰簽署原始 manifest 位元組。請勿提交私鑰或偽造 `manifest.sig`。模組發布前需經 JSSDK Goja Host 整合測試及官方網站實測。

## 上游來源

程式衍生自 `jackotom/hongguo-drama` 的 `src/native/catalog.js`、`src/native/hongguo-search.js`、`src/native/hongguo.js` 官網部分。上游採 GPL-3.0-only，詳見 `../../upstream/jackotom-hongguo-drama/LICENSE`。本模組保留 GPL-3.0-only 標示。
