"""Build the dashboard's data from the snapshot: python cli.py insights

Writes frontend/public/insights/{summary,geo}.json and one scheme list per area.
An "area" is a DOSM district, except in Sarawak where NAPIC reports by division.
Boundaries and 2019 household income: DOSM data-open (CC BY 4.0), see geo/.
"""
import json
import re

import pandas as pd

from . import store
from .treat import DIVISIONS, SINGLE

OUT = store.ROOT / "frontend" / "public" / "insights"
GEO = store.ROOT / "geo"

STATE_NAMES = {"W.P. KUALA LUMPUR": "WP KUALA LUMPUR", "W.P. LABUAN": "WP LABUAN",
               "W.P. PUTRAJAYA": "WP PUTRAJAYA"}
MIN_PAIRS = 20  # fewer matched schemes than this and a yearly change is noise
RECENT = 3  # a scheme not listed this year keeps its latest figure from this many years


def group(ptype):
    p = ptype or ""
    if "SEMI" in p:
        return "semi"
    if "DETACH" in p:
        return "detached"
    if "TERRACE" in p or "TOWN" in p or "CLUSTER" in p:
        return "terrace"
    if re.search(r"FLAT|APARTMENT|CONDO|KONDO|PANGSAPURI|STRATIFIED", p):
        return "highrise"
    return "other"


def districts():
    geo = json.loads((GEO / "districts.geojson").read_text(encoding="utf-8"))
    for f in geo["features"]:
        p = f["properties"]
        state = p["state"].upper()
        p["state"] = STATE_NAMES.get(state, state)
    return geo


def areas_of(geo):
    """(state, area) -> member districts; tags each map shape with its area."""
    members = {}
    for f in geo["features"]:
        state, district = f["properties"]["state"], f["properties"]["district"]
        if state in SINGLE:
            area = SINGLE[state]
        elif state == "SARAWAK":
            area = next(d for d, names in DIVISIONS.items() if district in names.split("|"))
        else:
            area = district
        members.setdefault((state, area), []).append(district)
        f["properties"]["area"] = f"{state}|{area}"
    return members


def load():
    con = store.connect()
    df = pd.read_sql("SELECT * FROM observations", con)
    con.close()
    df["grp"] = df.property_type.map(group)
    return df


def latest_only(df):
    """A year is printed in two reports. Keep the newer one."""
    keys = ["dataset", "state", "property_type", "location", "scheme", "period_year"]
    newest = df.groupby(keys, dropna=False).report_year.transform("max")
    return df[df.report_year == newest]


def matched_pairs(df):
    """Same scheme, same report, previous year vs report year."""
    keys = ["dataset", "report_year", "state", "property_type", "location", "scheme", "sheet"]
    v = df.dropna(subset=["value_mid"]).groupby(keys + ["period_year", "area", "grp"],
                                                dropna=False).value_mid.median().reset_index()
    cur = v[v.period_year == v.report_year]
    prev = v[v.period_year == v.report_year - 1]
    m = cur.merge(prev[keys + ["value_mid"]], on=keys, suffixes=("", "_prev"))
    m["ratio"] = m.value_mid / m.value_mid_prev
    return m[m.ratio.between(0.5, 2)]  # beyond that it is a typo or a different unit mix


def chain(pairs):
    """{year: index} with the first base year = 100, from geometric mean ratios."""
    import numpy as np

    out, level = {}, 100.0
    for year, g in pairs.groupby("report_year"):
        if len(g) < MIN_PAIRS:
            return {}
        if not out:
            out[int(year) - 1] = 100.0
        level *= float(np.exp(np.log(g.ratio).mean()))
        out[int(year)] = round(level, 1)
    return out


def medians(v):
    return {int(y): int(round(m)) for y, m in v.groupby("period_year").value_mid.median().items()}


