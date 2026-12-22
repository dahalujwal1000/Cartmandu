import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";

import { api, toApiError, type ApiError } from "../../api/client";
import { Box, Loading } from "../../components/Skeletons";
import { formatDay } from "../../lib/dates";
import { formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { ProductGrid } from "../catalog/ProductGrid";
import { SkeletonCards } from "../catalog/SkeletonCards";
import { usePageTitle } from "../../hooks/usePageTitle";
import { ChatButton } from "../chat/ChatButton";

function useShop(slug: string) {
  return useQuery({
    queryKey: ["shops", slug],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/shops/{slug}", {
        params: { path: { slug } },
      });
      if (error || !data) throw toApiError(error, response.status);
      return data;
    },
    retry: (count, error) => (error as ApiError).problem?.status !== 404 && count < 2,
  });
}

function percent(value: number, lang: string): string {
  return new Intl.NumberFormat(lang.startsWith("ne") ? "ne-NP" : "en-IN", {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(value);
}

/** A seller's public page: who they are, how they have done, and what they sell (M5). */
export function ShopPage() {
  const { slug = "" } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const shop = useShop(slug);
  usePageTitle(shop.data?.name);

  if (shop.isPending) {
    return (
      <Loading className="space-y-6">
        <Box className="h-64 rounded-xl" />
        <SkeletonCards />
      </Loading>
    );
  }
  if (shop.isError) {
    const missing = (shop.error as ApiError).problem?.status === 404;
    return (
      <p role="alert" className="surface px-6 py-10 text-center text-stone-700">
        {missing ? t("shops.notFound") : t(cartErrorKey(shop.error))}
      </p>
    );
  }
  const s = shop.data;
  const facts: { label: string; value: string }[] = [
    {
      label: t("shops.rating"),
      value:
        s.rating_average != null
          ? t("shops.ratingValue", {
              average: formatNumber(s.rating_average, lang),
              count: s.rating_count,
            })
          : t("shops.noRatings"),
    },
    { label: t("shops.completed"), value: formatNumber(s.orders_completed, lang) },
    {
      label: t("shops.onTime"),
      value: s.on_time_rate
        ? t("shops.rateValue", {
            rate: percent(s.on_time_rate.value, lang),
            count: s.on_time_rate.out_of,
          })
        : t("shops.tooFew"),
    },
    {
      label: t("shops.cancelled"),
      value: s.cancellation_rate
        ? t("shops.rateValue", {
            rate: percent(s.cancellation_rate.value, lang),
            count: s.cancellation_rate.out_of,
          })
        : t("shops.tooFew"),
    },
  ];

  return (
    <div className="space-y-6">
      <section aria-labelledby="shop-heading" className="surface space-y-4 p-5 sm:p-6">
        <div className="space-y-1">
          <h1
            id="shop-heading"
            lang="en"
            className="text-[1.85rem] leading-tight font-semibold sm:text-4xl"
          >
            {s.name}
          </h1>
          <ChatButton body={{ seller_id: s.seller_id }} seller={s.name} />
          <p className="flex flex-wrap gap-x-3 text-stone-700">
            {s.verified && (
              <span className="font-medium text-juniper-700">{t("catalog.verifiedSeller")}</span>
            )}
            {s.ships_from_district && (
              <span>{t("shops.shipsFrom", { district: s.ships_from_district })}</span>
            )}
            {s.member_since && (
              <span>
                {t("shops.memberSince", { date: formatDay(s.member_since.slice(0, 10), lang) })}
              </span>
            )}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {(s.on_time_rate || s.cancellation_rate ? facts : facts.slice(0, 2)).map((f) => (
            <div key={f.label}>
              <dt className="text-sm text-stone-500">{f.label}</dt>
              <dd className="font-medium">{f.value}</dd>
            </div>
          ))}
        </dl>
        <details className="text-sm text-stone-600">
          <summary className="cursor-pointer py-2 font-medium text-brand-700">
            {t("shopUI.rates")}
          </summary>
          {t("shops.ratesNote")}
        </details>
      </section>
      <section aria-labelledby="shop-products" className="space-y-3">
        <h2 id="shop-products" className="font-sans text-lg font-semibold tracking-normal">
          {t("shops.products")}
        </h2>
        <ProductGrid filters={{ seller: slug, sort: "newest" }} />
      </section>
    </div>
  );
}
