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
