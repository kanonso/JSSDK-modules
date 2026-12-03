# JSSDK 本機手動匯入測試模組

這是**未簽署的本機測試包**，不是正式線上倉庫 release，也不會列入 `index.json`。

## 下載

下載同目錄的 `jssdk-manual-js-demo.zip`。

- SHA-256：`773d1df22f3b4d943d2f628f1ec585ef237648ae51709bb36ab129fa3cc09f6f`
- ZIP 根目錄必須直接包含 `manifest.json` 和 `main.js`。

## 安裝

1. 將 ZIP 下載到 Android 裝置或 USB 隨身碟。
2. 開啟 JSSDK，進入「我的 → 模組 → 手動 → 選擇本地文件」並選取 ZIP。
3. 若 Google TV 沒有可用的系統檔案選擇器，進入同一頁的「局域網傳輸安裝」，用手機或電腦上傳同一個 ZIP。
4. 在「已安裝」分頁確認出現「JS 示例」。

## 可測試項目

- 模組安裝與解除安裝
- Goja JavaScript Runtime 載入
- 分類：言情、懸疑
- 分類目錄：每頁 12 部虛構短劇，共 3 頁
- 搜尋：輸入任意非空關鍵字會回傳虛構結果
- 詳情：每部虛構短劇顯示 8 集

## 明確不包含

這個範例只產生假資料，沒有網路請求、登入或影片來源。點播放時會回報「只有假資料，不能播放」；這是刻意的，避免把樣例誤認為可播放來源模組。

## 格式與簽章

ZIP 僅包含 `manifest.json` 和 `main.js`，採 JSSDK 現有的本機手動匯入格式。它沒有 `manifest.sig`，因此**不適用正式簽章倉庫、線上索引或自動更新**。本機匯入會檢查 manifest、JavaScript 語法及 Runtime 初始化，但本身不提供正式倉庫的 ECDSA 信任保證。

只安裝自己信任的 ZIP；不要安裝來路不明的 JavaScript 模組。
