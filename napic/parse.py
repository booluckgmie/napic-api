"""Parse NAPIC 'Jadual Harga dan Sewa' workbooks into long-format rows.

Sheet rules come from the two source notebooks: sheets ending '.1' are prices,
'.3' are rentals. Year columns are read from the header, not hardcoded.
"""
import re
from io import BytesIO

import pandas as pd

from . import treat

SUFFIX = {".1": "price", ".3": "rent"}
# Columns before the first year column: price sheets have 4, rental sheets 2.
LEADING = {"price": ["name", "sample_size", "avg_land_sm", "avg_floor_sm"],
           "rent": ["name", "avg_floor_sm"]}
NOTE = re.compile(r"^(nota?|note|source|sumber|\*|nd\b|\()", re.I)
AREA = re.compile(r"^(mukim|bandar|pekan|seksyen|section|town|bahagian|daerah|district|city)\b", re.I)
NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")


def blank(v):
    return v is None or (isinstance(v, float) and pd.isna(v)) or str(v).strip() == ""


def value_range(v, money=False):
    """'250,000 - 388,000' -> (250000, 388000). ND, '-' and text -> (None, None)."""
    if blank(v):
        return None, None
    if isinstance(v, (int, float)):
        return (None, None) if money and v <= 0 else (float(v), float(v))
    s = str(v).strip().replace("*", "")
    s = re.sub(r"\s*,\s*", ",", s).strip()
    if money:  # '180,000 - 250.000' is a typo for 250,000
        s = re.sub(r"[.,]{2,}", ",", s)
        s = re.sub(r"(?<=\d)\.(?=\d{3}(?!\d))", ",", s)
    if not re.fullmatch(r"(RM)?\s*[\d,.]+(\s*(-|–|to)\s*(RM)?\s*[\d,.]+)?\s*\*?", s):
        return None, None
    nums = [float(n.replace(",", "")) for n in NUMBER.findall(s)]
    if money:
        nums = [n for n in nums if n > 0]
    if not nums:
        return None, None
    return min(nums[0], nums[-1]), max(nums[0], nums[-1])


def number(v):
    return value_range(v)[0]


def signed(v):
    if blank(v):
        return None
    if str(v).strip().lower() == "stable":
        return 0.0
    try:
        return float(str(v).replace(",", "").replace("%", ""))
    except ValueError:
        return None


def plausible(v, limit):
    """NAPIC workbooks have formula slips (a price in a % column). Drop those."""
    return v if v is not None and abs(v) <= limit else None


def property_type(name):
    """One spelling for the variants used across states and years."""
    s = re.sub(r"\s*-\s*", "-", " ".join(name.split()))
    for pat, rep in ((r"\bTHERE\b", "THREE"), (r"\bDETACH\b", "DETACHED"), (r"\bTERRACED\b", "TERRACE"),
                     (r"\bSEMI DETACHED\b", "SEMI-DETACHED"), (r"\b(LOW|MEDIUM|HIGH) COST\b", r"\1-COST"),
                     (r"\bAND-HALF\b", "AND HALF"), (r"\bA-HALF\b", "A HALF"),
                     (r"\bAND HALF\b", "AND A HALF"), (r"\bONE A HALF\b", "ONE AND A HALF")):
        s = re.sub(pat, rep, s)
    return s


def find_header(df, dataset, report_year):
    """Return (first_data_row, {col: year}, years_inferred) or None."""
    lead = len(LEADING[dataset])
    for i in range(min(15, len(df))):
        years = {}
        for c, v in enumerate(df.iloc[i]):
            m = re.fullmatch(r"\s*(20\d\d)(\.0)?\s*[pP*]?\s*", str(v))
            if m:
                years[c] = int(m.group(1))
        # Only the run starting at the first value column: some sheets carry
        # working columns with their own year headers further right.
        run = lead
        while run in years:
            run += 1
        years = {c: years[c] for c in range(lead, run)}
        if len(years) >= 2:
            return i + 1, years, False
    # Fallback: the fixed layout used by the notebooks (skiprows=5, drop one row).
    width = lead + (3 if dataset == "price" else 2)
    if df.shape[1] >= width and len(df) > 7:
        return 7, {lead: report_year - 1, lead + 1: report_year}, True
    return None


