"""Vercel entrypoint: the read-only API over the committed data/ snapshot."""
import os
import sys
from pathlib import Path
from urllib.parse import parse_qsl, urlencode

os.environ.setdefault("NAPIC_DATA_DIR", "/tmp/napic")  # only writable path on Vercel
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from napic.api import app  # noqa: E402


class RestorePath:
    """vercel.json forwards the requested path as ?__p=<path>; put it back before routing."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            pairs = parse_qsl(scope.get("query_string", b"").decode(), keep_blank_values=True)
            forwarded = next((v for k, v in pairs if k == "__p"), None)
            if forwarded is not None:
                rest = [(k, v) for k, v in pairs if k != "__p"]
                scope = {**scope, "path": "/" + forwarded.lstrip("/"),
                         "query_string": urlencode(rest).encode()}
        await self.inner(scope, receive, send)


app.add_middleware(RestorePath)
