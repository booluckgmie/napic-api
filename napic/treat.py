"""Clean-up of place and scheme names, applied to every parsed workbook.

NAPIC's headings are not consistent: Putrajaya rows carry no location, some states
head a block with the scheme name and list floors under it, and districts have
several spellings. Figures are never changed here, only names.
"""
import json
import re
from functools import lru_cache
from pathlib import Path

SINGLE = {"WP KUALA LUMPUR": "Kuala Lumpur", "WP PUTRAJAYA": "Putrajaya",
          "WP LABUAN": "Labuan", "PERLIS": "Perlis"}
# Sarawak is reported by division, which covers several DOSM districts.
DIVISIONS = {
    "Kuching": "Kuching|Bau|Lundu", "Samarahan": "Samarahan|Asajaya|Simunjan",
    "Serian": "Serian|Tebedu", "Sri Aman": "Sri Aman|Lubok Antu",
    "Betong": "Betong|Saratok|Pusa|Kabong", "Sarikei": "Sarikei|Maradong|Julau|Pakan",
    "Sibu": "Sibu|Kanowit|Selangau", "Mukah": "Mukah|Dalat|Daro|Matu|Tanjung Manis",
    "Bintulu": "Bintulu|Tatau|Sebauh", "Kapit": "Kapit|Song|Belaga|Bukit Mabong",
    "Miri": "Miri|Marudi|Subis|Beluru|Telang Usan", "Limbang": "Limbang|Lawas",
}
ALIASES = {"ipoh city": "kinta", "larut matang": "larut dan matang", "hulu langat": "ulu langat",
           "hulu selangor": "ulu selangor", "kuala terenganu": "kuala terengganu",
           "bandar baru": "bandar baharu", "jajajah tumpat": "tumpat",
           "melaka town": "melaka tengah", "labuk sugut": "beluran"}
FLOOR = re.compile(r"^(ground|lower|upper|first|second|third|fourth|fifth|sixth|\d+\s*(st|nd|rd|th))\b.*\b(floor|flr)\b|^(blo[ck]k?|level|tingkat|aras)\b", re.I)
PRESINT = re.compile(r"\b(?:presint|precinct|presinct)\s*(\d+)\b", re.I)


@lru_cache(maxsize=1)
def _districts():
    """(state, lower-case district) -> the area name NAPIC figures are grouped by."""
    geo = json.loads((Path(__file__).resolve().parent.parent / "geo" / "districts.geojson").read_text("utf-8"))
    out = {}
    for f in geo["features"]:
        state = f["properties"]["state"].upper().replace("W.P.", "WP")
        name = f["properties"]["district"]
        if state == "SARAWAK":
            name = next(d for d, names in DIVISIONS.items() if name in names.split("|"))
            out[(state, name.lower())] = name
        elif state not in SINGLE:
            out[(state, name.lower())] = name
    return out


def district_of(state, heading):
    """Resolve a location heading to a district (or Sarawak division); None if it is not one."""
    if state in SINGLE:
        return SINGLE[state]
    s = " ".join(str(heading or "").split()).lower()
    s = re.sub(r"\s*[\[(].*?[\])]", "", s)
    s = re.sub(r"^(jajahan|daerah|bahagian)\s+", "", s)
    return _districts().get((state, ALIASES.get(s, s)))


def is_place(state, heading):
    """Is this heading a location, as opposed to a scheme that has rows under it?"""
    if state in ("WP KUALA LUMPUR", "PERLIS", "WP PUTRAJAYA"):
        return bool(re.match(r"(mukim|pekan|bandar|se[ck]|presint|precinct)", heading, re.I))
    if state == "WP LABUAN":
        return False
    return district_of(state, heading) is not None


def _base(scheme):
    """Name without precinct and building-type words, to match spellings of one scheme."""
    s = PRESINT.sub(" ", re.sub(r"\(.*?\)", " ", scheme.lower()))
    s = re.sub(r"\b(apartment|apartments|pangsapuri|kondominium|condominium|residence|residensi)\b", " ", s)
    return " ".join(re.sub(r"[^a-z0-9]+", " ", s).split())


def locality(location):
    if not location:
        return location
    return re.sub(r"^(section|seksyen)\s*(\d+)\s*-\s*(\d+)$", r"Seksyen \2-\3", location, flags=re.I)


def apply(state, rows):
    """Set `district` and tidy `location` on rows from one workbook."""
    if state == "WP PUTRAJAYA":
        known = {}
        for r in rows:
            m = PRESINT.search(r["scheme"])
            if m and _base(r["scheme"]):
                known.setdefault(_base(r["scheme"]), set()).add(int(m.group(1)))
        for r in rows:
            m = PRESINT.search(r["scheme"])
            found = {int(m.group(1))} if m else known.get(_base(r["scheme"]), set())
            r["location"] = f"Presint {found.pop() if len(found) == 1 else ''}".strip() if len(found) == 1 else None
    for r in rows:
        r["location"] = locality(r["location"])
        r["district"] = district_of(state, r["location"])
    return rows
