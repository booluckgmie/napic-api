"""SQLite storage and ingest pipeline."""
import csv
import hashlib
import json
import os
import re
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.getenv("NAPIC_DATA_DIR", ROOT / "data"))
# CSV snapshot committed by the collector; the SQLite file is rebuilt from it.
SNAPSHOT = Path(os.getenv("NAPIC_SNAPSHOT_DIR", ROOT / "data"))
CATALOG = Path(os.getenv("NAPIC_CATALOG", ROOT / "catalog.csv"))
ALLOWED_HOSTS = {"napic.jpph.gov.my", "napic2.jpph.gov.my"}
STATES = ["JOHOR", "KEDAH", "KELANTAN", "MELAKA", "NEGERI SEMBILAN", "PAHANG", "PERAK",
          "PERLIS", "PULAU PINANG", "SABAH", "SARAWAK", "SELANGOR", "TERENGGANU",
          "WP KUALA LUMPUR", "WP LABUAN", "WP PUTRAJAYA"]
ALIASES = {"WP KL": "WP KUALA LUMPUR", "WPKL": "WP KUALA LUMPUR", "KUALA LUMPUR": "WP KUALA LUMPUR",
           "LABUAN": "WP LABUAN", "PUTRAJAYA": "WP PUTRAJAYA", "N. SEMBILAN": "NEGERI SEMBILAN"}
COLS = ["url", "state", "dataset", "report_year", "period_year", "property_type", "location",
        "district", "scheme", "sample_size", "avg_land_sm", "avg_floor_sm", "value_raw", "value_min",
        "value_max", "value_mid", "change_pct", "gross_yield_pct", "years_inferred", "sheet"]


def norm_state(s):
    s = " ".join(s.upper().split())
    return ALIASES.get(s, s)


INTS = {"report_year", "period_year", "years_inferred"}
REALS = {"sample_size", "avg_land_sm", "avg_floor_sm", "value_min", "value_max", "value_mid", "change_pct",
         "gross_yield_pct"}
FILE_COLS = ["url", "year", "state", "status", "rows", "sha256"]
CSV_COLS = [c for c in COLS if c != "url"]


def connect():
    DATA.mkdir(parents=True, exist_ok=True)
    path = DATA / "napic.db"
    if not path.exists():
        build(path)
    return _open(path)


def _open(path):
    con = sqlite3.connect(path, timeout=30)
    con.row_factory = sqlite3.Row
    con.executescript(f"""
      CREATE TABLE IF NOT EXISTS observations ({", ".join(COLS)});
      CREATE INDEX IF NOT EXISTS ix_obs ON observations (dataset, state, period_year);
      CREATE TABLE IF NOT EXISTS files (url TEXT PRIMARY KEY, year INT, state TEXT,
        status TEXT, rows INT, sha256 TEXT, detail TEXT, ingested_at TEXT);
    """)
    return con


