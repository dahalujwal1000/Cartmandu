import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { SellerCampaignIn, SellerListing } from "../../api/client";
import { parseNpr } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { AdPreview } from "./AdPreview";
import { useCreateCampaign } from "./adsApi";
import { sellerErrorKey } from "./errors";
import { ProductFinder, ProductLine } from "./ProductFinder";

type Slot = SellerCampaignIn["slot"];
const SLOTS: Slot[] = [
  "home_grid_sponsored",
  "home_leaderboard",
  "home_split_left",
  "home_brand_row",
];
const BANNERS: Slot[] = ["home_leaderboard", "home_split_left", "home_brand_row"];
const MAX_PRODUCTS = 3;

/** A new campaign for the seller's own in-stock products. An admin approves it before it shows. */
export function NewCampaign() {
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
        <ProductPicker picked={picked} needed={needed} onToggle={togglePick} />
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
}: {
  picked: SellerListing[];
  needed: number;
  onToggle: (item: SellerListing) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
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
      <ProductFinder
        usable={(l) => l.is_active && l.stock > 0}
        none={t("seller.ads.form.noProducts")}
        noMatch={(q) => t("seller.ads.form.noMatch", { q })}
        row={(product) => {
          const slug = product[0]!.product_slug;
          const on = picked.some((p) => p.product_slug === slug);
          return (
            <label
              className={`flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2 transition-colors duration-150 ${
                on ? "bg-brand-50/60" : "hover:bg-stone-50"
              } ${!on && full ? "cursor-not-allowed opacity-50" : ""}`}
            >
              <input
                type="checkbox"
                checked={on}
                disabled={!on && full}
                onChange={() => onToggle(product[0]!)}
                aria-labelledby={`${id}-${slug}`}
              />
              <ProductLine product={product} nameId={`${id}-${slug}`} />
            </label>
          );
        }}
      />
      <p className="text-xs text-stone-500">
        {t("seller.ads.form.chosen", { count: picked.length, max: MAX_PRODUCTS })}
      </p>
    </fieldset>
  );
}
