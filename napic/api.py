"""REST API over the NAPIC pipeline. Run: uvicorn napic.api:app"""
import csv
import io
import os
import statistics
import threading
import uuid
from pathlib import Path
from typing import List, Literal, Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import store

app = FastAPI(title="NAPIC price and rental API", version="1.0")
jobs, lock = {}, threading.Lock()
Dataset = Literal["price", "rent"]


def auth(x_api_key: Optional[str] = Header(None)):
    if os.getenv("VERCEL"):
        raise HTTPException(403, "read-only deployment: data is updated by the collect workflow")
    key = os.getenv("NAPIC_API_KEY")
    if key and x_api_key != key:
        raise HTTPException(401, "bad or missing X-API-Key")


class IngestRequest(BaseModel):
    years: Optional[List[int]] = None   # None = every year in the catalog
    states: Optional[List[str]] = None  # None = every state


@app.get("/health")
def health():
    return {"status": "ok", "catalog_files": len(store.load_catalog())}


@app.get("/years")
def years():
    cat = store.load_catalog()
    return {y: sum(c["year"] == y for c in cat) for y in sorted({c["year"] for c in cat})}


@app.get("/catalog")
def catalog(year: Optional[int] = None):
    return [c for c in store.load_catalog() if year is None or c["year"] == year]


@app.get("/coverage")
def coverage():
    return store.coverage()


def run_job(job_id, req):
    def progress(n, total, res):
        jobs[job_id].update(done=n, total=total)
        if res["status"] != "ok":
            jobs[job_id]["problems"].append(res)
    try:
        store.ingest(req.years, req.states, progress)
        jobs[job_id]["state"] = "finished"
    except Exception as e:
        jobs[job_id].update(state="crashed", error=str(e))
    finally:
        lock.release()


@app.post("/ingest", status_code=202, dependencies=[Depends(auth)])
def ingest(req: IngestRequest):
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "an ingest job is already running")
    job_id = uuid.uuid4().hex[:8]
    jobs[job_id] = {"state": "running", "done": 0, "total": None, "problems": []}
    threading.Thread(target=run_job, args=(job_id, req), daemon=True).start()
    return {"job_id": job_id}


@app.get("/ingest/{job_id}")
def job(job_id: str):
    if job_id not in jobs:
        raise HTTPException(404, "unknown job")
    return jobs[job_id]


@app.post("/upload", dependencies=[Depends(auth)])
def upload(year: int = Form(...), state: str = Form(...), file: UploadFile = File(...)):
    """Load a workbook you downloaded by hand."""
    content = file.file.read(30_000_001)
    if len(content) > 30_000_000:
        raise HTTPException(413, "file too large")
    con = store.connect()
    try:
        return store.save(con, f"upload:{file.filename}", year, store.norm_state(state), content)
    except Exception as e:
        raise HTTPException(422, f"could not parse workbook: {e}")
    finally:
        con.close()


def filters(state: Optional[str] = None, year: Optional[int] = None,
            report_year: Optional[int] = None, location: Optional[str] = None,
            property_type: Optional[str] = None, q: Optional[str] = None, latest: bool = True,
            district: Optional[str] = None):
    return dict(state=state, year=year, report_year=report_year, location=location,
                property_type=property_type, q=q, latest=latest, district=district)


@app.get("/summary/{dataset}")
def summary(dataset: Dataset, f: dict = Depends(filters)):
    """Median of scheme mid-values by year, under the same filters as /data."""
    _, rows = store.query(dataset, limit=None, **f)
    years = {}
    for r in rows:
        if r["value_mid"] is not None:
            years.setdefault(r["period_year"], []).append(r["value_mid"])
    return {"years": [{"year": y, "schemes": len(v), "median": statistics.median(v)}
                      for y, v in sorted(years.items())]}


@app.get("/data/{dataset}.csv")
def export(dataset: Dataset, f: dict = Depends(filters)):
    _, rows = store.query(dataset, limit=None, **f)
    def chunks(size=2000):  # the full export is tens of MB
        for i in range(0, max(len(rows), 1), size):
            buf = io.StringIO()
            w = csv.DictWriter(buf, fieldnames=store.COLS, extrasaction="ignore")
            if i == 0:
                buf.write("\ufeff")
                w.writeheader()
            w.writerows(rows[i:i + size])
            yield buf.getvalue()

    return StreamingResponse(chunks(), media_type="text/csv",
                             headers={"Content-Disposition": f"attachment; filename=napic_{dataset}.csv"})


@app.get("/data/{dataset}")
def data(dataset: Dataset, f: dict = Depends(filters),
         limit: int = Query(100, ge=1, le=5000), offset: int = Query(0, ge=0)):
    total, rows = store.query(dataset, limit=limit, offset=offset, **f)
    return {"total": total, "limit": limit, "offset": offset, "data": rows}


# Locally, serve the built dashboard too. On Vercel the CDN serves it.
DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if DIST.exists():
    app.mount("/", StaticFiles(directory=DIST, html=True))
