import { useEffect, useId, useState, type FormEvent } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { AdCampaignStats, SellerCampaignIn, SellerListing } from "../../api/client";
import { EmptyState, PageHeader, StatusChip, type ChipTone } from "../../components/Panel";
import { Switch } from "../../components/Switch";
import { formatNpr, formatNumber, parseNpr } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { AdChip } from "../ads/AdParts";
import { ProductImage } from "../catalog/ProductImage";
import { useCreateCampaign, useSellerAds, useToggleCampaign } from "./adsApi";
import { useListings } from "./api";
import { sellerErrorKey } from "./errors";

type Slot = SellerCampaignIn["slot"];
const SLOTS: Slot[] = [
  "home_grid_sponsored",
  "home_leaderboard",
  "home_split_left",
  "home_brand_row",
];
const BANNERS: Slot[] = ["home_leaderboard", "home_split_left", "home_brand_row"];
const MAX_PRODUCTS = 3;

/** Seller self-serve ads (N16, ADR 0037): build a campaign for your own in-stock products; an
 * admin approves it before it shows. Spend is reported, never charged. */
export function SellerAdsPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <PageHeader title={t("seller.ads.title")} lead={t("seller.ads.intro")} />
      <Campaigns />
      <NewCampaign />
    </div>
  );
}

function statusText(c: AdCampaignStats, t: TFunction): string {
  if (c.review_status === "pending") return t("seller.ads.status.pending");
  if (c.review_status === "rejected")
    return t("seller.ads.status.rejected", { note: c.review_note ?? "" });
  return c.active ? t("seller.ads.status.running") : t("seller.ads.status.paused");
}

function statusTone(c: AdCampaignStats): ChipTone {
  if (c.review_status === "pending") return "navy";
  return c.active ? "green" : "neutral";
}

