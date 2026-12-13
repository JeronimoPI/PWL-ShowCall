"""SQLite (WAL) document store with the subset of the Motor API used by the host (ADR-0006)."""
import json
import os
import shutil
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path

SCHEMA_VERSION = 6
COLLECTIONS = ["productions", "scripts", "categories", "marks", "annotations", "imports", "audit", "restore_points", "templates", "backup_records"]
# v2 (gate 2): identity, ACL, devices, events/outbox operations and script versions.
COLLECTIONS_V2 = ["users", "roles", "memberships", "devices", "pairings", "events", "operations", "script_versions"]
# v3 (gate 3): production planning.
COLLECTIONS_V3 = ["sections", "timings", "runs", "tasks", "checklists", "checklist_runs", "groups", "dependencies", "variants"]
COLLECTIONS_V6 = ["cluster", "cluster_log", "replicas", "update_state"]
COLLECTIONS_V5 = ["ai_settings", "ai_keys", "ai_runs", "ai_suggestions", "ai_usage", "ai_cache", "channels", "messages", "chat_prefs"]
COLLECTIONS_V4 = ["sessions", "session_marks", "show_events", "dispatches", "live_ops", "output_devices", "output_maps"]


def _get(doc, key):
    return doc.get(key)


def _match(doc, q):
    for k, v in (q or {}).items():
        val = _get(doc, k)
        if isinstance(v, dict) and any(op.startswith("$") for op in v):
            for op, arg in v.items():
                if op == "$in" and val not in arg:
                    return False
                if op == "$nin" and val in arg:
                    return False
                if op == "$ne" and val == arg:
                    return False
                if op == "$gt" and not (val is not None and val > arg):
                    return False
        elif val != v:
            return False
    return True


def _project(doc, proj):
    if not proj:
        return dict(doc)
    proj = {k: v for k, v in proj.items() if k != "_id"}
    if any(v for v in proj.values()):
        return {k: doc[k] for k, v in proj.items() if v and k in doc}
    return {k: v for k, v in doc.items() if k not in proj}


class Cursor:
    def __init__(self, docs, proj):
        self._docs, self._proj, self._sort, self._skip, self._limit = docs, proj, [], 0, 0

    def sort(self, key, direction=1):
        self._sort = key if isinstance(key, list) else [(key, direction)]
        return self

    def skip(self, n):
        self._skip = n
        return self

    def limit(self, n):
        self._limit = n
        return self

    def _result(self):
        docs = list(self._docs)
        for key, direction in reversed(self._sort):
            docs.sort(key=lambda d: (d.get(key) is not None, d.get(key) if d.get(key) is not None else 0), reverse=direction < 0)
        docs = docs[self._skip:]
        if self._limit:
            docs = docs[:self._limit]
        return [_project(d, self._proj) for d in docs]

    async def to_list(self, n=None):
        res = self._result()
        return res[:n] if n else res

    def __aiter__(self):
        self._iter = iter(self._result())
        return self

    async def __anext__(self):
        try:
            return next(self._iter)
        except StopIteration:
            raise StopAsyncIteration from None


class Result:
    def __init__(self, n=0):
        self.deleted_count = self.modified_count = self.matched_count = n


class Collection:
    def __init__(self, store, name):
        self.s, self.name = store, name

    def _rows(self, q):
        sql, args = f'SELECT doc FROM "{self.name}"', []
        if isinstance((q or {}).get("id"), str):
            sql, args = sql + " WHERE id = ?", [q["id"]]
        elif isinstance((q or {}).get("production_id"), str):
            sql, args = sql + " WHERE production_id = ?", [q["production_id"]]
        with self.s.lock:
            rows = self.s.conn.execute(sql, args).fetchall()
        return [d for d in (json.loads(r[0]) for r in rows) if _match(d, q)]

    def _write(self, doc, replace=False):
        doc = {k: v for k, v in doc.items() if k != "_id"}
        verb = "INSERT OR REPLACE" if replace else "INSERT"
        self.s.conn.execute(f'{verb} INTO "{self.name}" (id, production_id, doc) VALUES (?, ?, ?)',
                            (doc["id"], doc.get("production_id"), json.dumps(doc, default=str, ensure_ascii=False)))

    def find(self, q=None, proj=None):
        return Cursor(self._rows(q), proj)

    async def find_one(self, q=None, proj=None):
        rows = self._rows(q)
        return _project(rows[0], proj) if rows else None

    async def count_documents(self, q):
        return len(self._rows(q))

    async def insert_one(self, doc):
        with self.s.tx():
            self._write(doc)
        return Result(1)

    async def insert_many(self, docs):
        with self.s.tx():
            for d in docs:
                self._write(d)
        return Result(len(docs))

    async def _update(self, q, upd, many):
        docs = self._rows(q)
        docs = docs if many else docs[:1]
        with self.s.tx():
            for d in docs:
                d.update(upd.get("$set", {}))
                self._write(d, replace=True)
        return Result(len(docs))

    async def update_one(self, q, upd):
        return await self._update(q, upd, False)

    async def update_many(self, q, upd):
        return await self._update(q, upd, True)

    async def replace_one(self, q, doc, upsert=False):
        docs = self._rows(q)
        if not docs and not upsert:
            return Result(0)
        with self.s.tx():
            if docs and docs[0]["id"] != doc["id"]:
                self.s.conn.execute(f'DELETE FROM "{self.name}" WHERE id = ?', (docs[0]["id"],))
            self._write(doc, replace=True)
        return Result(1)

    async def _delete(self, q, many):
        ids = [d["id"] for d in self._rows(q)]
        ids = ids if many else ids[:1]
        with self.s.tx():
            self.s.conn.executemany(f'DELETE FROM "{self.name}" WHERE id = ?', [(i,) for i in ids])
        return Result(len(ids))

    async def delete_one(self, q):
        return await self._delete(q, False)

    async def delete_many(self, q):
        return await self._delete(q, True)

    async def create_indexes(self, _models):
        return []


