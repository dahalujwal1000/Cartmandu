import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { api, type CheckoutQuote, type PickupPointSnapshot, toApiError } from "../../api/client";
import { formatNpr } from "../../lib/money";

/** Active pickup points, the buyer's district first (Nepal roadmap N13). */
export function usePickupPoints(district: string, enabled = true) {
  return useQuery({
    queryKey: ["pickup-points", district],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/pickup-points", {
        params: { query: { district } },
      });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
  });
}

/** Door delivery or a pickup point, at the review step. Choosing a point re-prices the cart. */
export function DeliveryChoice({
  quote,
  busy,
  onChoose,
}: {
  quote: CheckoutQuote;
  busy: boolean;
  onChoose: (pointId: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const chosen = quote.address.pickup_point ?? null;
  const [mode, setMode] = useState<"door" | "pickup">(chosen ? "pickup" : "door");
  const points = usePickupPoints(quote.address.district, mode === "pickup");
  const selectId = useId();
  const items = points.data?.items ?? [];

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold text-stone-600">
        {t("checkout.pickup.legend")}
      </legend>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-stone-200 px-3.5 py-3">
        <input
          type="radio"
          name="receive"
          checked={mode === "door"}
          disabled={busy}
          onChange={() => {
            setMode("door");
            if (chosen) onChoose(null);
          }}
        />
        <span className="font-medium">{t("checkout.pickup.door")}</span>
      </label>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-stone-200 px-3.5 py-3">
        <input
          type="radio"
          name="receive"
          checked={mode === "pickup"}
          disabled={busy}
          onChange={() => setMode("pickup")}
        />
        <span className="font-medium">{t("checkout.pickup.collect")}</span>
      </label>
      {mode === "pickup" && (
        <div className="space-y-2 rounded-lg bg-stone-50 p-3.5">
          {points.data && (
            <p className="text-sm text-juniper-800">
              {t("checkout.pickup.saving", {
                amount: formatNpr(points.data.discount_paisa, i18n.language),
              })}
            </p>
          )}
          <label htmlFor={selectId} className="block text-sm font-medium">
            {t("checkout.pickup.point")}
          </label>
          <select
            id={selectId}
            className="field w-full"
            value={chosen?.id ?? ""}
            disabled={busy || points.isPending}
            onChange={(e) => e.target.value && onChoose(e.target.value)}
          >
            <option value="">{t("checkout.pickup.choose")}</option>
            {items.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}, {p.district}
              </option>
            ))}
          </select>
          {points.data && items.length === 0 && (
            <p className="text-sm text-stone-600">{t("checkout.pickup.none")}</p>
          )}
          <p className="text-sm text-stone-600">{t("checkout.pickup.howItWorks")}</p>
        </div>
      )}
    </fieldset>
  );
}

/** Where a parcel is collected: name, address, hours and the counter's phone. */
export function PickupSummary({ point, heading }: { point: PickupPointSnapshot; heading: string }) {
  const { t } = useTranslation();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-0.5 text-sm">
      <h3 id={headingId} className="text-sm font-semibold text-stone-600">
        {heading}
      </h3>
      <p className="font-medium text-stone-900">{point.name}</p>
      <p className="text-stone-700">
        {point.address}, {point.district}
      </p>
      <p className="text-stone-600">
        {t("checkout.pickup.hours", { hours: point.opening_hours })} ·{" "}
        <a href={`tel:${point.phone}`} className="underline">
          {point.phone}
        </a>
      </p>
    </section>
  );
}
