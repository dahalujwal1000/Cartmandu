import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { ApiError, type SaleItem } from "../../api/client";
import { Box, Loading } from "../../components/Skeletons";
import { formatNumber } from "../../lib/money";
import { formatDateTime } from "../../lib/dates";
import { usePageTitle } from "../../hooks/usePageTitle";
import { cartErrorKey } from "../cart/errors";
import { CardGrid } from "../catalog/CardGrid";
import { ProductCard } from "../catalog/ProductCard";
import { ProductImage } from "../catalog/ProductImage";
import { SkeletonCards } from "../catalog/SkeletonCards";
import type { DealSort } from "../catalog/api";
import { saleName, useSale } from "./api";
import { Countdown } from "./Countdown";
import { FestivalMotion } from "./FestivalMotion";
import { festivalOf, useFestivalPage } from "./festivalSkin";
import { themes } from "./FestivalArt";
import { OfferFilters } from "./OfferFilters";

export function SalePage() {
  const { t, i18n } = useTranslation();
  const { slug = "" } = useParams();
  const sale = useSale(slug);
  // The page is the festival's: its decorations and motion dress the whole page, even before it
  // runs. An ended sale's page goes back to whatever festival is running now.
  const shown = sale.data?.event;
  useFestivalPage(shown && shown.status !== "ended" ? festivalOf(shown.theme) : undefined);
  usePageTitle(sale.data && saleName(sale.data.event, i18n.language));
  if (sale.isPending)
    return (
      <Loading className="space-y-3 sm:space-y-5">
        <Box className="h-7 w-16 rounded max-sm:hidden" />
        <Box className="h-28 rounded-2xl sm:h-44" />
        <Box className="h-21 rounded-xl lg:h-14" />
        <SkeletonCards />
      </Loading>
    );
  if (sale.isError) {
    const missing = sale.error instanceof ApiError && sale.error.problem.status === 404;
    return (
      <div className="surface space-y-4 p-6">
        <p role="alert">{missing ? t("sale.notFound") : t(cartErrorKey(sale.error))}</p>
        <Link className="btn-secondary" to="/deals">
          {t("sale.explore")}
        </Link>
      </div>
    );
  }
  const { event, items } = sale.data;
  const title = saleName(event, i18n.language);
  if (event.status === "ended")
    return (
      <section className="surface mx-auto max-w-2xl space-y-4 px-6 py-12 text-center">
        <h1 className="page-title wrap-anywhere">{title}</h1>
        <p className="text-stone-700">
          {t(
            Date.parse(event.ends_at) < Date.parse(event.starts_at)
              ? "sale.cancelled"
              : "sale.ended",
          )}{" "}
          <time dateTime={event.ends_at}>{formatDateTime(event.ends_at, i18n.language)}</time>
        </p>
        <Link to="/deals" className="btn-primary">
          {t("sale.explore")}
        </Link>
      </section>
    );
  const live = event.status === "running";
  const theme = event.theme ?? "classic";
  const decorated = theme !== "classic";
  const available = items.filter((i) => i.units_left > 0 && i.product.in_stock);
  const photos = [
    ...new Map(
      available.filter((i) => i.product.image).map((i) => [i.product.id, i.product]),
    ).values(),
  ].slice(0, 3);
  return (
    <div className="space-y-3 sm:space-y-5">
      <Link
        to="/deals"
        className="inline-flex items-center py-1 text-sm font-medium text-brand-800 hover:underline max-sm:sr-only max-sm:focus:not-sr-only"
      >
        ← {t("nav.deals")}
      </Link>
      <header
        data-theme={theme}
        style={decorated ? { backgroundColor: themes[theme] } : undefined}
        className={
          (decorated ? "festival-scene " : "") +
          "flex min-h-28 items-center justify-between gap-4 rounded-2xl bg-brand-900 p-4 text-white sm:min-h-44 sm:px-8"
        }
      >
        <FestivalMotion theme={theme} />
        <div className={"min-w-0 space-y-2 " + (decorated ? "festival-copy" : "")}>
          <h1 className="font-display text-2xl font-bold wrap-anywhere sm:text-4xl">{title}</h1>
          <p className="flex flex-wrap items-baseline gap-x-3 text-brand-100">
            {t(live ? "sale.endsIn" : "sale.startsIn")}{" "}
            <Countdown
              to={live ? event.ends_at : event.starts_at}
              className="text-lg font-semibold text-brass-200"
            />
          </p>
          {!live && <p className="text-sm text-brand-100">{t("sale.upcomingNote")}</p>}
        </div>
        {!decorated && photos.length > 0 && (
          <div aria-hidden="true" className="flex shrink-0 gap-2 max-sm:hidden">
            {photos.map((p, index) => (
              <div
                key={p.id}
                className={
                  "overflow-hidden rounded-xl bg-stone-50 " + (index === 2 ? "max-lg:hidden" : "")
                }
              >
                <ProductImage image={p.image} size="thumb" className="size-24 lg:size-32" />
              </div>
            ))}
          </div>
        )}
      </header>
      {available.length ? (
        <SaleOffers key={slug} items={available} live={live} />
      ) : (
        <div className="surface space-y-3 p-6 text-center">
          <p>{t("sale.empty")}</p>
          <Link to="/deals" className="btn-secondary">
            {t("sale.explore")}
          </Link>
        </div>
      )}
    </div>
  );
}

const withDelivery = (item: SaleItem) => item.sale_price_paisa + item.delivery_fee_paisa;

function SaleOffers({ items, live }: { items: SaleItem[]; live: boolean }) {
  const { t, i18n } = useTranslation();
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<DealSort>("discount");
  const categories = [
    ...new Map(items.map((i) => [i.product.category.slug, i.product.category])).values(),
  ];
  const current = categories.some((c) => c.slug === category) ? category : "";
  const visible = items.filter((i) => !current || i.product.category.slug === current);
  if (sort !== "discount")
    visible.sort((a, b) => (withDelivery(a) - withDelivery(b)) * (sort === "price_asc" ? 1 : -1));
  return (
    <>
      <OfferFilters
        categories={categories}
        category={current}
        onCategory={setCategory}
        sort={sort}
        onSort={setSort}
      />
      <CardGrid>
        {visible.map((item) => {
          const usual = item.regular_price_paisa + item.delivery_fee_paisa;
          const percent = Math.floor(((usual - withDelivery(item)) * 100) / usual);
          return (
            <ProductCard
              key={item.offer_id}
              product={item.product}
              promotion={{
                offerId: item.offer_id,
                preview: !live,
                price: withDelivery(item),
                usual,
                percent,
                seller: item.seller_name,
                badge: t("sale.off", { percent: formatNumber(percent, i18n.language) }),
                remaining:
                  live && item.units_left <= 5
                    ? t("sale.unitsLeft", {
                        count: item.units_left,
                        n: formatNumber(item.units_left, i18n.language),
                      })
                    : undefined,
              }}
            />
          );
        })}
      </CardGrid>
    </>
  );
}
