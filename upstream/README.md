# Upstream source snapshots

此目錄保存 `jackotom/hongguo-drama` 上游程式碼的同步快照，用於追蹤 API／簽章／目錄變更。快照與移植後的 JSSDK 模組分開管理。

- Upstream: https://github.com/jackotom/hongguo-drama
- Pinned commit: `9177ed785b1a258d178b0a3113d3d80700229d96`
- License: GPL-3.0-only
- Snapshot files are not loaded by JSSDK at runtime.
- `src/native/source-pack.js` is tracked with the signed policy envelope so updates to the signature verifier and policy loader remain reviewable.
- Daily sync workflow opens a Draft PR when upstream advances. Every update still requires porting, tests, license review, and a new signed module package.

Do not copy Node/Electron files directly into Goja modules: the JSSDK runtime is synchronous and does not provide Node `Buffer`, `crypto`, `zlib`, Electron, Axios, or Promise-based modules.