class _Tx:
    def __init__(self, store):
        self.s = store

    def __enter__(self):
        self.s.lock.acquire()
        self.s.conn.execute("BEGIN IMMEDIATE")

    def __exit__(self, exc_type, *_):
        try:
            self.s.conn.execute("ROLLBACK" if exc_type else "COMMIT")
        finally:
            self.s.lock.release()


class SqliteStore:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.conn = sqlite3.connect(str(path), check_same_thread=False, isolation_level=None)
        self.conn.execute("PRAGMA journal_mode=WAL")
        self.conn.execute("PRAGMA synchronous=NORMAL")
        self.conn.execute("PRAGMA foreign_keys=ON")
        self.migrate()

    def tx(self):
        return _Tx(self)

    def migrate(self):
        """All migrations run in one transaction; a failure rolls back to the compatible previous schema and keeps a file snapshot."""
        cur = self.conn.execute("SELECT name FROM sqlite_master WHERE name='schema_migrations'").fetchone()
        if cur:
            v = self.conn.execute("SELECT COALESCE(MAX(version), 0) FROM schema_migrations").fetchone()[0]
            if v < SCHEMA_VERSION:
                self.conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                db_file = self.conn.execute("PRAGMA database_list").fetchone()[2]
                shutil.copy2(db_file, f"{db_file}.pre-v{SCHEMA_VERSION}.bak")
        try:
            self._migrate()
        except Exception as e:
            raise RuntimeError(f"migration to schema {SCHEMA_VERSION} failed, data kept at the previous schema: {e}") from e

    def _migrate(self):
        with self.tx():
            self.conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)")
            current = self.conn.execute("SELECT COALESCE(MAX(version), 0) FROM schema_migrations").fetchone()[0]
            if current < 1:
                for c in COLLECTIONS:
                    self.conn.execute(f'CREATE TABLE IF NOT EXISTS "{c}" (id TEXT PRIMARY KEY, production_id TEXT, doc TEXT NOT NULL)')
                    self.conn.execute(f'CREATE INDEX IF NOT EXISTS "ix_{c}_production" ON "{c}" (production_id)')
                self.conn.execute("INSERT INTO schema_migrations VALUES (1, ?)", (datetime.now(timezone.utc).isoformat(),))
            if current < 2:
                for c in COLLECTIONS_V2:
                    self.conn.execute(f'CREATE TABLE IF NOT EXISTS "{c}" (id TEXT PRIMARY KEY, production_id TEXT, doc TEXT NOT NULL)')
                    self.conn.execute(f'CREATE INDEX IF NOT EXISTS "ix_{c}_production" ON "{c}" (production_id)')
                self.conn.execute("INSERT INTO schema_migrations VALUES (2, ?)", (datetime.now(timezone.utc).isoformat(),))
            if current < 3:
                for c in COLLECTIONS_V3:
                    self.conn.execute(f'CREATE TABLE IF NOT EXISTS "{c}" (id TEXT PRIMARY KEY, production_id TEXT, doc TEXT NOT NULL)')
                    self.conn.execute(f'CREATE INDEX IF NOT EXISTS "ix_{c}_production" ON "{c}" (production_id)')
                self.conn.execute("INSERT INTO schema_migrations VALUES (3, ?)", (datetime.now(timezone.utc).isoformat(),))
            if current < 4:
                for c in COLLECTIONS_V4:
                    self.conn.execute(f'CREATE TABLE IF NOT EXISTS "{c}" (id TEXT PRIMARY KEY, production_id TEXT, doc TEXT NOT NULL)')
                    self.conn.execute(f'CREATE INDEX IF NOT EXISTS "ix_{c}_production" ON "{c}" (production_id)')
                self.conn.execute("INSERT INTO schema_migrations VALUES (4, ?)", (datetime.now(timezone.utc).isoformat(),))
            if current < 5:
                for c in COLLECTIONS_V5:
                    self.conn.execute(f'CREATE TABLE IF NOT EXISTS "{c}" (id TEXT PRIMARY KEY, production_id TEXT, doc TEXT NOT NULL)')
                    self.conn.execute(f'CREATE INDEX IF NOT EXISTS "ix_{c}_production" ON "{c}" (production_id)')
                self.conn.execute("INSERT INTO schema_migrations VALUES (5, ?)", (datetime.now(timezone.utc).isoformat(),))
            if current < 6:
                for c in COLLECTIONS_V6:
                    self.conn.execute(f'CREATE TABLE IF NOT EXISTS "{c}" (id TEXT PRIMARY KEY, production_id TEXT, doc TEXT NOT NULL)')
                if os.environ.get("SSM_TEST_FAIL_MIGRATION") == "6":
                    raise RuntimeError("simulated migration failure (test hook)")
                self.conn.execute("INSERT INTO schema_migrations VALUES (6, ?)", (datetime.now(timezone.utc).isoformat(),))
            if current > SCHEMA_VERSION:
                raise RuntimeError(f"ERR_0x100F database schema {current} is newer than this app ({SCHEMA_VERSION})")

    def schema_version(self):
        return self.conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone()[0]

    def __getitem__(self, name):
        return Collection(self, name)

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return Collection(self, name)

    def close(self):
        self.conn.close()
