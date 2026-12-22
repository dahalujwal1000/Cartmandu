import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { AdCampaignStats } from "../../api/client";
import { EmptyState, PageHeader, StatusChip, type ChipTone } from "../../components/Panel";
import { Switch } from "../../components/Switch";
import { formatNpr, formatNumber } from "../../lib/money";
import { useSellerAds, useToggleCampaign } from "./adsApi";
import { sellerErrorKey } from "./errors";
import { NewCampaign } from "./NewCampaign";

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
