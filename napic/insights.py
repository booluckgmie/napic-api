"""Build the dashboard's data from the snapshot: python cli.py insights

Writes frontend/public/insights/{summary,geo}.json and one scheme list per area.
An "area" is a DOSM district, except in Sarawak where NAPIC reports by division.
Boundaries and 2019 household income: DOSM data-open (CC BY 4.0), see geo/.
"""
import json
import re

import pandas as pd

from . import store

OUT = store.ROOT / "frontend" / "public" / "insights"
GEO = store.ROOT / "geo"

STATE_NAMES = {"W.P. KUALA LUMPUR": "WP KUALA LUMPUR", "W.P. LABUAN": "WP LABUAN",
               "W.P. PUTRAJAYA": "WP PUTRAJAYA"}
SINGLE = {"WP KUALA LUMPUR": "Kuala Lumpur", "WP PUTRAJAYA": "Putrajaya",
          "WP LABUAN": "Labuan", "PERLIS": "Perlis"}
DIVISIONS = {
    "Kuching": "Kuching Bau Lundu", "Samarahan": "Samarahan Asajaya Simunjan",
    "Serian": "Serian Tebedu", "Sri Aman": "Sri Aman|Lubok Antu",
    "Betong": "Betong Saratok Pusa Kabong", "Sarikei": "Sarikei Maradong Julau Pakan",
    "Sibu": "Sibu Kanowit Selangau", "Mukah": "Mukah Dalat Daro Matu Tanjung Manis",
    "Bintulu": "Bintulu Tatau Sebauh", "Kapit": "Kapit Song Belaga Bukit Mabong",
    "Miri": "Miri Marudi Subis Beluru Telang Usan", "Limbang": "Limbang Lawas",
}
ALIASES = {"ipoh city": "kinta", "larut matang": "larut dan matang", "hulu langat": "ulu langat",
           "hulu selangor": "ulu selangor", "kuala terenganu": "kuala terengganu",
           "bandar baru": "bandar baharu", "jajajah tumpat": "tumpat"}
MIN_PAIRS = 20  # fewer matched schemes than this and a yearly change is noise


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


def area_lookup(geo):
    """(state, normalised NAPIC location) -> area name, and area -> member districts."""
    members, lookup = {}, {}
    for f in geo["features"]:
        state, district = f["properties"]["state"], f["properties"]["district"]
        if state in SINGLE:
            area = SINGLE[state]
        elif state == "SARAWAK":
            area = next(d for d, names in DIVISIONS.items()
                        if re.search(rf"(^|[ |]){district}($|[ |])", names))
        else:
            area = district
            lookup[(state, district.lower())] = area
        members.setdefault((state, area), []).append(district)
        f["properties"]["area"] = f"{state}|{area}"
    for d in DIVISIONS:
        lookup[("SARAWAK", d.lower())] = d
    return lookup, members


def area_of(state, location, lookup):
    if state in SINGLE:
        return SINGLE[state]
    s = re.sub(r"^(jajahan|daerah|bahagian)\s+", "", " ".join(str(location or "").split()).lower())
    return lookup.get((state, ALIASES.get(s, s)))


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
    lookup, members = area_lookup(geo)
    raw = load()
    raw["area"] = [area_of(s, l, lookup) for s, l in zip(raw.state, raw.location)]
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
        for g in ("terrace", "highrise", "semi", "detached", "other"):
            entry["groups"][g] = {
                "price": sorted(int(x) for x in price[(price.grp == g) & (price.period_year == last)].value_mid),
                "rent": sorted(int(x) for x in rent[(rent.grp == g) & (rent.period_year == last)].value_mid),
            }
        p19 = price[price.period_year == 2019].value_mid
        entry["multiple2019"] = (round(float(p19.median()) / (12 * income), 1)
                                 if income and len(p19) >= MIN_PAIRS else None)

        schemes = {}
        for r in a.itertuples():
            key = (r.scheme, r.property_type, r.location if state == "WP KUALA LUMPUR" else "")
            s = schemes.setdefault(key, {"n": r.scheme, "t": r.property_type, "g": r.grp,
                                         "l": r.location, "p": {}, "r": {}, "y": None, "s": None})
            s["p" if r.dataset == "price" else "r"][int(r.period_year)] = int(r.value_mid)
            if r.period_year == last:
                if r.dataset == "rent" and pd.notna(r.gross_yield_pct):
                    s["y"] = round(float(r.gross_yield_pct), 1)
                if r.dataset == "price" and pd.notna(r.sample_size):
                    s["s"] = int(r.sample_size)
        current = [s for s in schemes.values() if last in s["p"] or last in s["r"]]
        # Buy-or-rent needs both figures for the same scheme.
        entry["pairs"] = [[s["p"][last], s["r"][last], s["g"]] for s in current
                          if last in s["p"] and last in s["r"]]
        yields = [s["y"] for s in current if s["y"]]
        entry["yield"] = round(float(pd.Series(yields).median()), 1) if len(yields) >= 5 else None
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
