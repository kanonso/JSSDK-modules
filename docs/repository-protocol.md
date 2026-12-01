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

Release 欄位：`id`、`name`、`version`、`apiVersion`、`runtime`、`minAppVersion`、`packageUrl`、`packageSha256`、`packageSize`、`signingKeyId`、`channel`（`stable` 或 `beta`）、`publishedAt`、`changelog`。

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
5. 驗證 ZIP 內 `manifest.json`、`manifest.sig`、payload 雜湊、module ID、版本與簽署者。
6. 健康檢查成功後原子啟用；失敗保留舊版本並清理暫存。

## 尚未發布

此倉庫初始化時不放置空白或偽造的 `index.sig`。只有在離線簽署流程可用、索引與模組簽章皆可驗證後，才發布正式 `index.json` 和 `index.sig`。