def build():
    geo = districts()
    members = areas_of(geo)
    raw = load()
    raw["area"] = raw.district
    df = latest_only(raw).dropna(subset=["value_mid"])
    pairs = matched_pairs(raw)
    last = int(df.period_year.max())

    inc = pd.read_csv(GEO / "income_2019.csv")
    dist_income = {r.area: r.income_mean for r in inc[inc.area_type == "district"].itertuples()}
    state_income = {STATE_NAMES.get(r.area.upper(), r.area.upper()): r.income_mean
                    for r in inc[inc.area_type == "state"].itertuples()}

    (OUT / "schemes").mkdir(parents=True, exist_ok=True)
    areas = []
    for (state, area), names in sorted(members.items()):
        a = df[(df.state == state) & (df.area == area)]
        if a.empty:
            continue
        found = [dist_income[n] for n in names if n in dist_income]
        income = state_income.get(state) if state in SINGLE else (
            round(sum(found) / len(found)) if found else None)
        price, rent = a[a.dataset == "price"], a[a.dataset == "rent"]
        entry = {"id": f"{state}|{area}", "slug": store.slug(f"{state} {area}"), "state": state,
                 "name": area, "income2019": income, "groups": {}, "history": {}, "index": {}}
        for ds, v in (("price", price), ("rent", rent)):
            entry["history"][ds] = medians(v)
            entry["index"][ds] = chain(pairs[(pairs.dataset == ds) & (pairs.state == state)
                                             & (pairs.area == area)])
        p19 = price[price.period_year == 2019].value_mid
        entry["multiple2019"] = (round(float(p19.median()) / (12 * income), 1)
                                 if income and len(p19) >= MIN_PAIRS else None)

        schemes = {}
        for r in a.sort_values(["period_year", "scheme", "property_type"], kind="stable").itertuples():
            place = r.location if isinstance(r.location, str) else None
            key = (r.scheme, r.property_type, place if state in SINGLE else None)
            s = schemes.setdefault(key, {"n": r.scheme, "t": r.property_type, "g": r.grp,
                                         "l": place, "p": {}, "r": {}, "y": None, "s": None})
            year = int(r.period_year)
            s["p" if r.dataset == "price" else "r"][year] = int(r.value_mid)
            if year > last - RECENT:  # rows are in year order, so later years overwrite
                if r.dataset == "rent" and pd.notna(r.gross_yield_pct):
                    s["y"] = round(float(r.gross_yield_pct), 1)
                if r.dataset == "price" and pd.notna(r.sample_size):
                    s["s"] = int(r.sample_size)
        current = []
        for s in schemes.values():
            for ds, col in (("p", "py"), ("r", "ry")):
                recent = [y for y in s[ds] if y > last - RECENT]
                s[col] = max(recent) if recent else None
            if s["py"] or s["ry"]:
                current.append(s)
        for g in ("terrace", "highrise", "semi", "detached", "other"):
            entry["groups"][g] = {
                "price": sorted(s["p"][s["py"]] for s in current if s["g"] == g and s["py"]),
                "rent": sorted(s["r"][s["ry"]] for s in current if s["g"] == g and s["ry"]),
            }
        # Buy-or-rent needs both figures for the same scheme in the same year.
        entry["pairs"] = []
        for s in current:
            both = [y for y in s["p"] if y in s["r"] and y > last - RECENT]
            if both:
                entry["pairs"].append([s["p"][max(both)], s["r"][max(both)], s["g"]])
        yields = [s["y"] for s in current if s["y"]]
        entry["yield"] = round(float(pd.Series(yields).median()), 1) if len(yields) >= 5 else None
        places = sorted({s["l"] for s in current if s["l"]},
                        key=lambda p: [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", p)])
        entry["places"] = places if state in SINGLE and len(places) > 1 else []
        (OUT / "schemes" / f"{entry['slug']}.json").write_text(
            json.dumps(current, separators=(",", ":")), encoding="utf-8")
        areas.append(entry)

    states = {}
    for state, v in df.groupby("state"):
        p = pairs[pairs.state == state]
        states[state] = {"history": {d: medians(v[v.dataset == d]) for d in ("price", "rent")},
                         "index": {d: chain(p[p.dataset == d]) for d in ("price", "rent")}}
    priced = df[df.dataset == "price"]
    # National figures for the Dashboard page.
    types = {g: {"history": {d: medians(df[(df.grp == g) & (df.dataset == d)]) for d in ("price", "rent")},
                 "index": {d: chain(pairs[(pairs.grp == g) & (pairs.dataset == d)]) for d in ("price", "rent")}}
             for g in ("terrace", "highrise", "semi", "detached")}
    ratio = pairs[pairs.dataset == "price"].ratio
    now = priced[priced.period_year == last]
    market = {
        "schemes": len(now),
        "up": round(100 * float((ratio > 1).mean())), "down": round(100 * float((ratio < 1).mean())),
        "flat": round(100 * float((ratio == 1).mean())),
        "bands": [{"max": m, "share": round(100 * float((now.value_mid <= m).mean()))}
                  for m in (300_000, 500_000, 800_000)],
    }
    for state, entry in states.items():
        p19 = priced[(priced.state == state) & (priced.period_year == 2019)].value_mid
        income = state_income.get(state)
        entry["multiple2019"] = (round(float(p19.median()) / (12 * income), 1)
                                 if income and len(p19) >= MIN_PAIRS else None)
    summary = {
        "year": last,
        "areas": areas,
        "recent": RECENT,
        "types": types,
        "market": market,
        "states": states,
        "national": {
            "history": {d: medians(df[df.dataset == d]) for d in ("price", "rent")},
            "index": {d: chain(pairs[pairs.dataset == d]) for d in ("price", "rent")},
        },
        "coverage": {"rows": len(raw), "mapped_pct": round(100 * float(priced.area.notna().mean()), 1)},
    }
    (OUT / "summary.json").write_text(json.dumps(summary, separators=(",", ":")), encoding="utf-8")
    (OUT / "geo.json").write_text(json.dumps(geo, separators=(",", ":")), encoding="utf-8")
    return summary
