"""Single-origin Railway storefront. Reuse the Compose site's browser policies."""

import mimetypes
import os
import re
from html import escape
from pathlib import Path

from app.main import app as api
from starlette.exceptions import HTTPException
from starlette.responses import HTMLResponse, Response
from starlette.staticfiles import StaticFiles
from starlette.types import Receive, Scope, Send

mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("application/manifest+json", ".webmanifest")

headers = re.findall(
    r'^add_header (\S+) "(.+)" always;',
    Path("security-headers.conf").read_text(),
    re.MULTILINE,
)


# Search engines index only the project pages; the demo catalogue is synthetic (README, ADR 0029).
INDEXED = {".": "/", "about": "/about"}
ORIGIN = os.environ.get("WEB_URL", "").rstrip("/")
VERIFY = os.environ.get("GOOGLE_SITE_VERIFICATION", "")
INDEX_HTML = Path("public/index.html")


def page(path: str) -> Response:
    """The single-page app shell, with a canonical link on indexed pages only."""
    extra = []
    if path in INDEXED and ORIGIN:
        extra.append(f'<link rel="canonical" href="{escape(ORIGIN + INDEXED[path])}" />')
    if VERIFY:
        extra.append(f'<meta name="google-site-verification" content="{escape(VERIFY)}" />')
    html = INDEX_HTML.read_text().replace("</head>", "".join(extra) + "</head>", 1)
    response = HTMLResponse(html)
    if path not in INDEXED:
        response.headers["X-Robots-Tag"] = "noindex"
    return response


class Storefront(StaticFiles):
    async def get_response(self, path, scope):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(status_code=404)
        try:
            response = await super().get_response(path, scope)
        except HTTPException as exc:
            if (
                exc.status_code != 404
                or path.startswith(("assets/", "catalogue/", "icons/"))
                or Path(path).suffix
            ):
                raise
            response = page(path)
        else:
            if path in (".", "index.html"):
                response = page(".")
        for name, value in headers:
            response.headers[name] = value
        response.headers["Cache-Control"] = (
            "public, max-age=31536000, immutable"
            if path.startswith("assets/")
            else "no-cache"
        )
        return response


api.mount("/", Storefront(directory="public", html=True))


async def app(scope: Scope, receive: Receive, send: Send) -> None:
    if scope["type"] == "http":
        path = scope["path"]
        if path in ("/robots.txt", "/sitemap.xml"):
            scope = dict(scope, path="/api/v1" + path)
    await api(scope, receive, send)
