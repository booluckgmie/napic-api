"""python cli.py ingest [--year 2022 ...] [--state "WP KL" ...] | export | insights | coverage"""
import argparse
import json
import sys

from napic import store

p = argparse.ArgumentParser()
p.add_argument("command", choices=["ingest", "export", "coverage", "insights"])
p.add_argument("--year", type=int, action="append")
p.add_argument("--state", action="append")
a = p.parse_args()
if a.command == "ingest":
    res = store.ingest(a.year, a.state, lambda n, t, r: print(f"{n}/{t} {r['status']:8} {r['rows']:6} {r['url']}"))
    print(json.dumps({s: sum(r["status"] == s for r in res) for s in ("ok", "partial", "no_data", "failed")}))
    for r in res:
        if r["status"] != "ok":
            print(f"{r['status']}: {r['url']} {r.get('error', '')}")
    if not res or any(r["status"] != "ok" for r in res):
        sys.exit(2)  # 2 = ran to the end, but not every file was read
elif a.command == "insights":
    from napic import insights  # needs pandas

    print(insights.build()["coverage"])
elif a.command == "export":
    store.export()
else:
    c = store.coverage()
    print("state".ljust(18), *c["years"])
    mark = {"ok": "ok", "partial": "part", "no_data": "none", "failed": "FAIL",
            "not_ingested": "todo", "not_in_catalog": "-"}
    for state, row in c["grid"].items():
        print(state.ljust(18), *[mark[row[y]].rjust(4) for y in c["years"]])
