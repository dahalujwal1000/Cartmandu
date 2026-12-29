"""Single-origin Railway storefront. Reuse the Compose site's browser policies."""

import mimetypes
import os
import re
from html import escape
from pathlib import Path

from app.main import app as api
from starlette.datastructures import Headers
from starlette.exceptions import HTTPException
from starlette.responses import HTMLResponse, Response
from starlette.staticfiles import StaticFiles
from starlette.types import Receive, Scope, Send

mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("application/vnd.android.package-archive", ".apk")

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


# How long a browser keeps a file without asking again, as in nginx/default.conf. A script or
# stylesheet has a new name in every release; a photo hardly ever changes.
KEEP = {
    "assets/": "public, max-age=31536000, immutable",
    "catalogue/": "public, max-age=2592000",
}


class Storefront(StaticFiles):
    async def get_file(self, path: str, scope: Scope) -> Response:
        """The file, or its Brotli copy (apps/web/vite.config.ts) if the browser takes it: about
        15% smaller than the gzip the host makes of it."""
        packed = path + ".br"
        if not path.startswith("assets/") or not self.lookup_path(packed)[1]:
            return await super().get_response(path, scope)
        accepted = Headers(scope=scope).get("accept-encoding", "")
        if "br" in re.split(r"[\s,;]+", accepted):
            response = await super().get_response(packed, scope)
            response.headers["Content-Encoding"] = "br"
        else:
            response = await super().get_response(path, scope)
        response.headers["Vary"] = "Accept-Encoding"
        return response

    async def get_response(self, path, scope):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(status_code=404)
        try:
            response = await self.get_file(path, scope)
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
        response.headers["Cache-Control"] = next(
            (keep for folder, keep in KEEP.items() if path.startswith(folder)), "no-cache"
        )
        return response


api.mount("/", Storefront(directory="public", html=True))


async def app(scope: Scope, receive: Receive, send: Send) -> None:
    if scope["type"] == "http":
        path = scope["path"]
        if path in ("/robots.txt", "/sitemap.xml"):
            scope = dict(scope, path="/api/v1" + path)
    await api(scope, receive, send)
