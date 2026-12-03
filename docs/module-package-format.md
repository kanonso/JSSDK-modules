# JSSDK 模組 ZIP 封裝格式 v1

ZIP 根目錄必須包含：

- `manifest.json`
- `manifest.sig`
- manifest 宣告的所有 payload 檔案

## manifest.json

必要欄位：`id`、`name`、`description`、`adult`（布林值）、`version`、`apiVersion`、`runtime`（`JAVASCRIPT` 或 `WASM`）、`entryPoint`、`allowedDomains`、`capabilities`、`signingKeyId`、`files`（相對路徑至 64 字元小寫 SHA-256 的 map）。`capabilities` 必須是 JSSDK Host API 白名單中的項目，可為空陣列；未聲明時不得猜測權限。若包含 `mediaAuth`，必須另外提供非空 `mediaAuthPaths` 陣列，且不得在沒有 `mediaAuth` 時聲明該欄位。

`manifest.sig` 是對 manifest 原始 UTF-8 位元組所產生的 ECDSA P-256 / SHA256withECDSA 簽章，DER 編碼後再 Base64。不可在簽署後重新格式化 manifest。

## 安全要求

- 私鑰離線保存，絕不放進 ZIP、APK、Git repository 或 CI log。
- ZIP 不得包含路徑穿越、絕對路徑、符號連結、重複項目、加密項目或超出限制的壓縮資料。
- payload 檔案集合必須與 manifest 的 files map 完全一致。
- 安裝器驗證所有檔案雜湊及簽章後才可啟用模組。


## Runtime 權限與內容分級

`adult` 和 `description` 必須同時出現在 ZIP manifest 與簽署索引，兩邊值必須一致。`capabilities` 是模組要求的 Host API 權限清單；客戶端只能依清單開放對應能力，不能自動授予未聲明的能力。`adult` 為 `true` 表示限制級內容，為 `false` 表示非限制級；欄位缺失或型別錯誤均拒絕安裝。


`mediaAuthPaths` 僅供 `mediaAuth` capability 使用，每一項必須以 / 開頭，且不得有路徑穿越、反斜線或重複項目。


## 離線簽署

倉庫提供 scripts/publish_module.py。它會重算 payload SHA-256、產生 canonical manifest、簽署 manifest.sig，再建立版本 ZIP。簽署私鑰必須與倉庫信任公鑰相符，存放於 repository 及 module source 目錄之外。工具會拒絕 payload 中可辨識的 PEM 私鑰資料。私鑰不得提交或上傳。
