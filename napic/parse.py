"""Parse NAPIC 'Jadual Harga dan Sewa' workbooks into long-format rows.

Sheet rules come from the two source notebooks: sheets ending '.1' are prices,
'.3' are rentals. Year columns are read from the header, not hardcoded.
"""
import re
from io import BytesIO

import pandas as pd

SUFFIX = {".1": "price", ".3": "rent"}
# Columns before the first year column: price sheets have 4, rental sheets 2.
LEADING = {"price": ["name", "sample_size", "avg_land_sm", "avg_floor_sm"],
           "rent": ["name", "avg_floor_sm"]}
NOTE = re.compile(r"^(nota?|note|source|sumber|\*|nd\b|\()", re.I)
AREA = re.compile(r"^(mukim|bandar|pekan|seksyen|section|town|bahagian|daerah|district|city)\b", re.I)
NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")


def blank(v):
    return v is None or (isinstance(v, float) and pd.isna(v)) or str(v).strip() == ""


def value_range(v):
    """'250,000 - 388,000' -> (250000, 388000). ND, '-' and text -> (None, None)."""
    if blank(v):
        return None, None
    if isinstance(v, (int, float)):
        return float(v), float(v)
    s = str(v).strip()
    if not re.fullmatch(r"(RM)?\s*[\d,.]+(\s*(-|–|to)\s*(RM)?\s*[\d,.]+)?\s*\*?", s):
        return None, None
    nums = [float(n.replace(",", "")) for n in NUMBER.findall(s)]
    return nums[0], nums[-1]


def number(v):
    return value_range(v)[0]


def signed(v):
    if blank(v):
        return None
    try:
        return float(str(v).replace(",", "").replace("%", ""))
    except ValueError:
        return None


def find_header(df, dataset, report_year):
    """Return (first_data_row, {col: year}, years_inferred) or None."""
    lead = len(LEADING[dataset])
    for i in range(min(15, len(df))):
        years = {}
        for c, v in enumerate(df.iloc[i]):
            m = re.fullmatch(r"\s*(20\d\d)(\.0)?\s*[pP*]?\s*", str(v))
            if m:
                years[c] = int(m.group(1))
        if len(years) >= 2 and min(years) == lead:
            return i + 1, years, False
    # Fallback: the fixed layout used by the notebooks (skiprows=5, drop one row).
    width = lead + (3 if dataset == "price" else 2)
    if df.shape[1] >= width and len(df) > 7:
        return 7, {lead: report_year - 1, lead + 1: report_year}, True
    return None


def parse_sheet(df, dataset, report_year):
    head = find_header(df, dataset, report_year)
    if head is None:
        return None
    start, years, inferred = head
    lead = LEADING[dataset]
    pct_col = max(years) + 1 if dataset == "price" else None
    rows, location, ptype = [], None, None
    for r in range(start, len(df)):
        cells = list(df.iloc[r])
        name = "" if blank(cells[0]) else " ".join(str(cells[0]).split())
        if not name:
            continue
        if all(blank(v) for v in cells[1:]):  # heading row
            if NOTE.match(name):
                continue
            if AREA.match(name) and not name.isupper():
                location = name
            elif name.isupper():
                ptype = name
            elif len(name) <= 60 and not re.search(r"\d", name):
                location = name
            continue
        info = {c: number(cells[i]) for i, c in enumerate(lead) if i}
        values = {y: cells[c] for c, y in years.items()}
        parsed = {y: value_range(v) for y, v in values.items()}
        # Skip sub-header rows such as '(s.m)': nothing numeric anywhere.
        if all(x is None for x in info.values()) and all(p[0] is None for p in parsed.values()):
            continue
        pct = signed(cells[pct_col]) if pct_col is not None and pct_col < len(cells) else None
        for year, (lo, hi) in parsed.items():
            rows.append({
                "dataset": dataset, "report_year": report_year, "period_year": year,
                "property_type": ptype, "location": location, "scheme": name,
                "sample_size": info.get("sample_size"), "avg_land_sm": info.get("avg_land_sm"),
                "avg_floor_sm": info.get("avg_floor_sm"),
                "value_raw": None if blank(values[year]) else str(values[year]),
                "value_min": lo, "value_max": hi,
                "value_mid": None if lo is None else (lo + hi) / 2,
                "change_pct": pct if year == max(years.values()) else None,
                "years_inferred": int(inferred),
            })
    return rows


def parse_workbook(content: bytes, report_year: int):
    """Return (rows, report) where report lists what was and was not parsed."""
    xls = pd.ExcelFile(BytesIO(content))
    rows, report = [], {"sheets": xls.sheet_names, "parsed": [], "unrecognised": []}
    for sheet in xls.sheet_names:
        dataset = SUFFIX.get(sheet.strip()[-2:])
        if not dataset:
            continue
        df = pd.read_excel(xls, sheet_name=sheet, header=None)
        out = parse_sheet(df, dataset, report_year)
        if out:
            for row in out:
                row["sheet"] = sheet
            rows += out
            report["parsed"].append(sheet)
        else:
            report["unrecognised"].append(sheet)
    return rows, report
