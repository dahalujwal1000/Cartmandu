import { useState, type FormEvent } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { AdCampaignStats, SellerCampaignIn } from "../../api/client";
import { formatNpr, formatNumber, parseNpr } from "../../lib/money";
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
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-bold sm:text-4xl">
          {t("seller.ads.title")}
        </h1>
        <p className="max-w-[65ch] text-pretty text-stone-700">{t("seller.ads.intro")}</p>
      </div>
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
      <h2 id="campaigns" className="text-xl font-bold">
        {t("seller.ads.yours")}
      </h2>
      <p className="text-sm text-stone-600">{t("seller.ads.notCharged")}</p>
      {toggle.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t(sellerErrorKey(toggle.error))}
        </p>
      )}
      {ads.data.length === 0 ? (
        <p className="surface p-5 text-stone-600">{t("seller.ads.none")}</p>
      ) : (
        <div className="surface overflow-x-auto">
          <table
            aria-label={t("seller.ads.yours")}
            className="w-full min-w-[720px] text-left text-sm"
          >
            <thead className="border-b border-stone-200 text-stone-600">
              <tr>
                <th className="p-3 font-semibold">{t("admin.ads.slot")}</th>
                <th className="p-3 font-semibold">{t("seller.ads.statusLabel")}</th>
                <th className="p-3 text-right font-semibold">{t("admin.ads.impressions")}</th>
                <th className="p-3 text-right font-semibold">{t("admin.ads.clicks")}</th>
                <th className="p-3 text-right font-semibold">{t("admin.ads.bid")}</th>
                <th className="p-3 text-right font-semibold">{t("admin.ads.spend")}</th>
                <th className="p-3 font-semibold">
                  <span className="sr-only">{t("admin.ads.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {ads.data.map((c) => (
                <tr key={c.id}>
                  <td className="p-3">
                    <span className="font-medium">{t(`admin.ads.slots.${c.slot}`)}</span>
                    {c.headline && (
                      <span className="block text-xs text-stone-600">{c.headline}</span>
                    )}
                  </td>
                  <td className={`p-3 ${c.review_status === "rejected" ? "text-red-700" : ""}`}>
                    {statusText(c, t)}
                  </td>
                  <td className="money p-3 text-right">{formatNumber(c.impressions, lang)}</td>
                  <td className="money p-3 text-right">{formatNumber(c.billable_clicks, lang)}</td>
                  <td className="money p-3 text-right">{formatNpr(c.bid_paisa, lang)}</td>
                  <td className="money p-3 text-right">{formatNpr(c.spend_paisa, lang)}</td>
                  <td className="p-3 text-right">
                    {c.review_status !== "rejected" && (
                      <button
                        type="button"
                        disabled={toggle.isPending}
                        onClick={() =>
                          toggle.mutate({ id: c.id, action: c.active ? "pause" : "resume" })
                        }
                        className="btn-secondary"
                      >
                        {c.active ? t("admin.ads.pause") : t("admin.ads.resume")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function NewCampaign() {
  const { t } = useTranslation();
  const listings = useListings("", "all");
  const create = useCreateCampaign();
  const [slot, setSlot] = useState<Slot>("home_grid_sponsored");
  const [picked, setPicked] = useState<string[]>([]);
  const [headline, setHeadline] = useState("");
  const [sub, setSub] = useState("");
  const [audience, setAudience] = useState("");
  const [bid, setBid] = useState("5");
  const [budget, setBudget] = useState("100");
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const products = (listings.data?.pages.flatMap((p) => p.items) ?? []).filter(
    (l) => l.is_active && l.stock > 0,
  );
  const unique = [...new Map(products.map((p) => [p.product_slug, p])).values()];
  const banner = BANNERS.includes(slot);
  const needed = slot === "home_brand_row" ? MAX_PRODUCTS : 1;

  function togglePick(slug: string) {
    setPicked((now) =>
      now.includes(slug)
        ? now.filter((s) => s !== slug)
        : now.length < MAX_PRODUCTS
          ? [...now, slug]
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
        product_slugs: picked,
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

  return (
    <form
      aria-labelledby="new-campaign"
      onSubmit={submit}
      noValidate
      className="surface max-w-2xl space-y-4 p-5"
    >
      <h2 id="new-campaign" className="text-xl font-bold">
        {t("seller.ads.form.title")}
      </h2>
      <p className="text-sm text-stone-600">{t("seller.ads.form.rules")}</p>
      <label className="block space-y-1">
        <span className="font-medium">{t("seller.ads.form.slot")}</span>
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
      <fieldset className="space-y-2">
        <legend className="font-medium">{t("seller.ads.form.products", { count: needed })}</legend>
        {listings.isPending ? (
          <p className="text-sm text-stone-600">{t("common.loading")}</p>
        ) : unique.length === 0 ? (
          <p className="text-sm text-stone-600">{t("seller.ads.form.noProducts")}</p>
        ) : (
          <ul className="grid gap-1 sm:grid-cols-2">
            {unique.map((p) => (
              <li key={p.product_slug}>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={picked.includes(p.product_slug)}
                    onChange={() => togglePick(p.product_slug)}
                  />
                  <span>{p.name_en}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      {banner && (
        <>
          <label className="block space-y-1">
            <span className="font-medium">{t("seller.ads.form.headline")}</span>
            <input
              value={headline}
              maxLength={120}
              onChange={(e) => setHeadline(e.target.value)}
              className="field w-full"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">{t("seller.ads.form.sub")}</span>
            <input
              value={sub}
              maxLength={200}
              onChange={(e) => setSub(e.target.value)}
              className="field w-full"
            />
          </label>
        </>
      )}
      <label className="block space-y-1">
        <span className="font-medium">{t("seller.ads.form.audience")}</span>
        <input
          value={audience}
          maxLength={80}
          onChange={(e) => setAudience(e.target.value)}
          className="field w-full"
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="font-medium">{t("seller.ads.form.bid")}</span>
          <input
            inputMode="decimal"
            value={bid}
            onChange={(e) => setBid(e.target.value)}
            className="field w-full"
          />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">{t("seller.ads.form.budget")}</span>
          <input
            inputMode="decimal"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            className="field w-full"
          />
        </label>
      </div>
      {(problem || create.isError) && (
        <p role="alert" className="text-sm text-red-700">
          {problem ?? t(sellerErrorKey(create.error))}
        </p>
      )}
      {sent && (
        <p role="status" className="text-sm text-green-800">
          {t("seller.ads.form.sent")}
        </p>
      )}
      <button type="submit" disabled={create.isPending} className="btn-primary">
        {t("seller.ads.form.submit")}
      </button>
    </form>
  );
}
