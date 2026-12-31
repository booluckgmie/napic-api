"""Synthetic workbooks that copy the sheet layout used in the two notebooks."""
import io
import os
import tempfile

os.environ["NAPIC_DATA_DIR"] = tempfile.mkdtemp()
os.environ["NAPIC_SNAPSHOT_DIR"] = tempfile.mkdtemp()

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import Workbook  # noqa: E402

from napic import store  # noqa: E402
from napic.api import app  # noqa: E402

client = TestClient(app)


def workbook(year, header_years=True):
    wb = Workbook()
    price = wb.active
    price.title = "T1.1"
    rent = wb.create_sheet("T1.3")
    y = [year - 1, year] if header_years else ["a", "b"]
    for ws, lead in ((price, ["Scheme", "Sample", "Land", "Floor"]), (rent, ["Scheme", "Floor"])):
        for i in range(5):
            ws.append([f"Title {i}"])
        ws.append(lead + y + (["Change"] if lead[1] == "Sample" else []))
        ws.append([None] + ["(s.m)"])
    price.append(["SINGLE STOREY TERRACE"])
    price.append(["Mukim 13"])
    price.append(["Taman A", 2, 140.5, 90, 200000, "250,000 - 388,000", -4.5])
    price.append(["Taman B", 1, 100, 80, "ND", 300000, "ND"])
    price.append(["Nota: ND - tiada data"])
    rent.append(["CONDOMINIUM"])
    rent.append(["Bahagian Miri"])
    rent.append(["Serene Height", 150, None, "950 - 1,300", "Stable", 4.5])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def upload(year, **kw):
    return client.post("/upload", data={"year": year, "state": "WP KL"},
                       files={"file": (f"{year}.xlsx", workbook(year, **kw))})


def test_upload_query_and_latest():
    assert upload(2021).json()["status"] == "ok"
    assert upload(2022).json()["rows"] == 6
    d = client.get("/data/price", params={"year": 2022, "state": "WP KL"}).json()
    a = next(r for r in d["data"] if r["scheme"] == "Taman A")
    assert (a["value_min"], a["value_max"], a["value_mid"]) == (250000, 388000, 319000)
    assert a["location"] == "Mukim 13" and a["change_pct"] == -4.5
    # 2021 is in both reports: the 2022 report wins by default.
    assert {r["report_year"] for r in client.get("/data/price?year=2021").json()["data"]} == {2022}
    assert client.get("/data/price?year=2021&latest=false").json()["total"] == 4
    r = client.get("/data/rent?year=2022").json()["data"][0]
    assert (r["value_mid"], r["change_pct"], r["gross_yield_pct"]) == (1125, 0.0, 4.5)
    s = client.get("/summary/price").json()["years"]
    assert [y["year"] for y in s] == [2020, 2021, 2022]
    assert client.get("/data/price.csv").text.startswith("\ufeffurl,state")


def test_reupload_does_not_duplicate():
    upload(2022)
    upload(2022)
    assert client.get("/data/price?report_year=2022").json()["total"] == 4


def test_header_without_years_is_flagged():
    upload(2019, header_years=False)
    d = client.get("/data/price?report_year=2019").json()["data"]
    assert d and all(r["years_inferred"] == 1 for r in d)


def test_bad_input():
    bad = client.post("/upload", data={"year": 2022, "state": "JOHOR"}, files={"file": ("x.xlsx", b"nope")})
    assert bad.status_code == 422
    assert client.get("/data/other").status_code == 422
    try:
        store.download("https://example.com/x.xlsx")
    except ValueError:
        pass
    else:
        raise AssertionError("foreign host accepted")


def test_key_required(monkeypatch):
    monkeypatch.setenv("NAPIC_API_KEY", "s3")
    assert client.post("/ingest", json={}).status_code == 401


def test_snapshot_round_trip():
    con = store.connect()
    store.save(con, "https://napic.jpph.gov.my/x.xlsx", 2018, "JOHOR", workbook(2018))
    con.close()
    before = client.get("/data/price?report_year=2018").json()
    store.export()
    (store.DATA / "napic.db").unlink()
    assert before["total"] and client.get("/data/price?report_year=2018").json() == before


def test_vercel_is_read_only(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    assert client.post("/ingest", json={}).status_code == 403


def test_messy_cells_and_non_residential_sheets():
    from napic.parse import parse_workbook, property_type, value_range
    assert value_range("180,000 - 250.000", money=True) == (180000, 250000)
    assert value_range("1,500 - 2, 200*", money=True) == (1500, 2200)
    assert value_range(",", money=True) == value_range("000 - 000", money=True) == (None, None)
    assert property_type("DOUBLE STOREY SEMI - DETACH") == "DOUBLE STOREY SEMI-DETACHED"
    wb = Workbook()
    ws = wb.active
    ws.title = "2.3"
    for row in (["Harga Kedai"], ["Prices of Shop"], [], [], [], ["Scheme", "Floor", 2020, 2021], [], ["Lot 1", 90, 1, 2]):
        ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    assert parse_workbook(buf.getvalue(), 2021)[0] == []


def test_insights_helpers():
    import pandas as pd
    from napic import insights
    geo = insights.districts()
    members = insights.areas_of(geo)
    assert len(members[("SARAWAK", "Miri")]) == 5
    assert insights.group("DOUBLE STOREY SEMI-DETACHED") == "semi"
    pairs = pd.DataFrame({"report_year": [2019] * 20 + [2020] * 20, "ratio": [1.1] * 20 + [1.0] * 20})
    assert insights.chain(pairs) == {2018: 100.0, 2019: 110.0, 2020: 110.0}
    assert insights.chain(pairs.head(5)) == {}


def test_place_treatment():
    from napic import treat
    assert treat.district_of("MELAKA", "Melaka Town") == "Melaka Tengah"
    assert treat.district_of("SELANGOR", "Hulu Langat") == "Ulu Langat"
    assert treat.district_of("SARAWAK", "Bahagian Miri") == "Miri"
    assert treat.district_of("NEGERI SEMBILAN", "Cempaka Court") is None
    names = ["PPA1M Larai Presint 6", "PPA1M Larai", "Putrajaya Precinct 15", "Unknown Court"]
    rows = treat.apply("WP PUTRAJAYA", [{"scheme": n, "location": None} for n in names])
    assert [r["location"] for r in rows] == ["Presint 6", "Presint 6", "Presint 15", None]
    assert {r["district"] for r in rows} == {"Putrajaya"}


def test_floor_rows_keep_their_scheme():
    from napic.parse import parse_workbook
    wb = Workbook()
    ws = wb.active
    ws.title = "1.3"
    for row in (["x"], [], [], [], [], ["Scheme", "Floor", 2024, 2025], [], ["FLAT"], [], ["Seremban"],
                ["Cempaka Court"], ["Ground Floor", 60, 500, 550], ["1st Floor", 60, 450, 500],
                ["Taman Lain", 70, 600, 600]):
        ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    rows, _ = parse_workbook(buf.getvalue(), 2025, "NEGERI SEMBILAN")
    assert {r["district"] for r in rows} == {"Seremban"}
    assert sorted({r["scheme"] for r in rows}) == ["Cempaka Court (1st Floor)", "Cempaka Court (Ground Floor)", "Taman Lain"]
