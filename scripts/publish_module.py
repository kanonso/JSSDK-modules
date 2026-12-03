#!/usr/bin/env python3
"""Offline signer for JSSDK v1 module ZIP packages and repository indexes."""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import tempfile
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
KEY_ID = "kanonso-jssdk-modules-2026"
REPO_ID = "kanonso-jssdk-modules"
MAX_PACKAGE = 64 * 1024 * 1024
MAX_MANIFEST = 64 * 1024
MAX_INDEX = 2 * 1024 * 1024
MAX_INDEX_VALIDITY = timedelta(days=7)
CAPABILITIES = {"search", "account", "suggestions", "recommendations", "danmaku", "devices",
                "rankings", "seasons", "cover", "metadata", "catalogState", "mediaAuth"}
SEMVER = re.compile(r"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$")
SAFE_PATH = re.compile(r"^[A-Za-z0-9._/-]+$")
MANIFEST_FIELDS = {"id", "name", "description", "adult", "version", "apiVersion", "runtime",
                   "entryPoint", "allowedDomains", "capabilities", "signingKeyId", "files"}
INDEX_FIELDS = {"schemaVersion", "repositoryId", "signingKeyId", "generatedAt", "expiresAt", "modules"}
RELEASE_FIELDS = {"id", "name", "description", "adult", "version", "apiVersion", "runtime",
                  "minAppVersion", "packageUrl", "packageSha256", "packageSize", "signingKeyId",
                  "channel", "publishedAt", "changelog"}


def fail(message: str) -> None:
    raise ValueError(message)


def strict_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            fail(f"duplicate JSON key: {key}")
        result[key] = value
    return result


def parse_timestamp(value, field: str) -> datetime:
    if not isinstance(value, str):
        fail(f"{field} must be a timezone-aware ISO-8601 string")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        fail(f"{field} is not valid ISO-8601")
    if parsed.tzinfo is None:
        fail(f"{field} must include a timezone")
    return parsed.astimezone(timezone.utc)


def canonical(value) -> bytes:
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")


def valid_semver(value) -> bool:
    if not isinstance(value, str):
        return False
    match = SEMVER.fullmatch(value)
    if not match:
        return False
    return not any(part.isdigit() and len(part) > 1 and part.startswith("0")
                   for part in (match.group(4) or "").split("."))


def safe_path(value) -> bool:
    if not isinstance(value, str) or not value or value.startswith("/") or value.endswith("/"):
        return False
    if "\\" in value or "\x00" in value or "//" in value or not SAFE_PATH.fullmatch(value):
        return False
    parts = value.split("/")
    return all(part not in ("", ".", "..") for part in parts) and str(PurePosixPath(value)) == value


def openssl(args: list[str]) -> bytes:
    try:
        result = subprocess.run(["openssl", *args], check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    except FileNotFoundError:
        fail("OpenSSL is required for offline signing")
    except subprocess.CalledProcessError as exc:
        message = exc.stderr.decode("utf-8", "replace").strip()
        fail(f"OpenSSL operation failed: {message or 'unknown error'}")
    return result.stdout


def check_key(private_key: Path, public_key: Path, root: Path) -> None:
    private_key = private_key.resolve(strict=True)
    public_key = public_key.resolve(strict=True)
    root = root.resolve()
    if private_key == root or root in private_key.parents:
        fail("private key must be stored outside the repository")
    private_public = openssl(["pkey", "-in", str(private_key), "-pubout", "-outform", "DER"])
    trusted_public = openssl(["pkey", "-pubin", "-in", str(public_key), "-outform", "DER"])
    if private_public != trusted_public:
        fail("offline private key does not match the repository's trusted public key")


def sign(data: bytes, private_key: Path) -> bytes:
    with tempfile.TemporaryDirectory(prefix="jssdk-sign-") as directory:
        source, signature = Path(directory) / "data.bin", Path(directory) / "data.sig"
        source.write_bytes(data)
        openssl(["dgst", "-sha256", "-sign", str(private_key), "-out", str(signature), str(source)])
        return signature.read_bytes()


def verify(data: bytes, signature: bytes, public_key: Path) -> None:
    with tempfile.TemporaryDirectory(prefix="jssdk-verify-") as directory:
        source, sig = Path(directory) / "data.bin", Path(directory) / "data.sig"
        source.write_bytes(data)
        sig.write_bytes(signature)
        openssl(["dgst", "-sha256", "-verify", str(public_key), "-signature", str(sig), str(source)])


def read_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=strict_object,
                          parse_constant=lambda value: fail(f"invalid JSON constant: {value}"))
    except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as exc:
        fail(f"invalid UTF-8 JSON in {path.name}: {exc}")


