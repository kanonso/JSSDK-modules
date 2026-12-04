#!/usr/bin/env python3
"""Regenerate the single-file Goja bundle from reviewed helper sources.

Run from repository root:
    python3 scripts/build_hongguo_app_bundle.py
"""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
BUNDLE = ROOT / "modules/hongguo-app-dynamic/main.js"
FACTORIES = {
    "sm3": ROOT / "modules/hongguo-app-dynamic/sm3.js",
    "search-signature": ROOT / "modules/hongguo-app-dynamic/search-signature.js",
    "search": ROOT / "modules/hongguo-app-dynamic/search.js",
    "source-pack": ROOT / "modules/hongguo-app-dynamic/source-pack.js",
    "device": ROOT / "modules/hongguo-app-dynamic/device.js",
    "app-client": ROOT / "modules/hongguo-app-dynamic/app-client.js",
    "catalog-client": ROOT / "modules/hongguo-app-dynamic/catalog-client.js",
    "detail-client": ROOT / "modules/hongguo-app-dynamic/detail-client.js",
    "playback-v5": ROOT / "modules/hongguo-app-dynamic/playback-v5.js",
    "playback-client": ROOT / "modules/hongguo-app-dynamic/playback-client.js",
}

def remove_factory(bundle: str, name: str) -> str:
    marker = f'__factories["{name}"]=function(module,exports,host,moduleLoad){{'
    start = bundle.find(marker)
    if start < 0:
        return bundle
    end = bundle.find("\n\n};\n", start)
    if end < 0:
        end = bundle.find("\n\n};\n\nfunction __createLoader", start)
    if end < 0:
        raise SystemExit(f"missing factory terminator: {name}")
    return bundle[:start] + bundle[end + 5:]


def replace_factory(bundle: str, name: str, source: str) -> str:
    marker = f'__factories["{name}"]=function(module,exports,host,moduleLoad){{'
    start = bundle.find(marker)
    if start < 0:
        raise SystemExit(f"missing factory: {name}")
    end = bundle.find("\n\n};\n__factories[", start)
    if end < 0:
        end = bundle.find("\n\n};\nfunction __createLoader", start)
    if end < 0:
        end = bundle.find("\n\n};", start)
    if end < 0:
        raise SystemExit(f"missing factory terminator: {name}")
    replacement = marker + "\n" + source.rstrip() + "\n\n};"
    return bundle[:start] + replacement + bundle[end + 4:]

def build() -> str:
    bundle = BUNDLE.read_text(encoding="utf-8")
    # The official website is a separately installed provider module. It must
    # never be embedded into the App provider as a hidden fallback.
    bundle = remove_factory(bundle, "official-web")
    for name, path in FACTORIES.items():
        bundle = replace_factory(bundle, name, path.read_text(encoding="utf-8"))
    return bundle

def main() -> None:
    generated = build()
    if "--check" in sys.argv:
        current = BUNDLE.read_text(encoding="utf-8")
        if generated != current:
            raise SystemExit("ERROR: main.js is stale; run scripts/build_hongguo_app_bundle.py")
        print(f"Verified {BUNDLE.relative_to(ROOT)} matches {len(FACTORIES)} helper sources")
        return
    BUNDLE.write_text(generated, encoding="utf-8")
    print(f"Updated {BUNDLE.relative_to(ROOT)} from {len(FACTORIES)} source modules")

if __name__ == "__main__":
    main()
