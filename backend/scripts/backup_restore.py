"""Verified MongoDB backup and restore for Ludo Battle Arena.

Backups are plain Extended-JSON lines (one document per line) plus a manifest
containing per-collection document counts and order-independent SHA-256
digests. Restores verify the backup first, refuse to overwrite a non-empty
target database (no destructive default), and verify the restored digest
before reporting success.

Usage (from the backend directory)::

    python -m scripts.backup_restore backup --out ./backups/2026-01-01
    python -m scripts.backup_restore verify --path ./backups/2026-01-01
    python -m scripts.backup_restore restore --path ./backups/2026-01-01 \
        --database ludo_battle_arena_restore --confirm

Connection settings default to MONGODB_URL / MONGODB_DATABASE (or pass
--uri / --database). Credentials are never written to logs or the manifest.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

try:  # pragma: no cover - import guard for dependency-free help text
    from bson import json_util
    from pymongo import MongoClient
except Exception as exc:  # pragma: no cover
    raise SystemExit("backup_restore requires pymongo and bson (installed with motor)") from exc


MANIFEST_NAME = "manifest.json"
DEFAULT_URI = os.environ.get("MONGODB_URL", "mongodb://localhost:27017")
DEFAULT_DB = os.environ.get("MONGODB_DATABASE", "ludo_battle_arena")


def _canonical(doc: dict[str, Any]) -> str:
    return json_util.dumps(doc, sort_keys=True, ensure_ascii=False)


def collection_digest(lines: Iterable[str]) -> tuple[int, str]:
    """Return ``(count, sha256)`` over canonical JSON lines, order-independent."""
    ordered = sorted(lines)
    digest = hashlib.sha256()
    for line in ordered:
        digest.update(line.encode("utf-8"))
        digest.update(b"\n")
    return len(ordered), digest.hexdigest()


def _data_collections(database) -> list[str]:
    names = []
    for name in sorted(database.list_collection_names()):
        if name.startswith("system."):
            continue
        # Views cannot be exported as documents.
        info = database.command("listCollections", filter={"name": name})
        cursor = info.get("cursor", {}).get("firstBatch", [])
        if cursor and cursor[0].get("type") == "view":
            continue
        names.append(name)
    return names


def backup_database(
    database,
    out_dir: Path,
    *,
    collections: Iterable[str] | None = None,
) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    names = list(collections) if collections is not None else _data_collections(database)
    manifest: dict[str, Any] = {
        "format": "ludo-arena-backup-v1",
        "database": database.name,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "collections": {},
    }
    for name in names:
        docs = [doc for doc in database[name].find({})]
        lines = [_canonical(doc) for doc in docs]
        lines.sort()
        path = out_dir / f"{name}.jsonl"
        path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")
        count, digest = collection_digest(lines)
        manifest["collections"][name] = {
            "file": path.name,
            "count": count,
            "sha256": digest,
        }
    manifest_path = out_dir / MANIFEST_NAME
    manifest_path.write_text(
        json.dumps(manifest, indent=2, sort_keys=True), encoding="utf-8"
    )
    verify_backup(out_dir, manifest=manifest)
    return manifest


def verify_backup(out_dir: Path, *, manifest: dict[str, Any] | None = None) -> dict[str, Any]:
    path = out_dir / MANIFEST_NAME
    if manifest is None:
        if not path.exists():
            raise FileNotFoundError(f"Backup manifest not found: {path}")
        manifest = json.loads(path.read_text(encoding="utf-8"))
    if manifest.get("format") != "ludo-arena-backup-v1":
        raise ValueError("Unsupported backup format")
    problems: list[str] = []
    for name, meta in manifest.get("collections", {}).items():
        file_path = out_dir / meta["file"]
        if not file_path.exists():
            problems.append(f"{name}: missing file {meta['file']}")
            continue
        lines = [line for line in file_path.read_text(encoding="utf-8").splitlines() if line]
        count, digest = collection_digest(lines)
        if count != int(meta["count"]):
            problems.append(f"{name}: count {count} != expected {meta['count']}")
        if digest != meta["sha256"]:
            problems.append(f"{name}: digest mismatch")
    if problems:
        raise ValueError("Backup verification failed: " + "; ".join(problems))
    return manifest


def restore_database(
    database,
    in_dir: Path,
    *,
    confirm: bool = False,
) -> dict[str, Any]:
    manifest = verify_backup(in_dir)
    if not confirm:
        raise PermissionError("Restore requires --confirm (target must be a new/empty database)")
    target_names = set(_data_collections(database))
    for name in manifest.get("collections", {}):
        if name in target_names and database[name].count_documents({}, limit=1) > 0:
            raise RuntimeError(
                f"Refusing to overwrite non-empty collection '{name}'; restore into an empty database"
            )
    restored: dict[str, Any] = {}
    for name, meta in manifest.get("collections", {}).items():
        lines = [
            line
            for line in (in_dir / meta["file"]).read_text(encoding="utf-8").splitlines()
            if line
        ]
        docs = [json_util.loads(line) for line in lines]
        if docs:
            database[name].insert_many(docs, ordered=True)
        stored_lines = [_canonical(doc) for doc in database[name].find({})]
        count, digest = collection_digest(stored_lines)
        if count != int(meta["count"]) or digest != meta["sha256"]:
            raise RuntimeError(f"Restore verification failed for collection '{name}'")
        restored[name] = {"count": count, "sha256": digest}
    return {"database": database.name, "restored": restored}


def _connect(uri: str, database_name: str, timeout_ms: int = 8000):
    client = MongoClient(uri, serverSelectionTimeoutMS=timeout_ms)
    client.admin.command("ping")
    return client, client[database_name]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Ludo Arena verified MongoDB backup/restore")
    parser.add_argument("--uri", default=DEFAULT_URI)
    parser.add_argument("--database", default=DEFAULT_DB)
    sub = parser.add_subparsers(dest="command", required=True)

    backup = sub.add_parser("backup")
    backup.add_argument("--out", required=True)

    verify = sub.add_parser("verify")
    verify.add_argument("--path", required=True)

    restore = sub.add_parser("restore")
    restore.add_argument("--path", required=True)
    restore.add_argument("--confirm", action="store_true")

    args = parser.parse_args(argv)
    try:
        if args.command == "verify":
            manifest = verify_backup(Path(args.path))
            print(
                json.dumps(
                    {
                        "verified": True,
                        "collections": len(manifest.get("collections", {})),
                        "documents": sum(
                            int(meta["count"])
                            for meta in manifest.get("collections", {}).values()
                        ),
                    }
                )
            )
            return 0
        client, database = _connect(args.uri, args.database)
        try:
            if args.command == "backup":
                manifest = backup_database(database, Path(args.out))
                print(
                    json.dumps(
                        {
                            "backup": str(Path(args.out)),
                            "database": manifest["database"],
                            "collections": len(manifest["collections"]),
                            "documents": sum(
                                int(meta["count"])
                                for meta in manifest["collections"].values()
                            ),
                        }
                    )
                )
                return 0
            result = restore_database(database, Path(args.path), confirm=args.confirm)
            print(json.dumps({"restored": result}))
            return 0
        finally:
            client.close()
    except Exception as exc:  # noqa: BLE001 - CLI boundary
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