def validate_manifest(manifest: dict) -> None:
    missing = MANIFEST_FIELDS - manifest.keys()
    unknown = manifest.keys() - MANIFEST_FIELDS - {"mediaAuthPaths"}
    if missing or unknown:
        fail(f"manifest fields invalid; missing={sorted(missing)}, unknown={sorted(unknown)}")
    module_id = manifest["id"]
    if not isinstance(module_id, str) or not re.fullmatch(r"[a-z][a-z0-9._-]{1,63}", module_id):
        fail("invalid module id")
    if not isinstance(manifest["name"], str) or not manifest["name"].strip() or len(manifest["name"]) > 120:
        fail("invalid module name")
    if not isinstance(manifest["description"], str) or len(manifest["description"]) > 2000:
        fail("invalid module description")
    if type(manifest["adult"]) is not bool:
        fail("adult must be a JSON boolean")
    if not valid_semver(manifest["version"]):
        fail("invalid SemVer module version")
    if type(manifest["apiVersion"]) is not int or manifest["apiVersion"] != 1 or manifest["runtime"] not in ("JAVASCRIPT", "WASM"):
        fail("unsupported API version or runtime")
    if manifest["signingKeyId"] != KEY_ID:
        fail("manifest signingKeyId does not match trusted key")
    if not safe_path(manifest["entryPoint"]):
        fail("invalid entryPoint path")
    domains = manifest["allowedDomains"]
    if not isinstance(domains, list) or len(domains) > 128 or any(not isinstance(x, str) for x in domains):
        fail("allowedDomains must be an array of strings")
    if len(domains) != len(set(domains)):
        fail("allowedDomains contains duplicates")
    for domain in domains:
        if len(domain) > 256 or not re.fullmatch(r"(?:\*\.)?[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?", domain) or ".." in domain:
            fail(f"invalid allowed domain: {domain!r}")
    capabilities = manifest["capabilities"]
    if not isinstance(capabilities, list) or len(capabilities) > 64 or any(not isinstance(x, str) for x in capabilities):
        fail("capabilities must be an array of strings")
    if len(capabilities) != len(set(capabilities)) or any(x not in CAPABILITIES for x in capabilities):
        fail("capabilities contains duplicates or an unsupported Host API")
    paths = manifest.get("mediaAuthPaths")
    if ("mediaAuth" in capabilities) != (isinstance(paths, list) and len(paths) > 0):
        fail("mediaAuth requires non-empty mediaAuthPaths, and mediaAuthPaths is forbidden otherwise")
    if paths is not None:
        if not isinstance(paths, list) or any(not isinstance(x, str) for x in paths) or len(paths) != len(set(paths)):
            fail("mediaAuthPaths must be a unique array of strings")
        for value in paths:
            if (not value.startswith("/") or value.endswith("/") or len(value) > 1024 or
                    any(x in value for x in ("\\", "?", "#", "//")) or
                    any(x in (".", "..") for x in value.split("/"))):
                fail(f"invalid mediaAuth path: {value!r}")


