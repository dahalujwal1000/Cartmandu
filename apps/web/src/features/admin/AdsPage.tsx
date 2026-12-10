import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { api } from "../../api/client";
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
