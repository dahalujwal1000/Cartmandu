# ADR 0029: Page titles, share links and sitemap

Status: accepted (2026-12-10, roadmap M9, decision D1)

## Context

Every tab said "Cartmandu". A product link pasted into WhatsApp or Facebook showed no title,
price or photo, because the web app is a single-page app and link previews do not run
JavaScript. Search engines had no list of pages.

## Decision

- **Titles.** `usePageTitle(title)` sets "<title> · Cartmandu".
  - Pages with their own data set it themselves: product name, shop name, order number,
    search query or category, page not found.
  - Every other page gets a title from its route through `useRouteTitle()` in the layout
    (Help, My orders, the seller and admin tabs, and so on).
  - A page that sets its own title claims its path, so the route default does not
    overwrite it. Child effects run before the layout's.
- **Share links, without server-side rendering.**
  - `GET /api/v1/share/products/{slug}` returns a small HTML page. It has Open Graph and
    Twitter tags (title, lowest price, first photo as an absolute URL, canonical link) and
    a meta refresh plus a plain link to the product page.
  - Every value is HTML-escaped. A deleted product returns 404.
  - The product page's Share button opens the phone's share sheet, or copies this URL.
- **Sitemap and robots.txt** come from the API, at `/api/v1/sitemap.xml` and
  `/api/v1/robots.txt`, so they use the configured `WEB_BASE_URL`. This differs from the
  roadmap's static `public/robots.txt`, which would hard-code a host.
  - The web server forwards `/sitemap.xml` and `/robots.txt` to them. Vite does this in
    development; nginx will in M13.
  - The sitemap lists the home page, every category, and products with at least one
    listing on sale, with `lastmod`. Hidden listings (rejected sellers, paused offers)
    do not count.
  - robots.txt keeps crawlers out of private pages and the API, except the share pages.

## Consequences

- Crawlers that do not run JavaScript still see an empty app shell on product pages. Only
  the share URL has real tags. Full server rendering would need a different framework and
  is out of scope.
- The web image bakes in `vite.config.ts`. After changing it, recreate the web container
  (`podman compose up -d --force-recreate web`). `up --build` alone keeps the old
  container.
