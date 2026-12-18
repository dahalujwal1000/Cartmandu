import { useQueries } from "@tanstack/react-query";
import { productQuery } from "../catalog/api";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { ProductDetail } from "../../api/client";
import { useCurrentSales, useSale } from "../sales/api";
import "./showcase.css";

type Pick = { offerId?: string; slug: string; name: string; src: string };
const collection = [
  "amazon-basics-volume-limited-wired-over-ear-headphones-for-kids-with-two-ports-for-sharing",
  "solimo-25-ltrs-green-casual-backpack",
  "symbol-mens-red-sneakers",
];

function packshot(p: ProductDetail): Pick[] {
  const image = p.images.find((i) => i.source === "abo");
  return image && p.variants.some((v) => v.offers.some((o) => o.stock > 0))
    ? [{ slug: p.slug, name: p.name_en, src: image.thumb }]
    : [];
}

export function HeroShowcase({ recent }: { recent: ProductDetail[] }) {
  const sale = useCurrentSales().data?.find((event) => event.status === "running");
  const picks = recent.flatMap(packshot);
  return sale ? <Festival slug={sale.slug} recent={picks} /> : <Display picks={picks} />;
}

function Festival({ slug, recent }: { slug: string; recent: Pick[] }) {
  const event = useSale(slug).data;
  const offers = event?.event.status === "running" ? event.items : [];
  const sale = offers.flatMap(({ product: p, units_left, offer_id }) =>
    units_left > 0 && p.in_stock && p.image?.source === "abo"
      ? [{ slug: p.slug, name: p.name_en, src: p.image.thumb, offerId: offer_id }]
      : [],
  );
  return <Display picks={[...sale, ...recent]} />;
}

function Display({ picks }: { picks: Pick[] }) {
  const [failed, setFailed] = useState<string[]>([]);
  const defaults = useQueries({
    queries: collection.map((slug) => ({
      ...productQuery(slug),
      staleTime: 60000,
      retry: false,
      enabled: picks.filter((p) => !failed.includes(p.src)).length < 3,
    })),
  });
  const fallback = defaults.flatMap((r) => (r.data ? packshot(r.data) : []));
  const products: Pick[] = [];
  for (const pick of [...picks, ...fallback]) {
    if (
      !failed.includes(pick.src) &&
      !products.some((p) => p.slug === pick.slug || p.src === pick.src)
    )
      products.push(pick);
    if (products.length === 3) break;
  }
  if (!products.length) return <div aria-hidden="true" />;
  return (
    <div className="showcase">
      {products.map((p) => (
        <Link
          key={p.slug}
          lang="en"
          to={"/products/" + p.slug + (p.offerId ? "?offer=" + encodeURIComponent(p.offerId) : "")}
          title={p.name}
        >
          <img
            src={p.src}
            alt={p.name}
            onError={() => setFailed((prev) => [...prev, p.src])}
            decoding="async"
          />
        </Link>
      ))}
    </div>
  );
}
