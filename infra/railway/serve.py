"""Single-origin Railway storefront. Reuse the Compose site's browser policies."""

import mimetypes
import re
from pathlib import Path

from app.main import app as api
from starlette.exceptions import HTTPException
from starlette.staticfiles import StaticFiles
from starlette.types import Receive, Scope, Send

mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("application/manifest+json", ".webmanifest")

headers = re.findall(
    r'^add_header (\S+) "(.+)" always;',
    Path("security-headers.conf").read_text(),
    re.MULTILINE,
)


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
            response = await super().get_response("index.html", scope)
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
