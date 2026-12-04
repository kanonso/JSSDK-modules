# Hongguo App dynamic strategy adapter

**Status: porting specification only; not an installable module yet.**

The upstream App implementation is part of `jackotom/hongguo-drama` and is covered by GPL-3.0-only. Its implementation must remain separately packaged from the JSSDK APK.

## Tracked upstream dependencies

- `src/native/app-source.js`: request signing, App search and metadata request construction, device/application profile, video detail and playback entrypoints.
- `src/native/hongguo-app-search.js` and `src/native/hongguo-app-catalog.js`: search payload and App category/ranking pagination.
- `src/native/playback-device.js`: anonymous playback-device registration and process-scoped identity.
- `src/native/source-policy.js`: per-route auth/signature policy.
- `src/native/sm3.js`, `src/native/playback-v5.js`, and `src/native/playback-signature.js`: protocol hash/signature routines.
- `src/native/sdk-playback.js`: playback result normalization, quality selection, and encrypted media handling.

## Progress: first cryptographic primitive ported

- `sm3.js` has been ported to Goja-compatible `Uint8Array` byte handling, with no Node `Buffer` or `BigInt` dependency.
- `bytes.js` provides Goja-safe byte concatenation, big/little-endian words, protobuf varints/fields, Python-compatible query encoding, and MD5 through Host crypto.
- Fixed GB/T 32905 and byte/protobuf/query-encoding vectors are included in `scripts/test_modules.cjs`.
- This is only a primitive milestone; no App request signer or App endpoint is yet implemented, and the App source is not installable.

## Required Goja port work

1. Port the App search and metadata signer into the synchronous Goja Host API. Do not copy Node `Buffer`, `crypto`, `zlib`, `axios`, Electron, timers, or Promise APIs into the module.
2. Replace Node byte/crypto operations with `Uint8Array` helpers and `host.md5`, `host.sha512`, `host.randomBytes`, `host.gzip`, `host.aesCbcDecrypt`, and the corresponding pure-JS SM3/protocol algorithms.
3. Route all HTTPS access through `host.fetch`; enforce exact `fqnovel.com`/`snssdk.com` hosts and no redirect for signed requests.
4. Keep anonymous device identity process-scoped and resettable. Never import account cookies/tokens from the web app or persist an authenticated identity.
5. Port App episode detail and playback only after search/catalog signing vectors pass. If a playback response is encrypted and a usable content key is not supplied, return an explicit unsupported/protected error; never advertise it as playable.
6. Add fixed protocol vectors from upstream tests, request/response fixtures, device reset tests, and a Goja runtime test before preparing the signed package.

## Why this is not yet an installable package

JSSDK Goja module calls are synchronous and each package currently supports one JavaScript entrypoint. The upstream App code is Node/Electron-oriented and has a multi-file dependency graph, including protocol-specific signing and playback encryption. Flattening it without porting and fixtures would produce a broken or unsafe module. This directory is deliberately a porting record rather than a placeholder module.

## License

GPL-3.0-only. Source provenance and original license are preserved in `upstream/jackotom-hongguo-drama/LICENSE`.