def build_package(module_dir: Path, private_key: Path) -> tuple[dict, bytes]:
    manifest_path = module_dir / "manifest.json"
    if not manifest_path.is_file():
        fail("module source directory must contain manifest.json")
    manifest = read_json(manifest_path)
    if not isinstance(manifest, dict):
        fail("manifest must be a JSON object")
    validate_manifest(manifest)
    payload = {}
    total = 0
    for path in sorted(module_dir.rglob("*")):
        if path.is_symlink():
            fail(f"symbolic links are forbidden: {path.relative_to(module_dir)}")
        if path.is_dir():
            continue
        name = path.relative_to(module_dir).as_posix()
        if name == "manifest.json":
            continue
        if name == "manifest.sig":
            fail("source directory must not contain a pre-existing manifest.sig")
        if not safe_path(name):
            fail(f"unsafe payload path: {name!r}")
        data = path.read_bytes()
        if re.search(rb"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----", data[:2048]):
            fail(f"private-key material is forbidden in module payload: {name}")
        total += len(data)
        if total > MAX_PACKAGE or len(payload) >= 4094:
            fail("module payload exceeds size or file-count limit")
        payload[name] = data
    if not payload or manifest["entryPoint"] not in payload:
        fail("module must contain payload and its entryPoint")
    manifest = dict(manifest)
    manifest["files"] = {name: hashlib.sha256(data).hexdigest() for name, data in sorted(payload.items())}
    raw = canonical(manifest)
    if len(raw) > MAX_MANIFEST:
        fail("manifest exceeds 64 KiB")
    manifest_sig = base64.b64encode(sign(raw, private_key)) + b"\n"
    import io
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        entries = [("manifest.json", raw), ("manifest.sig", manifest_sig), *sorted(payload.items())]
        for name, data in entries:
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = (0o100644 & 0xFFFF) << 16
            archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    package = buffer.getvalue()
    if len(package) > MAX_PACKAGE:
        fail("signed ZIP exceeds 64 MiB")
    return manifest, package


def empty_index() -> dict:
    now = datetime.now(timezone.utc).replace(microsecond=0)
    return {"schemaVersion": 1, "repositoryId": REPO_ID, "signingKeyId": KEY_ID,
            "generatedAt": now.isoformat().replace("+00:00", "Z"),
            "expiresAt": (now + timedelta(days=6)).isoformat().replace("+00:00", "Z"), "modules": []}


