# JSSDK 模組倉庫協定 v1

## 索引檔

發布時在倉庫根目錄放置：

- `index.json`：UTF-8 JSON，簽章涵蓋原始位元組；簽署後不可重新排版或改寫。
- `index.sig`：DER 編碼 ECDSA P-256 / SHA256withECDSA 簽章，原始二進位，不做 Base64。

索引簽署者：

- `signingKeyId`: `kanonso-jssdk-modules-2026`
- 公鑰：`keys/kanonso-jssdk-modules-2026.pem`
- 私鑰：離線保存，禁止上傳至 GitHub、Actions Secrets、APK 或模組 ZIP。

## v1 欄位

頂層欄位：`schemaVersion`（固定 1）、`repositoryId`（固定 `kanonso-jssdk-modules`）、`signingKeyId`、`generatedAt`、`expiresAt`、`modules`。

Release 欄位：`id`、`name`、`description`、`adult`、`version`、`apiVersion`、`runtime`、`minAppVersion`、`packageUrl`、`packageSha256`、`packageSize`、`signingKeyId`、`channel`（`stable` 或 `beta`）、`publishedAt`、`changelog`。`adult` 必須是布林值；`description` 最長 2000 字元。

目前客戶端協定限制：索引最長 2 MiB、套件最長 64 MiB、索引有效期不超過 7 日、模組 API v1、runtime 為 `JAVASCRIPT` 或 `WASM`。SemVer 用於版本比較；不允許降級。

## 套件 URL

套件必須經 HTTPS 提供，不能含帳密、query、fragment 或非標準連接埠。客戶端使用明確 host allow-list 並拒絕 redirect。推薦使用本倉庫的 raw 檔案 URL：

`https://raw.githubusercontent.com/kanonso/JSSDK-modules/main/modules/<module-id>/<version>.zip`

JSSDK APK 的 allow-list 必須包含 `raw.githubusercontent.com` 才能下載此 URL。不要使用會導致重新導向的 GitHub Release 瀏覽器下載網址，除非客戶端 transport 已明確支援並安全驗證重新導向。

## 安全驗證順序

1. 下載索引與簽章；限制大小。
2. 依 `signingKeyId` 找到 APK 內建信任公鑰，驗證索引原始位元組簽章。
3. 驗證 schema、時間有效期、唯一 module ID、SemVer、API/runtime、URL host、套件大小與 SHA-256。
4. 下載 ZIP 至 App 私有暫存目錄，驗證精確大小及 SHA-256。
5. 驗證 ZIP 內 `manifest.json`、`manifest.sig`、payload 雜湊、module ID、名稱、描述、內容分級、版本、Runtime 能力與簽署者；manifest 的 `adult`／`description` 必須與已簽署索引一致。
6. 健康檢查成功後原子啟用；失敗保留舊版本並清理暫存。

## 尚未發布

此倉庫初始化時不放置空白或偽造的 `index.sig`。只有在離線簽署流程可用、索引與模組簽章皆可驗證後，才發布正式 `index.json` 和 `index.sig`。


## Runtime 權限中繼資料

- `adult` 與 `description` 同時出現在已簽署索引與 ZIP manifest，客戶端必須比對一致。
- ZIP manifest 必須聲明 `capabilities`，只能使用 JSSDK Host API 白名單：`search`、`account`、`suggestions`、`recommendations`、`danmaku`、`devices`、`rankings`、`seasons`、`cover`、`metadata`、`catalogState`、`mediaAuth`。
- 沒有明確分級或能力宣告的套件不可安裝；客戶端不得自行猜測為非限制級或自動授予全部能力。
- WASM 只是一種封裝 Runtime 標籤；應用端尚未實作 WASM Runtime 時必須拒絕執行，不可當作 JavaScript 載入。


## mediaAuth 權限

若模組 capabilities 包含 `mediaAuth`，ZIP manifest 必須同時包含非空的 `mediaAuthPaths` 陣列，列出可套用媒體授權的絕對路徑前綴。未聲明 mediaAuth capability 時不得附帶 mediaAuthPaths。路徑必須以 / 開頭，不可包含反斜線、路徑穿越或重複項目。


## 離線簽署工具

使用 scripts/publish_module.py 在維護者本機建立 ZIP 與簽章索引：

~~~sh
python3 scripts/publish_module.py \
  --module-dir /secure/staging/module-source \
  --private-key /offline/keys/kanonso-jssdk-modules-2026-private.pem \
  --channel stable --min-app-version 0.1.0 --changelog "Release notes"
~~~

索引有效期限為 6 日。延長現有索引期限：

~~~sh
python3 scripts/publish_module.py \
  --private-key /offline/keys/kanonso-jssdk-modules-2026-private.pem \
  --refresh-index
~~~

工具會檢查私鑰與倉庫公開金鑰相符、私鑰在 repository 與模組來源目錄之外、模組路徑和能力白名單安全，並拒絕被誤放入 payload 的 PEM 私鑰內容。它不執行網路上傳、Git commit 或 push。簽署後先執行 python3 scripts/validate_repository.py，再人工檢查 ZIP／索引／簽章，最後將三者用單一 Git commit 發布。沒有正式私鑰時不可建立空白或測試簽章。
