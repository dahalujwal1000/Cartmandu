import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";

import { EmptyState } from "../../components/Panel";
import { api, type PickupPoint, type PickupPointIn } from "../../api/client";
import { districtName } from "../../lib/districtName";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { DistrictSelect } from "../checkout/DistrictSelect";

const pickupKey = ["admin", "pickup-points"] as const;
const EMPTY: PickupPointIn = { name: "", district: "", address: "", opening_hours: "", phone: "" };

/** Pickup points (Nepal roadmap N13): counters buyers collect parcels from. Hidden, never
 * deleted, because orders keep the point they were sent to. Every change is audited. */
export function PickupPointsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const points = useQuery({
    queryKey: pickupKey,
    queryFn: () => withSession(() => api.GET("/api/v1/admin/pickup-points")),
  });
  const [form, setForm] = useState<PickupPointIn>(EMPTY);
  const add = useMutation({
    mutationFn: (body: PickupPointIn) =>
      withSession(() => api.POST("/api/v1/admin/pickup-points", { body })),
    onSuccess: () => {
      setForm(EMPTY);
      return queryClient.invalidateQueries({ queryKey: pickupKey });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    add.mutate(form);
  }
  const field = (key: keyof PickupPointIn) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="page-title">{t("admin.pickup.title")}</h1>
        <p className="page-lead">{t("admin.pickup.intro")}</p>
      </div>

      <form onSubmit={submit} className="surface grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
        <h2 className="panel-title sm:col-span-2">{t("admin.pickup.addHeading")}</h2>
        <label className="space-y-1 text-sm font-medium">
          <span className="block">{t("admin.pickup.name")}</span>
          <input
            required
            minLength={3}
            maxLength={80}
            className="field w-full"
            {...field("name")}
          />
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span className="block">{t("admin.pickup.district")}</span>
          <DistrictSelect
            required
            placeholder={t("delivery.chooseDistrict")}
            className="field w-full"
            {...field("district")}
          />
        </label>
        <label className="space-y-1 text-sm font-medium sm:col-span-2">
          <span className="block">{t("admin.pickup.address")}</span>
          <input
            required
            minLength={5}
            maxLength={200}
            className="field w-full"
            {...field("address")}
          />
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span className="block">{t("admin.pickup.hours")}</span>
          <input
            required
            minLength={3}
            maxLength={80}
            className="field w-full"
            {...field("opening_hours")}
          />
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span className="block">{t("admin.pickup.phone")}</span>
          <input
            required
            inputMode="tel"
            pattern="[0-9]{7,10}"
            className="field w-full"
            {...field("phone")}
          />
        </label>
        {add.error && (
          <p role="alert" className="text-sm text-red-700 sm:col-span-2">
            {t(cartErrorKey(add.error))}
          </p>
        )}
        <button type="submit" disabled={add.isPending} className="btn-primary sm:w-fit">
          {t("admin.pickup.add")}
        </button>
      </form>

      {points.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : points.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(points.error))}
        </p>
      ) : points.data.length === 0 ? (
        <EmptyState title={t("admin.pickup.empty")} />
      ) : (
        <div className="surface @container">
          <table
            aria-label={t("admin.pickup.tableLabel")}
            className="panel-table w-full text-left text-sm"
          >
            <thead className="border-b border-stone-200 text-stone-600">
              <tr>
                <th className="p-3 font-semibold">{t("admin.pickup.name")}</th>
                <th className="p-3 font-semibold">{t("admin.pickup.district")}</th>
                <th className="p-3 font-semibold">{t("admin.pickup.address")}</th>
                <th className="p-3 font-semibold">{t("admin.pickup.hours")}</th>
                <th className="p-3 font-semibold">{t("admin.pickup.status")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {points.data.map((point) => (
                <Row key={point.id} point={point} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Row({ point }: { point: PickupPoint }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: () =>
      withSession(() =>
        api.PATCH("/api/v1/admin/pickup-points/{point_id}", {
          params: { path: { point_id: point.id } },
          body: { is_active: !point.is_active },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: pickupKey }),
  });
  return (
    <tr className={point.is_active ? "" : "text-stone-500"}>
      <td className="p-3 font-medium">{point.name}</td>
      <td data-label={t("admin.pickup.district")} className="p-3">
        {districtName(point.district, i18n.language)}
      </td>
      <td data-label={t("admin.pickup.address")} className="p-3">
        <div>
          {point.address}
          <span className="block text-stone-600">{point.phone}</span>
        </div>
      </td>
      <td data-label={t("admin.pickup.hours")} className="p-3">
        {point.opening_hours}
      </td>
      <td className="p-3">
        <span className="mr-3">
          {point.is_active ? t("admin.pickup.active") : t("admin.pickup.hidden")}
        </span>
        <button
          type="button"
          disabled={toggle.isPending}
          onClick={() => toggle.mutate()}
          className="btn-secondary min-h-11 px-3"
        >
          {point.is_active ? t("admin.pickup.hide") : t("admin.pickup.show")}
        </button>
      </td>
    </tr>
  );
}
