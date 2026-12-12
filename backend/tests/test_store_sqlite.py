import asyncio
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("DATA_DIR", "/tmp/ssm-test-data")
os.environ.setdefault("STORE", "mongo")

from store_sqlite import SqliteStore  # noqa: E402


def run(c):
    return asyncio.run(c)


def test_sqlite_store_crud_query_sort_and_persistence():
    d = Path(tempfile.mkdtemp())
    s = SqliteStore(d / "p.db")

    async def go():
        await s.marks.insert_many([{"id": "a", "production_id": "p", "major": 2, "t": "x"}, {"id": "b", "production_id": "p", "major": None},
                                   {"id": "c", "production_id": "q", "major": 1}])
        assert [m["id"] for m in await s.marks.find({"production_id": "p"}, {"_id": 0}).sort("major", 1).to_list(10)] == ["b", "a"]
        assert await s.marks.count_documents({"major": {"$ne": None}}) == 2
        assert [m["id"] for m in await s.marks.find({"id": {"$in": ["a", "c"]}}).to_list(10)] == ["a", "c"]
        await s.marks.update_one({"id": "a"}, {"$set": {"t": "y"}})
        assert (await s.marks.find_one({"id": "a"}, {"_id": 0, "t": 1})) == {"t": "y"}
        assert "t" not in (await s.marks.find_one({"id": "a"}, {"_id": 0, "t": 0}))
        await s.marks.replace_one({"id": "z"}, {"id": "z", "production_id": "p"}, upsert=True)
        await s.marks.delete_many({"production_id": "q"})
        return await s.marks.count_documents({})
    assert run(go()) == 3
    s.close()
    s2 = SqliteStore(d / "p.db")
    assert s2.schema_version() == 3
    assert run(s2.marks.count_documents({})) == 3
    assert s2.conn.execute("PRAGMA journal_mode").fetchone()[0] == "wal"


def test_sqlite_transaction_rolls_back():
    s = SqliteStore(Path(tempfile.mkdtemp()) / "p.db")
    try:
        with s.tx():
            s.conn.execute('INSERT INTO marks (id, production_id, doc) VALUES (?, ?, ?)', ("x", "p", "{}"))
            raise ValueError("boom")
    except ValueError:
        pass
    assert run(s.marks.count_documents({})) == 0
