# JSSDK Modules

公開的 JSSDK 獨立站源模組倉庫。此倉庫只發佈模組套件、簽章索引及版本資訊，不包含 JSSDK Android APK 原始碼。

## 倉庫狀態

- Repository: https://github.com/kanonso/JSSDK-modules
- Visibility: Public
- Repository ID: `kanonso-jssdk-modules`
- Index schema: v1
- Index signer: `kanonso-jssdk-modules-2026`
- Signature: ECDSA P-256 / SHA256withECDSA
- Public key: [keys/kanonso-jssdk-modules-2026.pem](keys/kanonso-jssdk-modules-2026.pem)

目前是倉庫初始化階段，**尚未發布任何可安裝模組**。在離線簽署流程完成前，不建立假簽章或未簽署的 `index.json`；JSSDK 客戶端必須 fail closed，拒絕未簽署或未知簽署者的內容。

## 目錄

```
.
├── .github/workflows/validate.yml
├── docs/
│   ├── module-package-format.md
│   └── repository-protocol.md
├── keys/
│   └── kanonso-jssdk-modules-2026.pem
├── modules/
│   └── .gitkeep
├── schemas/
│   └── index-v1.schema.json
└── scripts/
    ├── publish_module.py
    ├── test_publish_module.py
    └── validate_repository.py
```

## 發布原則

1. 模組 ZIP 必須包含 `manifest.json`、`manifest.sig` 及完整 payload。
2. `manifest.json` 的原始 UTF-8 位元組由模組簽署金鑰簽署；ZIP 內的 `manifest.sig` 是 Base64 DER ECDSA 簽章。
3. `index.json` 的原始位元組由倉庫索引金鑰簽署；同目錄 `index.sig` 是 DER ECDSA 簽章（二進位，不是 Base64）。
4. 私鑰離線保存，絕不提交至 Git、GitHub Actions、APK 或 ZIP。
5. 客戶端驗證索引簽章、有效期限、套件 URL/大小/SHA-256，再驗證模組 ZIP 內部簽章及每個檔案雜湊。
6. 模組獨立升級；更新失敗保留已安裝版本。

詳細格式請見 [倉庫協定](docs/repository-protocol.md) 與 [模組封裝格式](docs/module-package-format.md)。


## 離線簽署與發布

publish_module.py 會在維護者本機建立模組 ZIP、簽署 manifest，並更新倉庫簽署索引。工具只使用系統 OpenSSL，不需 Python 第三方套件。

私鑰必須是 ECDSA P-256 PEM、與 keys/kanonso-jssdk-modules-2026.pem 相符，且存放在 repository 和模組來源目錄以外。工具會拒絕不相符的私鑰、倉庫內私鑰，以及誤放進模組 payload 的 PEM private key。**不得把私鑰傳到聊天、GitHub、Actions Secrets、APK 或 ZIP。**

模組來源目錄需含未簽署的 manifest.json 和 entryPoint payload。範例：

~~~text
module-source/
├── manifest.json
└── main.js
~~~

從倉庫根目錄執行：

~~~sh
python3 scripts/publish_module.py \
  --module-dir /secure/staging/module-source \
  --private-key /offline/keys/kanonso-jssdk-modules-2026-private.pem \
  --channel stable \
  --min-app-version 0.1.0 \
  --changelog "Initial release"
~~~

索引有效期為 6 日（客戶端上限 7 日）。索引已存在時，延長期限可執行：

~~~sh
python3 scripts/publish_module.py \
  --private-key /offline/keys/kanonso-jssdk-modules-2026-private.pem \
  --refresh-index
~~~

工具會在本機產生 modules/<id>/<version>.zip、index.json、index.sig；不會上傳、推送或提交。發布前執行 python3 scripts/validate_repository.py，審核 ZIP 與簽章，再由維護者將 ZIP、索引和簽章以同一個 Git commit 發布。不要用空白索引、空簽章或測試私鑰建立正式 release。

目前 Goja adapter 只接受單一 JavaScript entryPoint payload；多檔 payload 和 WASM 套件雖可被封裝，但目前 APK 仍拒絕安裝，必須等資源載入及 WASM Runtime 完成。