def load_index(index_path: Path, sig_path: Path, public_key: Path) -> dict:
    if not index_path.exists() and not sig_path.exists():
        return empty_index()
    if not index_path.is_file() or not sig_path.is_file():
        fail("index.json and index.sig must both exist; refusing unsigned or partial index")
    raw = index_path.read_bytes()
    if len(raw) > MAX_INDEX:
        fail("existing index exceeds 2 MiB")
    verify(raw, sig_path.read_bytes(), public_key)
    index = read_json(index_path)
    if not isinstance(index, dict) or set(index) != INDEX_FIELDS or not isinstance(index["modules"], list):
        fail("existing signed index has invalid fields")
    if (type(index["schemaVersion"]) is not int or index["schemaVersion"] != 1 or
            index["repositoryId"] != REPO_ID or index["signingKeyId"] != KEY_ID):
        fail("existing signed index identity mismatch")
    generated = parse_timestamp(index["generatedAt"], "generatedAt")
    expires = parse_timestamp(index["expiresAt"], "expiresAt")
    now = datetime.now(timezone.utc)
    if generated > now + timedelta(minutes=5):
        fail("existing signed index generatedAt is too far in the future")
    if expires <= now or expires <= generated or expires - generated > MAX_INDEX_VALIDITY:
        fail("existing signed index is expired or its validity exceeds seven days")
    seen = set()
    for item in index["modules"]:
        if not isinstance(item, dict) or set(item) != RELEASE_FIELDS:
            fail("existing index contains an invalid release object")
        module_id = item["id"]
        if not isinstance(module_id, str) or not re.fullmatch(r"[a-z][a-z0-9._-]{1,63}", module_id) or module_id in seen:
            fail("existing index contains invalid or duplicate module id")
        seen.add(module_id)
        if (not isinstance(item["name"], str) or not item["name"].strip() or len(item["name"]) > 120 or
                type(item["adult"]) is not bool or not isinstance(item["description"], str) or len(item["description"]) > 2000):
            fail(f"invalid name/adult/description metadata for {module_id}")
        if not valid_semver(item["version"]) or not valid_semver(item["minAppVersion"]):
            fail(f"invalid SemVer in existing release {module_id}")
        if type(item["apiVersion"]) is not int or item["apiVersion"] != 1 or item["runtime"] not in ("JAVASCRIPT", "WASM"):
            fail(f"unsupported API/runtime in existing release {module_id}")
        if item["signingKeyId"] != KEY_ID or item["channel"] not in ("stable", "beta"):
            fail(f"invalid signer/channel in existing release {module_id}")
        digest, size = item["packageSha256"], item["packageSize"]
        if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest) or type(size) is not int or not 1 <= size <= MAX_PACKAGE:
            fail(f"invalid hash/size in existing release {module_id}")
        if not isinstance(item["packageUrl"], str):
            fail(f"invalid package URL in existing release {module_id}")
        try:
            parsed = urlsplit(item["packageUrl"])
            port = parsed.port
        except ValueError:
            fail(f"invalid package URL in existing release {module_id}")
        expected = f"/kanonso/JSSDK-modules/main/modules/{module_id}/{item['version']}.zip"
        if (parsed.scheme != "https" or parsed.hostname != "raw.githubusercontent.com" or
                port not in (None, 443) or parsed.path != expected or parsed.query or
                parsed.fragment or parsed.username or parsed.password):
            fail(f"invalid package URL in existing release {module_id}")
        if not isinstance(item["changelog"], str):
            fail(f"invalid publication metadata in existing release {module_id}")
        parse_timestamp(item["publishedAt"], f"{module_id}.publishedAt")
    return index


def write_signed_index(index: dict, index_path: Path, sig_path: Path, private_key: Path, public_key: Path) -> None:
    raw = canonical(index)
    if len(raw) > MAX_INDEX:
        fail("generated index exceeds 2 MiB")
    signature = sign(raw, private_key)
    verify(raw, signature, public_key)
    temp_index = index_path.with_suffix(".json.tmp")
    temp_sig = sig_path.with_suffix(".sig.tmp")
    temp_index.write_bytes(raw)
    temp_sig.write_bytes(signature)
    os.replace(temp_index, index_path)
    os.replace(temp_sig, sig_path)


