#!/usr/bin/env python3
"""Validate Goja source modules and their developer-only manifest templates."""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KEY_ID = "kanonso-jssdk-modules-2026"

def fail(message):
    raise SystemExit("ERROR: " + message)

def main():
    modules = sorted((ROOT / "modules").glob("*/main.js"))
    if not modules:
        fail("no module entrypoints found")
    for entry in modules:
        module_dir = entry.parent
        manifest_path = module_dir / "manifest.template.json"
        if not manifest_path.is_file():
            fail(f"{module_dir.name}: missing manifest.template.json")
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            fail(f"{module_dir.name}: invalid manifest template: {exc}")
        required = ("id", "name", "description", "adult", "version", "apiVersion",
                    "runtime", "entryPoint", "allowedDomains", "capabilities",
                    "signingKeyId", "files")
        missing = [key for key in required if key not in manifest]
        if missing:
            fail(f"{module_dir.name}: manifest template missing {', '.join(missing)}")
        if manifest["id"] != module_dir.name:
            fail(f"{module_dir.name}: manifest id mismatch")
        if manifest["adult"] is not False:
            fail(f"{module_dir.name}: adult must be explicitly false")
        if manifest["runtime"] != "JAVASCRIPT" or manifest["apiVersion"] != 1:
            fail(f"{module_dir.name}: unsupported runtime or apiVersion")
        if manifest["entryPoint"] != "main.js" or manifest["signingKeyId"] != KEY_ID:
            fail(f"{module_dir.name}: unexpected entry point or signer")
        if manifest["files"].get("main.js") != "<GENERATE_SHA256_BEFORE_SIGNING>":
            fail(f"{module_dir.name}: template must retain the explicit SHA-256 placeholder")
        result = subprocess.run(["node", "--check", str(entry)], text=True, capture_output=True)
        if result.returncode:
            fail(f"{entry}: JavaScript syntax check failed: {result.stderr.strip()}")
        source = entry.read_text(encoding="utf-8")
        for banned in ("require(", "Buffer.", "process.", "axios.", "electron."):
            if banned in source:
                fail(f"{entry}: Goja module must not depend on Node/Electron API {banned}")
        print(f"Validated Goja source module: {module_dir.name}")
    bundle_check = subprocess.run(
        ["python3", str(ROOT / "scripts" / "build_hongguo_app_bundle.py"), "--check"],
        text=True, capture_output=True
    )
    if bundle_check.returncode:
        fail("Goja App bundle is stale: " + (bundle_check.stderr.strip() or bundle_check.stdout.strip()))
    print(bundle_check.stdout.strip())

    policy_helper = ROOT / "modules" / "hongguo-app-dynamic" / "source-pack.js"
    result = subprocess.run(["node", "--check", str(policy_helper)], text=True, capture_output=True)
    if result.returncode:
        fail(f"{policy_helper}: source policy helper syntax check failed: {result.stderr.strip()}")
    for helper_name in ("search-signature.js", "search.js", "source-pack.js", "device.js", "app-client.js", "catalog-client.js", "playback-v5.js", "detail-client.js", "playback-client.js"):
        helper = ROOT / "modules" / "hongguo-app-dynamic" / helper_name
        result = subprocess.run(["node", "--check", str(helper)], text=True, capture_output=True)
        if result.returncode:
            fail(f"{helper}: Goja helper syntax check failed: {result.stderr.strip()}")
    signer = ROOT / "modules" / "hongguo-app-dynamic" / "search-signature.js"
    result = subprocess.run(["node", "--check", str(signer)], text=True, capture_output=True)
    if result.returncode:
        fail(f"{signer}: App search signer syntax check failed: {result.stderr.strip()}")
    signer_source = signer.read_text(encoding="utf-8")
    for banned in ("require(", "Buffer.", "process."):
        if banned in signer_source:
            fail(f"App search signer must not depend on Node API {banned}")
    test = ROOT / "scripts" / "test_modules.cjs"
    result = subprocess.run(["node", str(test)], text=True, capture_output=True)
    if result.returncode:
        fail("module contract tests failed: " + (result.stderr.strip() or result.stdout.strip()))
    print(result.stdout.strip())

if __name__ == "__main__":
    main()