function Campaigns() {
  const { t, i18n } = useTranslation();
  const ads = useSellerAds();
  const toggle = useToggleCampaign();
  const lang = i18n.language;

  if (ads.isPending)
    return (
      <div aria-busy="true" className="h-32 animate-pulse rounded-xl bg-stone-200">
        <p className="sr-only">{t("common.loading")}</p>
      </div>
    );
  if (ads.isError)
    return (
      <p role="alert" className="text-red-700">
        {t(sellerErrorKey(ads.error))}
      </p>
    );
  return (
    <section aria-labelledby="campaigns" className="space-y-3">
      <div className="space-y-1">
        <h2 id="campaigns" className="panel-title">
          {t("seller.ads.yours")}
        </h2>
        <p className="max-w-[78ch] text-sm text-pretty text-stone-600">
          {t("seller.ads.notCharged")}
        </p>
      </div>
      {toggle.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t(sellerErrorKey(toggle.error))}
        </p>
      )}
      {ads.data.length === 0 ? (
        <EmptyState title={t("seller.ads.none")} body={t("seller.ads.noneBody")} />
      ) : (
        <div className="surface @container">
          <table
            aria-label={t("seller.ads.yours")}
            className="panel-table w-full text-left text-sm"
          >
            <thead className="border-b border-stone-200 bg-stone-50/70 text-stone-600">
              <tr>
                <th className="px-4 py-2.5 font-semibold sm:px-5">{t("admin.ads.slot")}</th>
                <th className="px-4 py-2.5 font-semibold">{t("seller.ads.statusLabel")}</th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  {t("admin.ads.impressions")}
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">{t("admin.ads.clicks")}</th>
                <th className="px-4 py-2.5 text-right font-semibold">{t("admin.ads.bid")}</th>
                <th className="px-4 py-2.5 text-right font-semibold">{t("admin.ads.spend")}</th>
                <th className="px-4 py-2.5 text-right font-semibold sm:pr-5">
                  {t("seller.ads.onOff")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {ads.data.map((c) => {
                const name = c.headline || t(`admin.ads.slots.${c.slot}`);
                return (
                  <tr key={c.id}>
                    <td className="px-4 py-2.5 sm:px-5">
                      <span className="font-medium text-stone-900">
                        {t(`admin.ads.slots.${c.slot}`)}
                      </span>
                      {c.headline && (
                        <span className="block text-xs text-stone-600">{c.headline}</span>
                      )}
                    </td>
                    <td data-label={t("seller.ads.statusLabel")} className="px-4 py-2.5">
                      {c.review_status === "rejected" ? (
                        <span className="text-red-700">{statusText(c, t)}</span>
                      ) : (
                        <StatusChip tone={statusTone(c)}>{statusText(c, t)}</StatusChip>
                      )}
                    </td>
                    <td
                      data-label={t("admin.ads.impressions")}
                      className="money px-4 py-2.5 text-right"
                    >
                      {formatNumber(c.impressions, lang)}
                    </td>
                    <td data-label={t("admin.ads.clicks")} className="money px-4 py-2.5 text-right">
                      {formatNumber(c.billable_clicks, lang)}
                    </td>
                    <td data-label={t("admin.ads.bid")} className="money px-4 py-2.5 text-right">
                      {formatNpr(c.bid_paisa, lang)}
                    </td>
                    <td data-label={t("admin.ads.spend")} className="money px-4 py-2.5 text-right">
                      {formatNpr(c.spend_paisa, lang)}
                    </td>
                    <td
                      data-label={t("seller.ads.onOff")}
                      className="row-start-3 px-4 py-1 text-right sm:pr-4"
                    >
                      {c.review_status !== "rejected" && (
                        <Switch
                          checked={c.active}
                          label={t("seller.ads.showCampaign", { name })}
                          disabled={toggle.isPending}
                          onChange={(on) =>
                            toggle.mutate({ id: c.id, action: on ? "resume" : "pause" })
                          }
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function NewCampaign() {
  const { t, i18n } = useTranslation();
  const shop = useCurrentUser().data?.seller_profile?.business_name ?? "";
  const create = useCreateCampaign();
  const [slot, setSlot] = useState<Slot>("home_grid_sponsored");
  const [picked, setPicked] = useState<SellerListing[]>([]);
  const [headline, setHeadline] = useState("");
  const [sub, setSub] = useState("");
  const [audience, setAudience] = useState("");
  const [bid, setBid] = useState("5");
  const [budget, setBudget] = useState("100");
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const banner = BANNERS.includes(slot);
  const needed = slot === "home_brand_row" ? MAX_PRODUCTS : 1;

  function togglePick(item: SellerListing) {
    setPicked((now) =>
      now.some((p) => p.product_slug === item.product_slug)
        ? now.filter((p) => p.product_slug !== item.product_slug)
        : now.length < MAX_PRODUCTS
          ? [...now, item]
          : now,
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSent(false);
    const bidPaisa = parseNpr(bid);
    const budgetPaisa = parseNpr(budget);
    if (picked.length < needed)
      return setProblem(t("seller.ads.form.pickProducts", { count: needed }));
    if (banner && headline.trim().length < 3) return setProblem(t("seller.ads.form.needHeadline"));
    if (audience.trim().length < 2) return setProblem(t("seller.ads.form.needAudience"));
    if (bidPaisa === null || bidPaisa < 500 || bidPaisa > 20_000)
      return setProblem(t("seller.ads.form.badBid"));
    if (budgetPaisa === null || budgetPaisa < bidPaisa || budgetPaisa > 1_000_000)
      return setProblem(t("seller.ads.form.badBudget"));
    setProblem(null);
    create.mutate(
      {
        slot,
        product_slugs: picked.map((p) => p.product_slug),
        headline: banner ? headline.trim() : "",
        sub: banner ? sub.trim() : "",
        audience: audience.trim(),
        bid_paisa: bidPaisa,
        daily_budget_paisa: budgetPaisa,
      },
      {
        onSuccess: () => {
          setSent(true);
          setPicked([]);
          setHeadline("");
          setSub("");
        },
      },
    );
  }

  const bidPaisa = parseNpr(bid);
  const budgetPaisa = parseNpr(budget);
  const clicksPerDay =
    bidPaisa && budgetPaisa && bidPaisa > 0 ? Math.floor(budgetPaisa / bidPaisa) : null;

  return (
    <form
      aria-labelledby="new-campaign"
      onSubmit={submit}
      noValidate
      className="surface grid gap-x-8 gap-y-5 p-5 sm:p-6 xl:grid-cols-[minmax(0,1fr)_19rem]"
    >
      <div className="space-y-1 xl:col-span-2">
        <h2 id="new-campaign" className="panel-title">
          {t("seller.ads.form.title")}
        </h2>
        <p className="max-w-[78ch] text-sm text-pretty text-stone-600">
          {t("seller.ads.form.rules")}
        </p>
      </div>
      <div className="space-y-5">
        <label className="block space-y-1.5">
          <span className="block text-sm font-medium text-stone-900">
            {t("seller.ads.form.slot")}
          </span>
          <select
            value={slot}
            onChange={(e) => {
              setSlot(e.target.value as Slot);
              setPicked([]);
            }}
            className="field w-full"
          >
            {SLOTS.map((s) => (
              <option key={s} value={s}>
                {t(`admin.ads.slots.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <ProductPicker picked={picked} needed={needed} onToggle={togglePick} lang={i18n.language} />
        {banner && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="block text-sm font-medium text-stone-900">
                {t("seller.ads.form.headline")}
              </span>
              <input
                value={headline}
                maxLength={120}
                onChange={(e) => setHeadline(e.target.value)}
                className="field w-full"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="block text-sm font-medium text-stone-900">
                {t("seller.ads.form.sub")}
              </span>
              <input
                value={sub}
                maxLength={200}
                onChange={(e) => setSub(e.target.value)}
                className="field w-full"
              />
            </label>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block space-y-1.5 sm:col-span-3">
            <span className="block text-sm font-medium text-stone-900">
              {t("seller.ads.form.audience")}
            </span>
            <input
              value={audience}
              maxLength={80}
              onChange={(e) => setAudience(e.target.value)}
              className="field w-full"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="block text-sm font-medium text-stone-900">
              {t("seller.ads.form.bid")}
            </span>
            <input
              inputMode="decimal"
              value={bid}
              onChange={(e) => setBid(e.target.value)}
              className="field money w-full"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="block text-sm font-medium text-stone-900">
              {t("seller.ads.form.budget")}
            </span>
            <input
              inputMode="decimal"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="field money w-full"
            />
          </label>
          <p className="self-end pb-3 text-sm text-stone-600" aria-live="polite">
            {clicksPerDay !== null && clicksPerDay > 0
              ? t("seller.ads.form.clicksPerDay", { count: clicksPerDay })
              : null}
          </p>
        </div>
      </div>
      <AdPreview
        slot={slot}
        shop={shop}
        products={picked}
        headline={headline}
        sub={sub}
        lang={i18n.language}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-stone-100 pt-5 xl:col-start-1">
        <button type="submit" disabled={create.isPending} className="btn-primary">
          {t("seller.ads.form.submit")}
        </button>
        {(problem || create.isError) && (
          <p role="alert" className="text-sm text-red-700">
            {problem ?? t(sellerErrorKey(create.error))}
          </p>
        )}
        {sent && (
          <p role="status" className="text-sm font-medium text-juniper-700">
            {t("seller.ads.form.sent")}
          </p>
        )}
      </div>
    </form>
  );
}

/**
 * Your in-stock products, searchable, with a picture and price so the right one is easy to
 * spot. Chosen products show as chips above the list; at three, the rest wait.
 */
function ProductPicker({
  picked,
  needed,
  onToggle,
  lang,
}: {
  picked: SellerListing[];
  needed: number;
  onToggle: (item: SellerListing) => void;
  lang: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  // Search on the server, a moment after typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setQ(draft.trim()), 250);
    return () => clearTimeout(timer);
  }, [draft]);
  const listings = useListings(q, "all");
  const items = (listings.data?.pages.flatMap((p) => p.items) ?? []).filter(
    (l) => l.is_active && l.stock > 0,
  );
  const unique = [...new Map(items.map((p) => [p.product_slug, p])).values()];
  const full = picked.length >= MAX_PRODUCTS;

  return (
    <fieldset className="space-y-2.5">
      <legend className="text-sm font-medium text-stone-900">
        {t("seller.ads.form.products", { count: needed })}
      </legend>
      {picked.length > 0 && (
        <ul aria-label={t("seller.ads.form.chosenLabel")} className="flex flex-wrap gap-2">
          {picked.map((p) => (
            <li key={p.product_slug}>
              <span className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-full bg-brand-50 py-1 pr-1 pl-3 text-sm font-medium text-brand-900 ring-1 ring-brand-100 ring-inset">
                <span lang="en" className="truncate">
                  {p.name_en}
                </span>
                <button
                  type="button"
                  onClick={() => onToggle(p)}
                  aria-label={t("seller.ads.form.remove", { name: p.name_en })}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-brand-700 hover:bg-brand-100"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5">
                    <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.75" />
                  </svg>
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="overflow-hidden rounded-xl border border-stone-200">
        <div className="border-b border-stone-200 bg-stone-50/70 p-2">
          <label htmlFor={`${id}-find`} className="sr-only">
            {t("seller.ads.form.find")}
          </label>
          <input
            id={`${id}-find`}
            type="search"
            value={draft}
            maxLength={100}
            placeholder={t("seller.ads.form.find")}
            onChange={(e) => setDraft(e.target.value)}
            className="field w-full bg-white"
          />
        </div>
        {listings.isPending ? (
          <p className="p-4 text-sm text-stone-600">{t("common.loading")}</p>
        ) : unique.length === 0 ? (
          <p className="p-4 text-sm text-stone-600">
            {q ? t("seller.ads.form.noMatch", { q }) : t("seller.ads.form.noProducts")}
          </p>
        ) : (
          <ul className="max-h-72 divide-y divide-stone-100 overflow-y-auto overscroll-contain">
            {unique.map((p) => {
              const on = picked.some((x) => x.product_slug === p.product_slug);
              return (
                <li key={p.product_slug}>
                  <label
                    className={`flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2 transition-colors duration-150 ${
                      on ? "bg-brand-50/60" : "hover:bg-stone-50"
                    } ${!on && full ? "cursor-not-allowed opacity-50" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && full}
                      onChange={() => onToggle(p)}
                      aria-labelledby={`${id}-${p.product_slug}`}
                    />
                    <span className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-stone-100">
                      <ProductImage image={p.image} size="thumb" className="h-full w-full" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        id={`${id}-${p.product_slug}`}
                        lang="en"
                        className="line-clamp-1 text-[0.9375rem] font-medium text-stone-900"
                      >
                        {p.name_en}
                      </span>
                      <span className="block text-xs text-stone-600">
                        {t("seller.products.inStock", { count: p.stock })}
                      </span>
                    </span>
                    <span className="money text-sm font-semibold text-stone-800">
                      {formatNpr(p.price_paisa, lang)}
                    </span>
                  </label>
                </li>
              );
            })}
            {listings.hasNextPage && (
              <li>
                <button
                  type="button"
                  disabled={listings.isFetchingNextPage}
                  onClick={() => void listings.fetchNextPage()}
                  className="flex min-h-11 w-full items-center justify-center text-sm font-semibold text-brand-700 hover:bg-stone-50"
                >
                  {t("seller.ads.form.moreProducts")}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      <p className="text-xs text-stone-500">
        {t("seller.ads.form.chosen", { count: picked.length, max: MAX_PRODUCTS })}
      </p>
    </fieldset>
  );
}

/**
 * A sketch of the ad on the home page, from what is filled in so far: the shop's name, the
 * products and the headline. Not the live slot, so it records no view and no click.
 */
function AdPreview({
  slot,
  shop,
  products,
  headline,
  sub,
  lang,
}: {
  slot: Slot;
  shop: string;
  products: SellerListing[];
  headline: string;
  sub: string;
  lang: string;
}) {
  const { t } = useTranslation();
  const first = products[0];

  let body;
  if (!first) {
    body = (
      <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-stone-300 px-6 text-center text-sm text-stone-500">
        {t("seller.ads.preview.empty")}
      </div>
    );
  } else if (slot === "home_grid_sponsored") {
    body = (
      <div className="mx-auto w-44 overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="relative bg-stone-100">
          <ProductImage image={first.image} size="thumb" className="aspect-square w-full" />
          <span className="absolute top-2 left-2">
            <AdChip kind="sponsored" tone="sponsored" />
          </span>
        </div>
        <div className="space-y-0.5 p-2.5">
          <p lang="en" className="line-clamp-2 text-sm leading-snug font-medium text-stone-900">
            {first.name_en}
          </p>
          <p className="money text-[0.9375rem] font-semibold">
            {formatNpr(first.price_paisa, lang)}
          </p>
          <p lang="en" className="truncate text-xs text-stone-600">
            {shop}
          </p>
        </div>
      </div>
    );
  } else if (slot === "home_brand_row") {
    body = (
      <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-2.5">
        <div className="rounded-lg bg-brand-800 p-3 text-white">
          <AdChip kind="sponsoredBrand" tone="sponsored" />
          <p lang="en" className="mt-2 font-display text-base leading-tight font-bold">
            {shop}
          </p>
          <p className="mt-0.5 line-clamp-2 text-xs opacity-90">{headline || " "}</p>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="aspect-square overflow-hidden rounded-md bg-stone-100">
              {products[i] && (
                <ProductImage image={products[i]!.image} size="thumb" className="h-full w-full" />
              )}
            </div>
          ))}
        </div>
      </div>
    );
  } else {
    body = (
      <div className="flex items-center gap-3 overflow-hidden rounded-xl bg-brand-800 p-4 text-white">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="flex items-center gap-2">
            <AdChip kind="ad" />
            <span
              lang="en"
              className="truncate text-[0.6875rem] tracking-[0.15em] uppercase opacity-90"
            >
              {shop}
            </span>
          </p>
          <p className="line-clamp-2 font-display text-lg leading-tight font-black">
            {headline || t("seller.ads.preview.headline")}
          </p>
          {sub && <p className="line-clamp-2 text-xs opacity-90">{sub}</p>}
          <span
            lang="en"
            className="inline-flex rounded-full bg-white px-3 py-1 text-xs font-semibold text-stone-900"
          >
            Visit the shop
          </span>
        </div>
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-white/95 p-1">
          <ProductImage image={first.image} size="thumb" className="h-full w-full" />
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label={t("seller.ads.preview.title")}
      className="space-y-2.5 xl:sticky xl:top-24 xl:col-start-2 xl:row-span-2 xl:row-start-2 xl:self-start"
    >
      <p className="text-sm font-medium text-stone-900">{t("seller.ads.preview.title")}</p>
      <div className="rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200/70 ring-inset">{body}</div>
      <p className="text-xs leading-relaxed text-pretty text-stone-500">
        {t("seller.ads.preview.note")}
      </p>
    </aside>
  );
}