def publish(repo: Path, module_dir: Path, private_key: Path, channel: str, min_app: str, changelog: str):
    repo = repo.resolve()
    private_key = private_key.resolve(strict=True)
    public_key = (repo / "keys" / f"{KEY_ID}.pem").resolve(strict=True)
    if private_key == repo or repo in private_key.parents:
        fail("private key must be stored outside the repository")
    private_pub = openssl(["pkey", "-in", str(private_key), "-pubout", "-outform", "DER"])
    trusted_pub = openssl(["pkey", "-pubin", "-in", str(public_key), "-outform", "DER"])
    if private_pub != trusted_pub:
        fail("offline private key does not match trusted public key")
    if channel not in ("stable", "beta") or not valid_semver(min_app):
        fail("invalid channel or minAppVersion")
    module_dir = module_dir.resolve(strict=True)
    if module_dir == private_key or module_dir in private_key.parents:
        fail("private key must not be stored inside the module source directory")
    manifest, package = build_package(module_dir, private_key)
    module_id, version = manifest["id"], manifest["version"]
    package_dir = repo / "modules" / module_id
    package_dir.mkdir(parents=True, exist_ok=True)
    package_path = package_dir / f"{version}.zip"
    if package_path.exists():
        fail("refusing to overwrite an existing versioned ZIP")
    index_path, sig_path = repo / "index.json", repo / "index.sig"
    index = load_index(index_path, sig_path, public_key)
    now = datetime.now(timezone.utc).replace(microsecond=0)
    published = now.isoformat().replace("+00:00", "Z")
    release = {
        "id": module_id, "name": manifest["name"], "description": manifest["description"],
        "adult": manifest["adult"], "version": version, "apiVersion": manifest["apiVersion"],
        "runtime": manifest["runtime"], "minAppVersion": min_app,
        "packageUrl": f"https://raw.githubusercontent.com/kanonso/JSSDK-modules/main/modules/{module_id}/{version}.zip",
        "packageSha256": hashlib.sha256(package).hexdigest(), "packageSize": len(package),
        "signingKeyId": KEY_ID, "channel": channel, "publishedAt": published, "changelog": changelog,
    }
    releases = [x for x in index["modules"] if x["id"] != module_id]
    releases.append(release)
    index.update({"schemaVersion": 1, "repositoryId": REPO_ID, "signingKeyId": KEY_ID,
                  "generatedAt": published, "expiresAt": (now + timedelta(days=6)).isoformat().replace("+00:00", "Z"),
                  "modules": sorted(releases, key=lambda x: x["id"])})
    # Verify both signatures before writing any release output.
    raw_index = canonical(index)
    index_sig = sign(raw_index, private_key)
    verify(raw_index, index_sig, public_key)
    package_tmp = package_path.with_suffix(".zip.tmp")
    package_tmp.write_bytes(package)
    os.replace(package_tmp, package_path)
    write_signed_index(index, index_path, sig_path, private_key, public_key)
    return package_path, index_path, sig_path


def refresh(repo: Path, private_key: Path):
    repo = repo.resolve()
    private_key = private_key.resolve(strict=True)
    public_key = (repo / "keys" / f"{KEY_ID}.pem").resolve(strict=True)
    if private_key == repo or repo in private_key.parents:
        fail("private key must be stored outside the repository")
    if openssl(["pkey", "-in", str(private_key), "-pubout", "-outform", "DER"]) != openssl(
            ["pkey", "-pubin", "-in", str(public_key), "-outform", "DER"]):
        fail("offline private key does not match trusted public key")
    index_path, sig_path = repo / "index.json", repo / "index.sig"
    if not index_path.is_file() or not sig_path.is_file():
        fail("--refresh-index requires an existing signed index; it will not create an empty release index")
    index = load_index(index_path, sig_path, public_key)
    now = datetime.now(timezone.utc).replace(microsecond=0)
    index["generatedAt"] = now.isoformat().replace("+00:00", "Z")
    index["expiresAt"] = (now + timedelta(days=6)).isoformat().replace("+00:00", "Z")
    write_signed_index(index, index_path, sig_path, private_key, public_key)
    return index_path, sig_path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--module-dir", type=Path)
    parser.add_argument("--private-key", required=True, type=Path)
    parser.add_argument("--channel", choices=("stable", "beta"), default="stable")
    parser.add_argument("--min-app-version", default="0.1.0")
    parser.add_argument("--changelog")
    parser.add_argument("--refresh-index", action="store_true")
    args = parser.parse_args()
    if args.refresh_index:
        if args.module_dir is not None or args.changelog is not None:
            parser.error("--refresh-index cannot be combined with --module-dir or --changelog")
        index, sig = refresh(ROOT, args.private_key)
        print(f"Refreshed: {index.relative_to(ROOT)} and {sig.relative_to(ROOT)}")
        return
    if args.module_dir is None or args.changelog is None:
        parser.error("--module-dir and --changelog are required unless --refresh-index is used")
    package, index, sig = publish(ROOT, args.module_dir, args.private_key, args.channel,
                                  args.min_app_version, args.changelog)
    print(f"Package: {package.relative_to(ROOT)}")
    print(f"Index: {index.relative_to(ROOT)}")
    print(f"Signature: {sig.relative_to(ROOT)}")
    print("No upload or Git commit was performed. Review and publish these files manually.")


if __name__ == "__main__":
    main()