def build(path):
    """Create the database from the committed snapshot (empty if there is none)."""
    tmp = path.with_name(f"{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    tmp.unlink(missing_ok=True)
    con = _open(tmp)
    manifest = SNAPSHOT / "files.json"
    files = json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else []
    with con:
        for r in files:
            con.execute("INSERT INTO files VALUES (?,?,?,?,?,?,NULL,NULL)", [r[c] for c in FILE_COLS])
            data = SNAPSHOT / str(r["year"]) / f"{slug(r['state'])}.csv"
            if not r["rows"] or not data.exists():
                continue
            with data.open(newline="", encoding="utf-8") as fh:
                con.executemany(f"INSERT INTO observations VALUES ({','.join('?' * len(COLS))})",
                                [[r["url"] if c == "url" else _typed(c, row[c]) for c in COLS]
                                 for row in csv.DictReader(fh)])
    con.close()
    os.replace(tmp, path)


def _typed(col, v):
    if v == "":
        return None
    return int(v) if col in INTS else float(v) if col in REALS else v


def slug(state):
    return re.sub(r"[^a-z0-9]+", "-", state.lower()).strip("-")


def export():
    """Write data/{report_year}/{state}.csv and data/files.json from the database."""
    con = connect()
    groups = con.execute("SELECT DISTINCT report_year, state FROM observations "
                         "WHERE url NOT LIKE 'upload:%'").fetchall()
    for year, state in groups:
        out = SNAPSHOT / str(year) / f"{slug(state)}.csv"
        out.parent.mkdir(parents=True, exist_ok=True)
        with out.open("w", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh, lineterminator="\n")
            w.writerow(CSV_COLS)
            w.writerows(con.execute(f"SELECT {', '.join(CSV_COLS)} FROM observations "
                                    "WHERE report_year=? AND state=? AND url NOT LIKE 'upload:%' "
                                    "ORDER BY url, sheet, rowid", (year, state)))
    files = [dict(r) for r in con.execute(f"SELECT {', '.join(FILE_COLS)} FROM files "
                                          "WHERE url NOT LIKE 'upload:%' ORDER BY year, state, url")]
    con.close()
    SNAPSHOT.mkdir(parents=True, exist_ok=True)
    (SNAPSHOT / "files.json").write_text(json.dumps(files, indent=1) + "\n", encoding="utf-8")


def load_catalog():
    if not CATALOG.exists():
        return []
    with CATALOG.open(newline="", encoding="utf-8-sig") as f:
        return [{"year": int(r["year"]), "state": norm_state(r["state"]),
                 "name": r["name"], "url": r["url"].strip()} for r in csv.DictReader(f)]


def download(url, retries=3):
    if urlsplit(url).hostname not in ALLOWED_HOSTS:
        raise ValueError("host not allowed")
    import requests  # collector only; not installed in the Vercel function

    DATA.joinpath("raw").mkdir(parents=True, exist_ok=True)
    cache = DATA / "raw" / (hashlib.sha1(url.encode()).hexdigest() + ".bin")
    if cache.exists():
        return cache.read_bytes()
    target = quote(url, safe=":/%?=()")
    for attempt in range(retries):
        try:
            r = requests.get(target, timeout=60, headers={"User-Agent": "napic-pipeline/1.0"})
            r.raise_for_status()
            if r.content[:2] not in (b"PK", b"\xd0\xcf"):  # xlsx / xls signatures
                raise ValueError("response is not an Excel file")
            cache.write_bytes(r.content)
            time.sleep(1)
            return r.content
        except requests.RequestException:
            if attempt == retries - 1:
                raise
            time.sleep(2 ** attempt)


def save(con, url, year, state, content):
    from .parse import parse_workbook  # needs pandas; not installed on Vercel

    rows, report = parse_workbook(content, year, state)
    status = "ok" if rows and not report["unrecognised"] else "partial" if rows else "no_data"
    with con:
        con.execute("DELETE FROM observations WHERE url=?", (url,))
        con.executemany(f"INSERT INTO observations VALUES ({','.join('?' * len(COLS))})",
                        [[{**r, "url": url, "state": state}.get(c) for c in COLS] for r in rows])
        record(con, url, year, state, status, len(rows), hashlib.sha256(content).hexdigest(), report)
    return {"url": url, "status": status, "rows": len(rows), **report}


def record(con, url, year, state, status, rows, sha, detail):
    con.execute("INSERT OR REPLACE INTO files VALUES (?,?,?,?,?,?,?,?)",
                (url, year, state, status, rows, sha, json.dumps(detail),
                 datetime.now(timezone.utc).isoformat(timespec="seconds")))


def ingest(years=None, states=None, progress=None):
    states = {norm_state(s) for s in states} if states else None
    items = [i for i in load_catalog()
             if (not years or i["year"] in years) and (not states or i["state"] in states)]
    con, results = connect(), []
    for n, item in enumerate(items, 1):
        try:
            res = save(con, item["url"], item["year"], item["state"], download(item["url"]))
        except Exception as e:  # one bad file must not stop the run
            res = {"url": item["url"], "status": "failed", "rows": 0, "error": str(e)}
            if not con.execute("SELECT 1 FROM observations WHERE url=? LIMIT 1", (item["url"],)).fetchone():
                with con:
                    record(con, item["url"], item["year"], item["state"], "failed", 0, None, res)
        results.append(res)
        if progress:
            progress(n, len(items), res)
    con.close()
    return results


def query(dataset, state=None, year=None, report_year=None, location=None,
          district=None, property_type=None, q=None, latest=True, limit=100, offset=0):
    where, args = ["dataset=?"], [dataset]
    for clause, val in [("state=?", norm_state(state) if state else None),
                        ("period_year=?", year), ("report_year=?", report_year),
                        ("location LIKE ?", f"%{location}%" if location else None),
                        ("district LIKE ?", district or None),
                        ("property_type LIKE ?", f"%{property_type}%" if property_type else None),
                        ("scheme LIKE ?", f"%{q}%" if q else None)]:
        if val is not None:
            where.append(clause)
            args.append(val)
    sql = f"SELECT * FROM observations WHERE {' AND '.join(where)}"
    # A year appears in two reports (as current, then as previous). Keep the newest.
    if latest and report_year is None:
        sql = f"""SELECT {', '.join(COLS)} FROM (SELECT *, DENSE_RANK() OVER (
                    PARTITION BY state, property_type, location, scheme, period_year
                    ORDER BY report_year DESC) AS rk FROM ({sql})) WHERE rk=1"""
    con = connect()
    total = con.execute(f"SELECT COUNT(*) FROM ({sql})", args).fetchone()[0]
    page = f"{sql} ORDER BY period_year DESC, state, property_type, location, scheme"
    if limit is not None:
        page += f" LIMIT {int(limit)} OFFSET {int(offset)}"
    rows = [dict(r) for r in con.execute(page, args)]
    con.close()
    return total, rows


def coverage():
    """State x report-year grid: what is catalogued and what was ingested."""
    cat = load_catalog()
    con = connect()
    status = {r["url"]: r["status"] for r in con.execute("SELECT url, status FROM files")}
    con.close()
    years = sorted({c["year"] for c in cat})
    grid = {s: {y: "not_in_catalog" for y in years} for s in STATES}
    rank = {"ok": 3, "partial": 2, "no_data": 1, "failed": 1, "not_ingested": 0}
    for c in cat:
        new = status.get(c["url"], "not_ingested")
        old = grid.setdefault(c["state"], {y: "not_in_catalog" for y in years})[c["year"]]
        if old == "not_in_catalog" or rank[new] > rank[old]:
            grid[c["state"]][c["year"]] = new
    return {"years": years, "grid": grid}
