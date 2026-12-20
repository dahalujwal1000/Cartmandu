"""Share links and crawler files (M9).

Link previews (WhatsApp, Facebook, X) read HTML without running JavaScript, and the web app is
a single-page app. So the Share button copies `/api/v1/share/products/{slug}`: a small page with
Open Graph and Twitter tags that sends people on to the product page. The sitemap and
robots.txt are generated here so they use the configured web address.
"""

from datetime import UTC
from html import escape
from urllib.parse import quote
from xml.sax.saxutils import escape as xml_escape

from fastapi import APIRouter
from fastapi.responses import HTMLResponse, PlainTextResponse, Response
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.deps import DbSession
from app.modules.catalog import service as catalog_service

router = APIRouter(tags=["share"])

# The pages search engines may index while the catalogue is synthetic (the web server sends
# `X-Robots-Tag: noindex` on every other page; see infra/railway/serve.py and nginx).
INDEXED_PAGES = ("/", "/about")


def _absolute(url: str) -> str:
    return url if url.startswith(("http://", "https://")) else get_settings().web_base_url + url


def _rupees(paisa: int) -> str:
    return f"Rs. {paisa // 100:,}" + (f".{paisa % 100:02d}" if paisa % 100 else "")


@router.get(
    "/share/products/{slug}",
    response_class=HTMLResponse,
    summary="A product's link preview page (Open Graph), forwarding to the product page",
)
def share_product(slug: str, session: DbSession) -> HTMLResponse:
    product = catalog_service.get_product(session, slug)  # 404 for deleted products
    target = f"{get_settings().web_base_url}/products/{quote(product.slug)}"
    title = f"{product.name_en} · Cartmandu"
    price = product.best_price_paisa
    description = (
        f"{_rupees(price)} on Cartmandu, with payment held in escrow until delivery."
        if price is not None
        else "On Cartmandu, with payment held in escrow until delivery."
    )
    image = _absolute(product.images[0].url) if product.images else None
    tags = [
        ('property="og:type"', "product"),
        ('property="og:site_name"', "Cartmandu"),
        ('property="og:title"', title),
        ('property="og:description"', description),
        ('property="og:url"', target),
        ('name="twitter:card"', "summary_large_image" if image else "summary"),
        ('name="twitter:title"', title),
        ('name="twitter:description"', description),
    ]
    if image:
        tags += [('property="og:image"', image), ('name="twitter:image"', image)]
    meta = "\n".join(f'    <meta {attr} content="{escape(value)}">' for attr, value in tags)
    page = f"""<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>{escape(title)}</title>
    <meta name="description" content="{escape(description)}">
    <meta name="robots" content="noindex">
{meta}
    <link rel="canonical" href="{escape(target)}">
    <meta http-equiv="refresh" content="0; url={escape(target)}">
  </head>
  <body>
    <p><a href="{escape(target)}">{escape(product.name_en)} on Cartmandu</a></p>
  </body>
</html>
"""
    return HTMLResponse(page, headers={"Cache-Control": "public, max-age=600"})


@router.get(
    "/sitemap.xml",
    response_class=Response,
    summary="Project pages, plus products and categories when the catalogue is indexed",
)
def sitemap(session: DbSession) -> Response:
    settings = get_settings()
    base = settings.web_base_url
    urls = [f"  <url><loc>{xml_escape(f'{base}{path}')}</loc></url>" for path in INDEXED_PAGES]
    if settings.seo_index_catalogue:
        urls += _catalogue_urls(session, base)
    body = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls)
        + "\n</urlset>\n"
    )
    return Response(body, media_type="application/xml")


def _catalogue_urls(session: Session, base: str) -> list[str]:
    products, categories = catalog_service.sitemap(session)
    urls = [
        f"  <url><loc>{xml_escape(f'{base}/products?category={quote(c)}')}</loc></url>"
        for c in categories
    ]
    urls += [
        f"  <url><loc>{xml_escape(f'{base}/products/{quote(slug)}')}</loc>"
        f"<lastmod>{updated.astimezone(UTC).date().isoformat()}</lastmod></url>"
        for slug, updated in products
    ]
    return urls


@router.get("/robots.txt", response_class=PlainTextResponse, summary="Crawler rules")
def robots() -> PlainTextResponse:
    base = get_settings().web_base_url
    lines = [
        "User-agent: *",
        # Private pages: nothing to index, and no reason for crawlers to load them.
        *(
            f"Disallow: {p}"
            for p in ("/account", "/cart", "/checkout", "/orders", "/seller", "/admin", "/rider")
        ),
        "Disallow: /api/",
        "Allow: /api/v1/share/",
        f"Sitemap: {base}/sitemap.xml",
        "",
    ]
    return PlainTextResponse("\n".join(lines))
