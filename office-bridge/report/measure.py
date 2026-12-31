"""Local single-client checks on synthetic exports. Run from the project directory."""

import asyncio
import json
import platform
import sqlite3
import statistics
import sys
import tempfile
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from bridge.app import create_app


def csv_bytes(n, second):
    return (
        "Reference,Amount\n"
        + "".join(f"X{i:06d},{i + int(second and i % 10 == 0)}.50\n" for i in range(n))
    ).encode()


async def run(n, directory):
    home = Path(directory)
    app = create_app(home, demo=False)
    async with httpx.AsyncClient(
        base_url="http://127.0.0.1:8765/api/",
        transport=httpx.ASGITransport(app=app),
        headers={"Authorization": "Bearer " + (home / "token").read_text().strip()},
        timeout=30,
        trust_env=False,
    ) as client:
        sid = (await client.get("state")).json()["spaces"][0]["id"]
        prefix = f"spaces/{sid}/"
        ids = []
        inputs = [csv_bytes(n, b) for b in (False, True)]
        t0 = time.perf_counter()
        for i, body in enumerate(inputs):
            res = await client.post(prefix + f"files?name={i}.csv", content=body)
            ids.append(res.raise_for_status().json()["item"]["id"])
        elapsed = time.perf_counter() - t0

        def source(idx):
            return {"id": idx, "sheet": 0, "key": 0, "value": 1}

        query = {"left": source(ids[0]), "right": source(ids[1]), "mode": "money"}
        timings = {"compare": [], "search": [], "export": []}
        for trial in range(6):
            for operation, samples in timings.items():
                start = time.perf_counter()
                if operation == "search":
                    r = await client.get(prefix + "search?q=X000020")
                else:
                    path = "compare" if operation == "compare" else "csv"
                    r = await client.post(prefix + path, json=query)
                duration = (time.perf_counter() - start) * 1000
                r.raise_for_status()
                if operation == "compare":
                    size = len(r.content)
                    rows = r.json()["rows"]
                    assert (
                        len(rows) == n
                        and sum(row["status"] == "mismatch" for row in rows) == n // 10
                    )
                elif operation == "search":
                    assert len(r.json()["hits"]) == 2
                else:
                    assert r.content.count(b"mismatch") == n // 10
                if trial:
                    samples.append(round(duration, 3))
        return {
            "rows_per_file": n,
            "pair_import_ms": round(elapsed * 1000, 2),
            "comparison_bytes": size,
            "sqlite_bytes": app.state.db.stat().st_size,
            "median_ms": {
                op: statistics.median(series) for op, series in timings.items()
            },
            "observations_ms": timings,
        }


async def main():
    result = {
        "python": platform.python_version(),
        "sqlite": sqlite3.sqlite_version,
        "transport": "httpx.ASGITransport, owner, single client, sequential",
        "mismatches": "one in ten, plus one unit in B",
        "runs": [],
    }
    tmp = ROOT / ".tmp"
    tmp.mkdir(exist_ok=True)
    for n in (100, 1000, 5000):
        with tempfile.TemporaryDirectory(dir=tmp) as directory:
            row = await run(n, directory)
            print(n, row["median_ms"], row["pair_import_ms"], row["comparison_bytes"])
            result["runs"].append(row)
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else tmp / "measurements.json"
    out.write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    asyncio.run(main())
