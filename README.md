# NAPIC price and rental API

FastAPI service over the NAPIC annual "Jadual Harga dan Sewa" workbooks. Data is stored in SQLite, one row per scheme per year.

## Coverage in catalog.csv

111 workbooks, report years 2019-2025, read from the NAPIC archive page on 31 December 2026.

| Report year | States listed |
|---|---|
| 2019, 2020, 2021, 2022, 2024, 2025 | 16 |
| 2023 | 15 (no Kelantan price/rental table) |

The archive search returned no "Jadual" files for 2003-2018 or 2026. Each report normally holds the previous year and the report year, so expect values from 2018 to 2025.

## Run

    pip install -r requirements-scraper.txt
    python cli.py ingest                 # all 111 files
    python cli.py export                 # write data/ for committing
    python cli.py coverage
    uvicorn napic.api:app

API docs: http://127.0.0.1:8000/docs

To load part of the data: `python cli.py ingest --year 2025 --state "WP KL"`.

Set `NAPIC_API_KEY` before exposing the service. `/ingest` and `/upload` then require the `X-API-Key` header.

Search page: http://127.0.0.1:8000/

## Deploy

    GitHub Actions (.github/workflows/collect.yml)  ->  data/*.csv in git  ->  Vercel (api/index.py, web/index.html)

- The workflow runs Mondays at 10:17 MYT, or by hand from the Actions tab. It runs from the default branch only, and needs read and write permission under Settings -> Actions -> General -> Workflow permissions.
- In Vercel, import this repo with no build settings. Each data commit redeploys it.
- On Vercel, `/ingest` and `/upload` return 403. The function rebuilds SQLite in `/tmp` from `data/` on a cold start.
- A run fails if any workbook cannot be downloaded or fully parsed. Data already held for a failed download is kept.
- The catalog is static. Add a new year's file links to `catalog.csv` when NAPIC publishes them.

## Endpoints

| Endpoint | Purpose |
|---|---|
| GET /data/price, /data/rent | Filter by state, year, report_year, location, property_type, q; page with limit and offset |
| GET /summary/price, /summary/rent | Median of scheme mid-values by year, same filters |
| GET /data/price.csv, /data/rent.csv | Same filters, CSV download |
| GET /catalog, /years, /coverage | What is listed and what has been loaded |
| POST /ingest, GET /ingest/{job_id} | Download and parse in the background |
| POST /upload | Load a workbook you downloaded yourself (year, state, file) |

`latest=true` (default) keeps only the newest report's figure where two reports cover the same year.

## Data status

Loaded 31 December 2026: all 111 workbooks, 157,512 price rows and 73,186 rental rows, years 2018 to 2025. A year that appears in two reports is stored twice; queries keep the newest by default.

Parser rules that differ from the notebooks:

- Sheets titled for non-residential property are skipped (Putrajaya 2021 sheet `2.3` is shop prices).
- Columns right of the table are ignored (Selangor 2019 sheet `4.3` has working columns with their own year headers).
- Change above 200% and gross yield above 50% are left blank (Putrajaya 2019 has prices in the change column).
- Property type spellings are merged, e.g. `SEMI - DETACH` and `SEMI-DETACHED`.

Known limits:

- Some source cells have typos, e.g. `125,00 - 133,000`. They are parsed as written. `value_raw` keeps the original text.
- Location is the district or mukim heading above the scheme, and its wording varies between states.
- The 2022 notebook row counts (7,049 price, 4,408 rent, 13 states) have not been compared.
- The transaction data page (napic.jpph.gov.my/ms/data-transaksi) is not included.
- The collect workflow ran on GitHub Actions on 31 December 2026 and read all 111 files. Not yet run on Vercel.
