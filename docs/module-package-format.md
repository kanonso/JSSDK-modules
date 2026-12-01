# JSSDK 模組 ZIP 封裝格式 v1

ZIP 根目錄必須包含：

- `manifest.json`
- `manifest.sig`
- manifest 宣告的所有 payload 檔案

## manifest.json

必要欄位：`id`、`name`、`version`、`apiVersion`、`runtime`（`JAVASCRIPT` 或 `WASM`）、`entryPoint`、`allowedDomains`、`signingKeyId`、`files`（相對路徑至 64 字元小寫 SHA-256 的 map）。

`manifest.sig` 是對 manifest 原始 UTF-8 位元組所產生的 ECDSA P-256 / SHA256withECDSA 簽章，DER 編碼後再 Base64。不可在簽署後重新格式化 manifest。

## 安全要求

- 私鑰離線保存，絕不放進 ZIP、APK、Git repository 或 CI log。
- ZIP 不得包含路徑穿越、絕對路徑、符號連結、重複項目、加密項目或超出限制的壓縮資料。
- payload 檔案集合必須與 manifest 的 files map 完全一致。
- 安裝器驗證所有檔案雜湊及簽章後才可啟用模組。
