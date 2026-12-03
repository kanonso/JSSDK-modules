#!/usr/bin/env python3
"""Validate JSSDK module repository metadata and detached index signature."""
import json
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
INDEX = ROOT / "index.json"
SIGNATURE = ROOT / "index.sig"
KEY_ID = "kanonso-jssdk-modules-2026"
REPOSITORY_ID = "kanonso-jssdk-modules"
PUBLIC_KEY = ROOT / "keys" / f"{KEY_ID}.pem"
MAX_INDEX = 2 * 1024 * 1024
MAX_PACKAGE = 64 * 1024 * 1024
MAX_VALIDITY_SECONDS = 7 * 24 * 60 * 60
SEMVER = re.compile(r"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$")
SHA256 = re.compile(r"^[0-9a-f]{64}$")


def fail(message):
    raise SystemExit(f"ERROR: {message}")


def reject_duplicate_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            fail(f"duplicate JSON key: {key}")
        result[key] = value
    return result


def parse_time(value, field):
    if not isinstance(value, str):
        fail(f"{field} must be an ISO-8601 string")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        fail(f"{field} is not valid ISO-8601")
    if parsed.tzinfo is None:
        fail(f"{field} must include a timezone")
    return parsed.astimezone(timezone.utc)


def valid_semver(value):
    if not isinstance(value, str):
        return False
    match = SEMVER.fullmatch(value)
    if not match:
        return False
    prerelease = match.group(4) or ""
    for identifier in prerelease.split(".") if prerelease else ():
        if identifier.isdigit() and len(identifier) > 1 and identifier.startswith("0"):
            return False
    return True


def main():
    if not INDEX.exists():
        print("Bootstrap only: index.json is not published yet; no unsigned index will be accepted.")
        return
    if not SIGNATURE.is_file():
        fail("index.json exists but index.sig is missing")
    if INDEX.stat().st_size > MAX_INDEX:
        fail("index.json exceeds 2 MiB")
    if not PUBLIC_KEY.is_file():
        fail(f"trusted public key missing: {PUBLIC_KEY}")

    try:
        data = json.loads(INDEX.read_bytes().decode("utf-8"), object_pairs_hook=reject_duplicate_keys,
                          parse_constant=lambda value: fail(f"invalid JSON constant: {value}"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        fail(f"index.json is not valid UTF-8 JSON: {exc}")

    if not isinstance(data, dict) or set(data) != {"schemaVersion", "repositoryId", "signingKeyId", "generatedAt", "expiresAt", "modules"}:
        fail("index has missing or unknown top-level fields")
    if type(data["schemaVersion"]) is not int or data.get("schemaVersion") != 1 or data.get("repositoryId") != REPOSITORY_ID:
        fail("schemaVersion or repositoryId mismatch")
    if data.get("signingKeyId") != KEY_ID:
        fail("signingKeyId mismatch")

    generated = parse_time(data.get("generatedAt"), "generatedAt")
    expires = parse_time(data.get("expiresAt"), "expiresAt")
    now = datetime.now(timezone.utc)
    if generated.timestamp() > now.timestamp() + 300:
        fail("generatedAt is too far in the future")
    if expires <= now or expires <= generated:
        fail("index is expired or expiry does not follow generation")
    if (expires - generated).total_seconds() > MAX_VALIDITY_SECONDS:
        fail("index validity exceeds seven days")

    modules = data.get("modules")
    if not isinstance(modules, list):
        fail("modules must be an array")
    seen = set()
    for item in modules:
        if not isinstance(item, dict):
            fail("each module release must be an object")
        required = ("id", "name", "description", "adult", "version", "apiVersion", "runtime", "minAppVersion",
                    "packageUrl", "packageSha256", "packageSize", "signingKeyId",
                    "channel", "publishedAt", "changelog")
        missing = [key for key in required if key not in item]
        if missing:
            fail(f"release missing fields: {', '.join(missing)}")
        module_id = item["id"]
        if not isinstance(module_id, str) or not re.fullmatch(r"[a-z][a-z0-9._-]{1,63}", module_id):
            fail("invalid module id")
        if module_id in seen:
            fail(f"duplicate module id: {module_id}")
        seen.add(module_id)
        if not isinstance(item["name"], str) or not item["name"].strip() or len(item["name"]) > 120:
            fail(f"invalid module name: {module_id}")
        if type(item["adult"]) is not bool:
            fail(f"adult must be a boolean: {module_id}")
        if not isinstance(item["description"], str) or len(item["description"]) > 2000:
            fail(f"invalid module description: {module_id}")
        if not valid_semver(item["version"]):
            fail(f"invalid SemVer version: {module_id}")
        if not valid_semver(item["minAppVersion"]):
            fail(f"invalid minAppVersion: {module_id}")
        if type(item["apiVersion"]) is not int or item["apiVersion"] != 1:
            fail(f"unsupported API version: {module_id}")
        if item["runtime"] not in ("JAVASCRIPT", "WASM"):
            fail(f"unsupported runtime: {module_id}")
        if item["channel"] not in ("stable", "beta"):
            fail(f"unsupported channel: {module_id}")
        if item["signingKeyId"] != KEY_ID:
            fail(f"untrusted module signer: {module_id}")
        if not isinstance(item["packageSha256"], str) or not SHA256.fullmatch(item["packageSha256"]):
            fail(f"invalid SHA-256: {module_id}")
        if type(item["packageSize"]) is not int or not 1 <= item["packageSize"] <= MAX_PACKAGE:
            fail(f"invalid package size: {module_id}")
        if not isinstance(item["packageUrl"], str):
            fail(f"package URL must be a string: {module_id}")
        try:
            url = urlsplit(item["packageUrl"])
            port = url.port
        except ValueError:
            fail(f"invalid package URL: {module_id}")
        if url.scheme != "https" or url.hostname != "raw.githubusercontent.com":
            fail(f"package URL must use the raw.githubusercontent.com HTTPS host: {module_id}")
        if url.username or url.password or port not in (None, 443) or url.query or url.fragment:
            fail(f"package URL contains disallowed components: {module_id}")
        expected_path = f"/kanonso/JSSDK-modules/main/modules/{module_id}/{item['version']}.zip"
        if url.path != expected_path:
            fail(f"package URL path does not match module id/version: {module_id}")
        parse_time(item["publishedAt"], f"{module_id}.publishedAt")
        if not isinstance(item["changelog"], str):
            fail(f"changelog must be a string: {module_id}")

    result = subprocess.run(
        ["openssl", "dgst", "-sha256", "-verify", str(PUBLIC_KEY),
         "-signature", str(SIGNATURE), str(INDEX)],
        text=True, capture_output=True, check=False,
    )
    if result.returncode != 0:
        fail(f"index signature verification failed: {result.stderr.strip() or result.stdout.strip()}")
    print(f"Valid signed repository index: {len(modules)} module release(s)")


if __name__ == "__main__":
    main()
