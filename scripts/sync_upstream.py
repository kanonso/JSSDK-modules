#!/usr/bin/env python3
"""Refresh pinned GPL-3.0 upstream snapshots; reviewed adapters remain separate."""
import json
import subprocess
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCK = ROOT / "upstream" / "UPSTREAM.lock.json"
OWNER_REPO = "jackotom/hongguo-drama"
BRANCH = "main"
USER_AGENT = "JSSDK-module-upstream-sync/1.0"

def request_bytes(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=45) as response:
        if response.status != 200:
            raise RuntimeError(f"HTTP {response.status}: {url}")
        data = response.read(16 * 1024 * 1024 + 1)
        if len(data) > 16 * 1024 * 1024:
            raise RuntimeError(f"Upstream file exceeds 16 MiB: {url}")
        return data

def latest_commit():
    output = subprocess.check_output(
        ["git", "ls-remote", f"https://github.com/{OWNER_REPO}.git", f"refs/heads/{BRANCH}"],
        text=True, timeout=45,
    ).strip()
    if not output:
        raise RuntimeError("Cannot resolve upstream main ref")
    return output.split()[0]

def commit_date(sha):
    payload = json.loads(request_bytes(f"https://api.github.com/repos/{OWNER_REPO}/commits/{sha}"))
    return payload["commit"]["committer"]["date"]

def main():
    lock = json.loads(LOCK.read_text(encoding="utf-8"))
    sha = latest_commit()
    files = lock.get("trackedFiles")
    if not isinstance(files, list) or not files:
        raise RuntimeError("UPSTREAM.lock.json has no trackedFiles array")
    snapshot_root = ROOT / "upstream" / "jackotom-hongguo-drama"
    for relative in files:
        if not isinstance(relative, str) or relative.startswith("/") or ".." in Path(relative).parts:
            raise RuntimeError(f"Unsafe tracked path: {relative!r}")
        url = f"https://raw.githubusercontent.com/{OWNER_REPO}/{sha}/{relative}"
        data = request_bytes(url)
        destination = snapshot_root / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
        print(f"Updated {relative} ({len(data)} bytes)")
    lock["commit"] = sha
    lock["commitDate"] = commit_date(sha)
    lock["syncedAt"] = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    LOCK.write_text(json.dumps(lock, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Synced {OWNER_REPO}@{sha}")

if __name__ == "__main__":
    main()
