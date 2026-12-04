# Hongguo App dynamic strategy adapter

**Status: unified Goja development entrypoint implemented; automated fixture tests are in place. Not yet signed, published, or verified against live App traffic on a physical phone / Android TV.**

The upstream implementation is derived from `jackotom/hongguo-drama` and remains GPL-3.0-only. The App source is packaged as an independently installed JSSDK module; it is not compiled into the Flutter APK.

## Installable module layout

- `main.js` is the single synchronous Goja entrypoint. It bundles the helper modules through a local CommonJS-style loader and exposes:
  - `search`, `suggestions`
  - `validCategory`, `categories`, `catalogPage`
  - `rankingPage`
  - `detail`, `resolveMedia`
  - `devices`, `resetDevice`, `sourcePolicyStatus`
- `manifest.template.json` declares the module ID, runtime, HTTPS host allow-list, capabilities and ranking boards. The main.js digest and package signature are intentionally placeholders until a release candidate is approved.
- Helper sources remain separated for review and tests; the generated Goja entrypoint contains their bundled snapshot.

## Implemented App flow

1. **Anonymous device registration and reset**
   - Uses a generated anonymous device profile only; does not read account cookies, login tokens, or Authorization headers.
   - The JSSDK native Host stores this identity in provider-local volatile memory shared by all Goja VMs.
   - Reset clears the shared value; other VMs invalidate stale local caches and obtain a fresh identity on the next request.
   - It is not written to the persistent module state store and is separate from OpenHongguo identity.

2. **Search and suggestions**
   - App request signer and response parser are ported to Goja-compatible byte helpers.
   - Search sends the official App signed request and retains large IDs as decimal strings.
   - Suggestions currently use local recent search terms; they are not represented as remote server suggestions.

3. **Categories and rankings**
   - Supports 真人短劇、漫劇、AI 短劇 categories and four ranking boards.
   - Category pagination retains its session/cursor data.
   - Comic entries are marked as a reading experience, not falsely advertised as video.

4. **Details and episodes**
   - Uses the App V5-signed detail endpoint and anonymous device profile.
   - Validates the returned series ID, episode IDs, duplicates and episode completeness.
   - Locked episodes remain marked as locked.

5. **Playback and quality**
   - Uses the App V5-signed preload/model routes and the signed policy pack's allow-listed route overrides.
   - Validates HTTPS media hosts and accepts only supported H.264/HEVC renditions with dimensions that can be checked.
   - Explicit 720p/1080p requests do not silently downgrade.
   - Protected/encrypted streams without a supported content-key hand-off are rejected instead of being labelled playable.
   - HTTP 403/429 and explicit access denial are not bypassed by switching sources.

6. **Provider isolation**
   - The App provider only calls the official App dynamic strategy and its own signed endpoints.
   - It never switches to the official website, another installed JS source or SDK Helper when search, detail, rankings or playback fails.
   - The public website is a separate `hongguo-official-web` provider with its own module ID and runtime state. The JSSDK user selects it explicitly for search, or playback ordering invokes it as a separate resolver.
   - An App 403/429, unsupported rendition, missing content key or other error is returned as an App-source diagnostic. The JSSDK playback coordinator may then attempt the next enabled playback resolver only because the user enabled that separate playback policy.

7. **Dynamic source policy**
   - The policy client accepts signed data only; it never downloads or executes remote JavaScript.
   - It verifies Ed25519 signatures, canonical JSON, key ID, revision, issue/expiry times, route IDs, HTTPS hosts and safe request fields.
   - It retains the last-known-good policy and supports explicit rollback.

## Automated verification

- Node contract tests cover deterministic request-signature vectors, App search/catalogue parsing, policy-pack validation, quality selection and protected-media rejection.
- Goja runtime tests execute the bundled `main.js` and exercise anonymous registration, search, local suggestions, categories, detail, episode ordering, 720p playback resolution and reset/re-registration using a mocked Host.
- Core JSSDK Go tests cover Ed25519 verification and provider-wide volatile state shared between Goja VMs.
- These tests use fixed fixtures. They do not prove that live App endpoints currently accept the profile, that every account/region can access every title, or that a physical device can decode every returned rendition.

## Remaining release gates

1. Obtain a passing CI run for the current JSSDK core and module branch heads.
2. Validate the latest upstream source snapshot and refresh the bundle from helper sources deterministically.
3. Test live search, category/ranking, details, episode lists and legal public playback on a physical Android phone and Android TV; record sanitized request status, returned quality and player result.
4. Verify reset causes a new anonymous identity on both devices and across all provider VMs.
5. Confirm native player codec/key hand-off. Any unsupported encrypted stream remains blocked.
6. Generate the module file digest, sign the manifest with the configured release key, and publish only as a candidate after tests pass.
7. Build and checksum a Debug APK for device installation. Do not create a production signature or official release until the owner explicitly approves.

## Tracked upstream dependencies

- `src/native/app-source.js`: App request construction and metadata/playback flow.
- `src/native/hongguo-app-search.js` and `src/native/hongguo-app-catalog.js`: search, categories and rankings.
- `src/native/playback-device.js`: anonymous playback-device registration.
- `src/native/source-policy.js`: per-route policy.
- `src/native/sm3.js`, `src/native/playback-v5.js`, `src/native/playback-signature.js`: signing primitives.
- `src/native/sdk-playback.js`: playback normalization and quality selection.

Pinned upstream snapshot and provenance are recorded in `upstream/UPSTREAM.lock.json`. Keep the GPL-3.0-only license and attribution with all derived source.

## Security and privacy constraints

- Never import or persist a signed-in account identity, session cookie or bearer token.
- Never bypass a 403/429, VIP restriction, protected playback, or unavailable content key.
- Never execute remote JavaScript policy.
- Do not log full device IDs, signatures, cookies, authorization headers or full signed URLs in user-facing diagnostics.

## License

GPL-3.0-only. Source provenance and original license are preserved in `upstream/jackotom-hongguo-drama/LICENSE`.
