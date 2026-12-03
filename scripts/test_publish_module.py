from __future__ import annotations

import base64
import hashlib
import json
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path

from publish_module import KEY_ID, build_package, publish, refresh, safe_path, verify


class OfflinePublisherTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.repo = self.root / "repo"
        (self.repo / "keys").mkdir(parents=True)
        (self.repo / "modules").mkdir()
        self.private = self.root / "offline-private.pem"
        self.public = self.repo / "keys" / f"{KEY_ID}.pem"
        subprocess.run(["openssl", "ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", str(self.private)], check=True)
        subprocess.run(["openssl", "pkey", "-in", str(self.private), "-pubout", "-out", str(self.public)], check=True)
        self.module = self.root / "module"
        self.module.mkdir()
        manifest = {"id":"samplemod","name":"Sample Module","description":"Test package","adult":False,
                    "version":"1.2.3","apiVersion":1,"runtime":"JAVASCRIPT","entryPoint":"main.js",
                    "allowedDomains":[],"capabilities":["search"],"signingKeyId":KEY_ID,"files":{}}
        (self.module / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        (self.module / "main.js").write_text("module.exports = {};\n", encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def test_package_manifest_signature_and_payload_hash(self):
        manifest, package = build_package(self.module, self.private)
        with tempfile.TemporaryDirectory() as directory:
            archive_path = Path(directory) / "module.zip"
            archive_path.write_bytes(package)
            with zipfile.ZipFile(archive_path) as archive:
                raw = archive.read("manifest.json")
                signature = base64.b64decode(archive.read("manifest.sig"))
                verify(raw, signature, self.public)
                self.assertEqual(hashlib.sha256(archive.read("main.js")).hexdigest(), manifest["files"]["main.js"])

    def test_publish_and_refresh_signed_index(self):
        package, index, sig = publish(self.repo, self.module, self.private, "stable", "0.1.0", "Initial release")
        first = json.loads(index.read_text(encoding="utf-8"))
        verify(index.read_bytes(), sig.read_bytes(), self.public)
        self.assertEqual(first["modules"][0]["packageSize"], package.stat().st_size)
        self.assertEqual(first["modules"][0]["packageSha256"], hashlib.sha256(package.read_bytes()).hexdigest())
        index2, sig2 = refresh(self.repo, self.private)
        second = json.loads(index2.read_text(encoding="utf-8"))
        self.assertEqual(first["modules"], second["modules"])
        verify(index2.read_bytes(), sig2.read_bytes(), self.public)

    def test_key_mismatch_is_rejected(self):
        other = self.root / "other.pem"
        subprocess.run(["openssl", "ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", str(other)], check=True)
        with self.assertRaisesRegex(ValueError, "does not match"):
            publish(self.repo, self.module, other, "stable", "0.1.0", "test")

    def test_key_inside_repository_is_rejected(self):
        unsafe = self.repo / "private.pem"
        subprocess.run(["openssl", "ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", str(unsafe)], check=True)
        with self.assertRaisesRegex(ValueError, "outside the repository"):
            publish(self.repo, self.module, unsafe, "stable", "0.1.0", "test")

    def test_partial_index_is_rejected(self):
        (self.repo / "index.json").write_text("{}", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "both exist"):
            publish(self.repo, self.module, self.private, "stable", "0.1.0", "test")

    def test_refresh_requires_existing_signed_index(self):
        with self.assertRaisesRegex(ValueError, "requires an existing signed index"):
            refresh(self.repo, self.private)

    def test_existing_index_rejects_boolean_schema_version(self):
        publish(self.repo, self.module, self.private, "stable", "0.1.0", "test")
        index_path, sig_path = self.repo / "index.json", self.repo / "index.sig"
        index = json.loads(index_path.read_text(encoding="utf-8"))
        index["schemaVersion"] = True
        raw = (json.dumps(index, sort_keys=True, separators=(",", ":")) + "\\n").encode()
        index_path.write_bytes(raw)
        with tempfile.TemporaryDirectory() as directory:
            source, signature = Path(directory) / "index.json", Path(directory) / "index.sig"
            source.write_bytes(raw)
            subprocess.run(["openssl", "dgst", "-sha256", "-sign", str(self.private),
                            "-out", str(signature), str(source)], check=True)
            sig_path.write_bytes(signature.read_bytes())
        with self.assertRaisesRegex(ValueError, "identity mismatch"):
            refresh(self.repo, self.private)

    def test_existing_index_rejects_invalid_expiry(self):
        publish(self.repo, self.module, self.private, "stable", "0.1.0", "test")
        index_path, sig_path = self.repo / "index.json", self.repo / "index.sig"
        index = json.loads(index_path.read_text(encoding="utf-8"))
        from datetime import datetime, timedelta, timezone
        generated = datetime.now(timezone.utc) - timedelta(days=8)
        index["generatedAt"] = generated.isoformat()
        index["expiresAt"] = (generated + timedelta(days=8)).isoformat()
        raw = (json.dumps(index, sort_keys=True, separators=(",", ":")) + "\\n").encode()
        index_path.write_bytes(raw)
        with tempfile.TemporaryDirectory() as directory:
            source, signature = Path(directory) / "index.json", Path(directory) / "index.sig"
            source.write_bytes(raw)
            subprocess.run(["openssl", "dgst", "-sha256", "-sign", str(self.private),
                            "-out", str(signature), str(source)], check=True)
            sig_path.write_bytes(signature.read_bytes())
        with self.assertRaisesRegex(ValueError, "expired or its validity exceeds seven days"):
            refresh(self.repo, self.private)

    def test_private_key_material_is_rejected_from_payload(self):
        (self.module / "secret.pem").write_text(
            "-----BEGIN EC PRIVATE KEY-----\\nnot-a-real-key\\n-----END EC PRIVATE KEY-----\\n",
            encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "private-key material"):
            build_package(self.module, self.private)

    def test_duplicate_keys_and_bad_paths_are_rejected(self):
        for value in ("../escape.js", "a/../b.js", "/absolute.js", "a//b.js", "a\\b.js", "a/./b.js"):
            self.assertFalse(safe_path(value))
        raw = (self.module / "manifest.json").read_text(encoding="utf-8").replace('"adult": false', '"adult": false, "adult": true')
        (self.module / "manifest.json").write_text(raw, encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "duplicate JSON key"):
            build_package(self.module, self.private)

    def test_media_auth_requires_paths(self):
        manifest = json.loads((self.module / "manifest.json").read_text(encoding="utf-8"))
        manifest["mediaAuthPaths"] = ["/media/key"]
        (self.module / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "mediaAuth requires"):
            build_package(self.module, self.private)


if __name__ == "__main__":
    unittest.main()
