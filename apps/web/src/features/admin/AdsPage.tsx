import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { api, type AdCampaignStats } from "../../api/client";
import { EmptyState, PageHeader, SkeletonRows, StatusChip } from "../../components/Panel";
import { Switch } from "../../components/Switch";
import { formatNpr, formatNumber } from "../../lib/money";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";

const key = ["admin", "ads"] as const;

/** Every campaign with what it got and what it would cost (ADR 0032). Spend is reported,
 * never charged: no money moves in this demo. Pausing is audited. */
export function AdsPage() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const ads = useQuery({
    queryKey: key,
    queryFn: () => withSession(() => api.GET("/api/v1/admin/ads")),
  });
  const toggle = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "pause" | "resume" }) =>
      withSession(() =>
        api.POST("/api/v1/admin/ads/{campaign_id}/{action}", {
          params: { path: { campaign_id: id, action } },
        }),
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(key, data);
      void queryClient.invalidateQueries({ queryKey: ["ads", "home"] });
    },
  });
  const n = (v: number) => formatNumber(v, i18n.language);
  const waiting = ads.data?.filter((c) => c.review_status === "pending") ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title={t("admin.ads.title")} lead={t("admin.ads.intro")} />
      {toggle.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(toggle.error))}
        </p>
      )}
      {waiting.length > 0 && (
        <section aria-labelledby="ads-waiting" className="space-y-3">
          <div className="space-y-1">
            <h2 id="ads-waiting" className="panel-title">
              {t("admin.ads.waiting")}
            </h2>
            <p className="max-w-[78ch] text-sm text-pretty text-stone-600">
              {t("admin.ads.waitingIntro")}
            </p>
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-2">
            {waiting.map((c) => (
              <ReviewCard key={c.id} campaign={c} />
            ))}
          </div>
        </section>
      )}
      {ads.isPending ? (
        <SkeletonRows label={t("common.loading")} rows={5} />
      ) : ads.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(ads.error))}
        </p>
      ) : ads.data.length === 0 ? (
        <EmptyState title={t("admin.ads.empty")} />
      ) : (
        <div className="surface @container">
          <table className="panel-table w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50/70 text-stone-600">
              <tr>
                <th className="px-4 py-2.5 font-semibold sm:px-5">{t("admin.ads.campaign")}</th>
                <th className="px-4 py-2.5 font-semibold">{t("admin.ads.slot")}</th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  {t("admin.ads.impressions")}
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">{t("admin.ads.clicks")}</th>
                <th className="px-4 py-2.5 text-right font-semibold">{t("admin.ads.bid")}</th>
                <th className="px-4 py-2.5 text-right font-semibold">{t("admin.ads.spend")}</th>
                <th className="px-4 py-2.5 text-right font-semibold sm:pr-5">
                  {t("admin.ads.on")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {ads.data.map((c) => (
                <tr key={c.id} className={c.active ? "" : "bg-stone-50/70 text-stone-600"}>
                  <td className="px-4 py-2.5 sm:px-5">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span lang="en" className="font-medium text-stone-900">
                        {c.brand}
                      </span>
                      <CampaignChip campaign={c} />
                    </span>
                    <span className="block text-xs text-stone-600">
                      {c.is_house ? t("ads.label.house") : t("admin.ads.paid")}
                    </span>
                  </td>
                  <td data-label={t("admin.ads.slot")} className="px-4 py-2.5">
                    {t(`admin.ads.slots.${c.slot}`)}
                  </td>
                  <td
                    data-label={t("admin.ads.impressions")}
                    className="money px-4 py-2.5 text-right"
                  >
                    {n(c.impressions)}
                  </td>
                  <td data-label={t("admin.ads.clicks")} className="money px-4 py-2.5 text-right">
                    <div>
                      {n(c.clicks)}
                      {c.clicks !== c.billable_clicks && (
                        <span className="block text-xs text-stone-600">
                          {t("admin.ads.billable", { count: c.billable_clicks })}
                        </span>
                      )}
                    </div>
                  </td>
                  <td data-label={t("admin.ads.bid")} className="money px-4 py-2.5 text-right">
                    {c.is_house ? "—" : formatNpr(c.bid_paisa, i18n.language)}
                  </td>
                  <td data-label={t("admin.ads.spend")} className="money px-4 py-2.5 text-right">
                    {c.is_house ? "—" : formatNpr(c.spend_paisa, i18n.language)}
                  </td>
                  <td
                    data-label={t("admin.ads.on")}
                    className="row-start-3 px-4 py-1 text-right sm:pr-4"
                  >
                    <Switch
                      checked={c.active}
                      label={t("admin.ads.showCampaign", { name: c.headline || c.brand })}
                      disabled={toggle.isPending}
                      onChange={(on) =>
                        toggle.mutate({ id: c.id, action: on ? "resume" : "pause" })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Running, paused, waiting for approval or rejected, in words. */
function CampaignChip({ campaign: c }: { campaign: AdCampaignStats }) {
  const { t } = useTranslation();
  if (c.review_status === "pending")
    return <StatusChip tone="navy">{t("admin.ads.review.pending")}</StatusChip>;
  if (c.review_status === "rejected")
    return <StatusChip tone="red">{t("admin.ads.review.rejected")}</StatusChip>;
  return c.active ? (
    <StatusChip tone="green">{t("admin.ads.running")}</StatusChip>
  ) : (
    <StatusChip>{t("admin.ads.paused")}</StatusChip>
  );
}

/** One seller campaign waiting for approval (N16): what it shows, where, and for which
 * products. Rejecting needs a reason the seller sees. Both decisions are audited. */
function ReviewCard({ campaign: c }: { campaign: AdCampaignStats }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState(false);
  const decide = useMutation({
    mutationFn: (decision: "approve" | "reject") =>
      withSession(() =>
        api.POST("/api/v1/admin/ads/{campaign_id}/review", {
          params: { path: { campaign_id: c.id } },
          body: { decision, note: decision === "reject" ? note.trim() : null },
        }),
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(key, data);
      void queryClient.invalidateQueries({ queryKey: ["ads", "home"] });
    },
  });
  const headingId = `ad-${c.id}`;
  const noteId = `ad-note-${c.id}`;

  return (
    <article aria-labelledby={headingId} className="surface space-y-3 p-4 sm:p-5">
      <h3
        id={headingId}
        className="font-sans text-base font-semibold tracking-normal text-stone-900"
      >
        {c.advertiser ?? c.brand} · {t(`admin.ads.slots.${c.slot}`)}
      </h3>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_minmax(0,1fr)] [&_dd]:break-words">
        {c.headline && (
          <>
            <dt className="text-stone-600">{t("admin.ads.headline")}</dt>
            <dd>{c.headline}</dd>
          </>
        )}
        <dt className="text-stone-600">{t("admin.ads.products")}</dt>
        <dd>{c.product_slugs.join(", ")}</dd>
        <dt className="text-stone-600">{t("admin.ads.link")}</dt>
        <dd>{c.href}</dd>
        <dt className="text-stone-600">{t("admin.ads.bid")}</dt>
        <dd className="money">
          {formatNpr(c.bid_paisa, i18n.language)} ·{" "}
          {t("admin.ads.budget", {
            amount: formatNpr(c.daily_budget_paisa ?? 0, i18n.language),
          })}
        </dd>
      </dl>
      <label htmlFor={noteId} className="block text-sm font-medium">
        {t("admin.ads.reason")}
      </label>
      <input
        id={noteId}
        value={note}
        maxLength={300}
        onChange={(e) => setNote(e.target.value)}
        className="field w-full"
      />
      {(problem || decide.isError) && (
        <p role="alert" className="text-sm text-red-700">
          {problem ? t("admin.ads.reasonNeeded") : t(cartErrorKey(decide.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={decide.isPending}
          onClick={() => {
            setProblem(false);
            decide.mutate("approve");
          }}
          className="btn-primary"
        >
          {t("admin.ads.approve")}
        </button>
        <button
          type="button"
          disabled={decide.isPending}
          onClick={() => {
            if (!note.trim()) return setProblem(true);
            setProblem(false);
            decide.mutate("reject");
          }}
          className="btn-danger"
        >
          {t("admin.ads.reject")}
        </button>
      </div>
    </article>
  );
}
