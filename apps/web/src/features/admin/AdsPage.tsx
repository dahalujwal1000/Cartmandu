import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { api, type AdCampaignStats } from "../../api/client";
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
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-bold sm:text-4xl">
          {t("admin.ads.title")}
        </h1>
        <p className="max-w-[65ch] text-pretty text-stone-700">{t("admin.ads.intro")}</p>
      </div>
      {toggle.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(toggle.error))}
        </p>
      )}
      {waiting.length > 0 && (
        <section aria-labelledby="ads-waiting" className="space-y-3">
          <h2 id="ads-waiting" className="text-xl font-bold">
            {t("admin.ads.waiting")}
          </h2>
          <p className="text-sm text-stone-600">{t("admin.ads.waitingIntro")}</p>
          {waiting.map((c) => (
            <ReviewCard key={c.id} campaign={c} />
          ))}
        </section>
      )}
      {ads.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : ads.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(ads.error))}
        </p>
      ) : ads.data.length === 0 ? (
        <p className="surface p-6 text-stone-600">{t("admin.ads.empty")}</p>
      ) : (
        <div className="surface overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-stone-200 text-stone-600">
              <tr>
                <th className="p-3 font-semibold">{t("admin.ads.campaign")}</th>
                <th className="p-3 font-semibold">{t("admin.ads.slot")}</th>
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
                <tr key={c.id} className={c.active ? "" : "text-stone-600"}>
                  <td className="p-3">
                    <span className="font-medium">{c.brand}</span>
                    <span className="block text-xs text-stone-600">
                      {c.is_house ? t("ads.label.house") : t("admin.ads.paid")}
                      {!c.active && ` · ${t("admin.ads.paused")}`}
                      {c.review_status !== "approved" &&
                        ` · ${t(`admin.ads.review.${c.review_status}`)}`}
                    </span>
                  </td>
                  <td className="p-3">{t(`admin.ads.slots.${c.slot}`)}</td>
                  <td className="money p-3 text-right">{n(c.impressions)}</td>
                  <td className="money p-3 text-right">
                    {n(c.clicks)}
                    {c.clicks !== c.billable_clicks && (
                      <span className="block text-xs text-stone-600">
                        {t("admin.ads.billable", { count: c.billable_clicks })}
                      </span>
                    )}
                  </td>
                  <td className="money p-3 text-right">
                    {c.is_house ? "—" : formatNpr(c.bid_paisa, i18n.language)}
                  </td>
                  <td className="money p-3 text-right">
                    {c.is_house ? "—" : formatNpr(c.spend_paisa, i18n.language)}
                  </td>
                  <td className="p-3 text-right">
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
    <article aria-labelledby={headingId} className="surface space-y-3 p-4">
      <h3 id={headingId} className="font-semibold">
        {c.advertiser ?? c.brand} · {t(`admin.ads.slots.${c.slot}`)}
      </h3>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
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
