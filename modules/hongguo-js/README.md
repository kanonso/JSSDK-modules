# 紅果 JS 站源

獨立 JSSDK JavaScript Provider，模組 ID：`hongguo-js`。

## 功能範圍
- App 搜尋與搜尋聯想。
- 官網公開分類、排行榜及作品詳情。
- 僅接受官網明確標示可公開播放的媒體連結。
- 獨立模組 ID、Goja 執行狀態、匿名裝置資料及模組診斷。

## 搜尋來源規則
搜尋只呼叫 App 搜尋接口。空結果或請求錯誤會回報給 JSSDK，不會改用官網搜尋，也不會與其他 Provider 的搜尋結果合併。分類／榜單／詳情是本 Provider 自己的功能實作，不是第二個搜尋 Provider 的備援。

## 裝置與安全
- 使用 JSSDK Host 的本機匿名設備初始化與 reset API；狀態僅存於此模組的本次 App 執行期，不寫入帳號資料或一般診斷日誌。
- 不要求抖音帳號密碼、Cookie、Token 或驗證碼。
- 不包含 CENC 內容密鑰派生、加密分段解密或遠端 Range 代理。
- 遇到 VIP、未公開或受保護播放，回報不可用，不會繞過限制。

## 來源與授權
- 安全資料流參考：`N3urda/hongguoTV/server/vendor/hongguo.cjs`。
- App API／官網解析實作以 JSSDK-modules 內已分離的 App 動態策略及官網公開來源為基礎，重新封裝為一個可獨立安裝的 Provider。
- 這個模組刻意不移植參考源的 CENC／分段解密代理部分。
- 專案及參考程式均包含 GPL-3.0-only 授權義務；正式發布時需保留授權及來源聲明。