def parse_sheet(df, dataset, report_year, state=None):
    head = find_header(df, dataset, report_year)
    if head is None:
        return None
    start, years, inferred = head
    lead = LEADING[dataset]
    # Both sheets have a change column after the years; rental sheets add gross yield.
    pct_col = max(years) + 1
    # Ignore everything right of the table (notes and working columns).
    df = df.iloc[:, :pct_col + (2 if dataset == "rent" else 1)]
    rows, location, ptype, parent = [], None, None, None
    for r in range(start, len(df)):
        cells = list(df.iloc[r])
        above = list(df.iloc[r - 1])
        # A district heading follows a blank row or a property type heading.
        opens_block = all(blank(v) for v in above[1:]) and (blank(above[0]) or str(above[0]).isupper())
        name = "" if blank(cells[0]) else " ".join(str(cells[0]).split())
        if not name:
            continue
        if all(blank(v) for v in cells[1:]):  # heading row
            if NOTE.match(name):
                continue
            if state and not name.isupper():
                if treat.is_place(state, name):
                    location, parent = name, None
                elif not treat.FLOOR.match(name):
                    parent = name  # a scheme that has floors or blocks under it
                continue
            if AREA.match(name) and not name.isupper() and (opens_block or re.match(r"(mukim|bahagian|daerah|se[ck])", name, re.I)):
                location = name
            elif name.isupper():
                ptype, parent = property_type(name), None
            elif opens_block and len(name) <= 60 and not re.search(r"\d", name):
                location = name
            continue
        info = {c: number(cells[i]) for i, c in enumerate(lead) if i}
        values = {y: cells[c] for c, y in years.items()}
        parsed = {y: value_range(v, money=True) for y, v in values.items()}
        # Skip sub-header rows such as '(s.m)': nothing numeric anywhere.
        if all(x is None for x in info.values()) and all(p[0] is None for p in parsed.values()):
            continue
        if treat.FLOOR.match(name):
            name = f"{parent} ({name})" if parent else name
        else:
            parent = None
        pct = signed(cells[pct_col]) if pct_col < len(cells) else None
        has_yield = dataset == "rent" and pct_col + 1 < len(cells)
        gross = signed(cells[pct_col + 1]) if has_yield else None
        for year, (lo, hi) in parsed.items():
            rows.append({
                "dataset": dataset, "report_year": report_year, "period_year": year,
                "property_type": ptype, "location": location, "scheme": name,
                "sample_size": info.get("sample_size"), "avg_land_sm": info.get("avg_land_sm"),
                "avg_floor_sm": info.get("avg_floor_sm"),
                "value_raw": None if blank(values[year]) else str(values[year]),
                "value_min": lo, "value_max": hi,
                "value_mid": None if lo is None else (lo + hi) / 2,
                "change_pct": plausible(pct, 200) if year == max(years.values()) else None,
                "gross_yield_pct": plausible(gross, 50) if year == max(years.values()) else None,
                "years_inferred": int(inferred),
            })
    return rows


def parse_workbook(content: bytes, report_year: int, state: str = None):
    """Return (rows, report) where report lists what was and was not parsed."""
    xls = pd.ExcelFile(BytesIO(content))
    rows, report = [], {"sheets": xls.sheet_names, "parsed": [], "unrecognised": []}
    for sheet in xls.sheet_names:
        dataset = SUFFIX.get(sheet.strip()[-2:])
        if not dataset:
            continue
        df = pd.read_excel(xls, sheet_name=sheet, header=None)
        title = " ".join(str(v) for v in df.iloc[:5].values.ravel() if isinstance(v, str)).lower()
        if re.search(r"(prices|rentals?) of", title) and "residential" not in title:
            continue  # e.g. 'Prices of Shop' numbered like a rental sheet
        out = parse_sheet(df, dataset, report_year, state)
        if out:
            for row in out:
                row["sheet"] = sheet
            rows += out
            report["parsed"].append(sheet)
        else:
            report["unrecognised"].append(sheet)
    return (treat.apply(state, rows) if state else rows), report
