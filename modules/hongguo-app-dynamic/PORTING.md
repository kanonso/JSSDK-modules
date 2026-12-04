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
- `search.js` ports App search response normalization, including album/series identity, HEIC cover filtering, 64-bit IDs retained as strings, and pagination cursors.
- Fixed GB/T 32905 and byte/protobuf/query-encoding vectors plus App search fixtures are covered by both Node contract tests and Goja runtime tests.
- This is only a primitive milestone; no App request signer or App endpoint is yet implemented, and the App source is not installable.

## Progress: App search request signer ported

- Added a Goja-compatible port of the upstream App search request signer, including the branch-0 request selection, x-Gorgon, Helios, Medusa, SM3 and custom byte/AES transformations.
- Replaced Node Buffer/crypto access with Uint8Array-backed byte helpers and JSSDK Host MD5/random/base64/UTF-8 functions.
- The Node contract test compares the entire generated URL and signature header map against the pinned upstream implementation under deterministic time/random inputs.
- A Goja runtime test exercises the same signer and validates the accepted signature branch and required App headers.
- Search transport and anonymous device registration are still separate integration steps; this signer milestone alone does not make the App source installable.

## Progress: App play-model route and quality selection adapter ported

- Added V5-signed anonymous play-model requests using the official preload and model endpoints; route policy overrides are applied only to the seven allow-listed strategy IDs.
- Supports strict HTTPS CDN validation and returns only H.264/HEVC renditions with verified dimensions; auto prefers the best supported tier, while 720p/1080p requests do not silently downgrade.
- Stops on upstream 403/429 and refuses Spade/encrypted streams until the native player has an explicit content-key hand-off; it does not pretend those URLs are directly playable.
- Automated tests cover request signing hand-off, route invocation, CDN allow-list and rendition selection. A real App response and end-to-end native player test remain outstanding.

## Progress: App detail and episode list client ported

- Added the official App V5-signed video-detail POST using the anonymous process-scoped device identity.
- Preserves large numeric series/episode IDs as decimal strings; validates the returned series ID, episode IDs, duplicate episodes and completeness.
- Returns sorted chapters and marks App-disabled episodes as locked; no website or account cookie is added to App requests.
- Automated tests verify gzip payload profile, V5 header passthrough, large episode identifiers and episode ordering.
- Play-model routes and stream decoding are separate remaining work.

## Progress: Unified Goja entrypoint integrated

- Added `main.js` for the independent App source module and a package manifest template.
- Bundles the Goja helpers through a local module loader (no Node/Electron runtime) and exposes search, suggestions, categories, rankings, detail, media resolution and device reset.
- App remains the primary source; official website public pages/SEO media are used only as a fallback. Explicit App access denial, 403/429 and protected chapters stop instead of rotating around restrictions.
- A combined test now covers anonymous registration, App search, category, details, episode ordering, model request/720p resolution and device reset/re-registration.
- The entrypoint is still an unsigned development template until the live network + phone/Android TV checks pass.

## Progress: V5 playback signer ported

- Ported the upstream V5 hash branch selection, F13 digest, protocol-specific CarrierV5 transform, Helios, Medusa and final signed-request construction to Goja.
- Node Buffer/crypto/zlib dependencies are replaced by the existing Uint8Array and JSSDK Host MD5/random/gunzip/URL APIs.
- Automated tests run all 32 upstream F13 vectors and four CarrierV5 permutation vectors, plus a final signed request smoke vector.
- This is the signing primitive only; App detail and play-model HTTP routes, URL/key normalization, media engine integration and physical device playback remain to be completed.

## Progress: App catalogue and rankings adapter ported

- Added a synchronous Goja-compatible App catalogue adapter using the verified metadata request signer.
- Supports 真人短劇、漫劇、AI 短劇 categories; the four official App ranking boards are declared in the module manifest.
- Parses App category selectors, episode counts, tags and cursor-based pagination; persists only short-lived catalogue pagination state, never device identity or account credentials.
- Comic reading is explicitly marked as a non-video experience and is not returned as playable media.
- Unit coverage checks category pagination/session cursors, ranking normalization, unsupported comic behavior, and absence of account cookies.
- This adapter is not yet the signed installable module entrypoint; public details/media resolution still use the separate official website adapter, pending full playback-route port.

## Progress: signed dynamic-policy client ported

- Added `source-pack.js`, a Goja-compatible data-only client for the upstream Ed25519-signed `hongguo-playback` policy envelope.
- Verifies the exact decoded payload bytes with the two pinned Ed25519 public keys, then checks canonical JSON, key ID, format, revision, issue/expiry times and the seven supported route IDs.
- Enforces HTTPS-only `fqnovel.com` / `snssdk.com` destinations, rejects redirects, protected identity/time query overrides and unsafe headers.
- Supports a six-hour refresh interval, mirror fallback, per-module persisted state, last-known-good retention, explicit rollback and suppression of automatic re-application after rollback.
- The helper is tested against the real upstream signed policy envelope and generated test signatures. It is a policy-data client only: the App request signer and playback endpoints are still not implemented, so this does not yet make an installable or playable App source.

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
