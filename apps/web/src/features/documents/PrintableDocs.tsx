import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import {
  type AddressSnapshot,
  api,
  type ApiError,
  type PickupPointSnapshot,
} from "../../api/client";
import { OptionText } from "../../components/OptionText";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { CounterLines } from "../checkout/pickup";

/** A sheet that prints cleanly: the site's header, footer and panel tabs hide in print (M8). */
function Sheet({ back, children }: { back: { to: string; label: string }; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={back.to} className="text-brand-700 underline">
          {back.label}
        </Link>
        <button type="button" onClick={() => window.print()} className="btn-primary">
          {t("docs.print")}
        </button>
      </div>
      <article className="surface space-y-6 p-6 sm:p-8 print:border-0 print:p-0 print:shadow-none">
        {children}
      </article>
      <p className="text-sm text-stone-600 print:hidden">{t("docs.pdfHint")}</p>
    </div>
  );
}

function State({ query }: { query: { isPending: boolean; isError: boolean; error: unknown } }) {
  const { t } = useTranslation();
  if (query.isPending)
    return (
      <div
        aria-busy="true"
        className="mx-auto h-60 max-w-3xl animate-pulse rounded-xl bg-stone-200"
      >
        <p className="sr-only">{t("common.loading")}</p>
      </div>
    );
  const missing = (query.error as ApiError | null)?.problem?.status === 404;
  return (
    <p role="alert" className="surface mx-auto max-w-3xl px-6 py-10 text-center text-stone-700">
      {missing ? t("orders.errors.notFound") : t(cartErrorKey(query.error))}
    </p>
  );
}

type Line = {
  id: string;
  name_en: string;
  variant_attributes: Record<string, unknown>;
  quantity: number;
  unit_price_paisa: number;
  line_total_paisa: number;
};

function Lines({ items, prices = true }: { items: Line[]; prices?: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <table className="w-full text-left text-sm">
      <thead>
        <tr className="border-b border-stone-300">
          <th className="py-2 pr-3 font-semibold">{t("docs.item")}</th>
          <th className="py-2 pr-3 text-right font-semibold">{t("docs.qty")}</th>
          {prices && <th className="py-2 pr-3 text-right font-semibold">{t("docs.unit")}</th>}
          {prices && <th className="py-2 text-right font-semibold">{t("docs.amount")}</th>}
        </tr>
      </thead>
      <tbody>
        {items.map((i) => (
          <tr key={i.id} className="border-b border-stone-100 align-top">
            <td className="py-2 pr-3" lang="en">
              {i.name_en}
              <OptionText
                attributes={i.variant_attributes}
                className="block font-semibold text-stone-800"
              />
            </td>
            <td className="py-2 pr-3 text-right">{formatNumber(i.quantity, lang)}</td>
            {prices && (
              <td className="money py-2 pr-3 text-right">{formatNpr(i.unit_price_paisa, lang)}</td>
            )}
            {prices && (
              <td className="money py-2 text-right">{formatNpr(i.line_total_paisa, lang)}</td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ReceiptPage() {
  const { orderId = "" } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const receipt = useQuery({
    queryKey: ["orders", "receipt", orderId],
    queryFn: () =>
      withSession(() =>
        api.GET("/api/v1/orders/{order_id}/receipt", { params: { path: { order_id: orderId } } }),
      ),
    retry: false,
  });
  if (!receipt.data) return <State query={receipt} />;
  const r = receipt.data;
  const totals: [string, number, boolean?][] = [
    [t("docs.subtotal"), r.subtotal_paisa],
    [t("docs.delivery"), r.delivery_fee_paisa],
    ...(r.discount_paisa > 0 ? [[t("docs.discount"), -r.discount_paisa] as [string, number]] : []),
  ];

  return (
    <Sheet back={{ to: `/orders/${orderId}`, label: t("docs.backToOrder") }}>
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-4">
        <div>
          <h1 className="text-2xl font-semibold">{t("docs.receiptTitle")}</h1>
          <p className="text-sm text-stone-600">{t("docs.notTaxInvoice")}</p>
        </div>
        <dl className="text-right text-sm">
          <dt className="text-stone-500">{t("docs.orderNumber")}</dt>
          <dd className="money text-lg font-semibold">{r.number}</dd>
          <dd className="text-stone-600">{formatDateTime(r.placed_at, lang, { bs: true })}</dd>
        </dl>
      </header>
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <h2 className="font-sans text-sm font-semibold text-stone-500">{t("docs.soldBy")}</h2>
          <p className="font-medium" lang="en">
            {r.seller_name}
          </p>
          <p>{t("docs.pan", { pan: r.seller_pan })}</p>
          <p>{t("docs.shipsFrom", { district: r.ships_from_district })}</p>
        </div>
        <div>
          <h2 className="font-sans text-sm font-semibold text-stone-500">{t("docs.billedTo")}</h2>
          <p className="font-medium">{r.buyer_name}</p>
          <p>{r.deliver_to}</p>
          {r.pickup_point && (
            <p>
              {t("checkout.pickup.at")}: {r.pickup_point}
            </p>
          )}
          <p>{t(`checkout.payment.${r.payment_method}`)}</p>
        </div>
      </div>
      <Lines items={r.items} />
      <dl className="ml-auto max-w-xs space-y-1 text-sm">
        {totals.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-6">
            <dt>{label}</dt>
            <dd className="money">{formatNpr(value, lang)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-6 border-t border-stone-300 pt-2 text-base font-semibold">
          <dt>{t("docs.total")}</dt>
          <dd className="money">{formatNpr(r.total_paisa, lang)}</dd>
        </div>
        {r.vat_included_paisa != null && (
          <div className="flex justify-between gap-6 text-stone-600">
            <dt>{t("docs.vatIncluded")}</dt>
            <dd className="money">{formatNpr(r.vat_included_paisa, lang)}</dd>
          </div>
        )}
      </dl>
      <p className="border-t border-stone-200 pt-4 text-xs text-stone-500">{t("docs.demoNote")}</p>
    </Sheet>
  );
}

/** The parcel stays at the counter: the buyer's home is not on it, only who comes for it. */
function ToCounter({ address, point }: { address: AddressSnapshot; point: PickupPointSnapshot }) {
  const { t } = useTranslation();
  return (
    <>
      <CounterLines point={point} name="font-semibold" />
      <p>
        {t("checkout.pickup.recipient")}:{" "}
        <span className="font-semibold">{address.recipient_name}</span>,{" "}
        <span className="money">{address.phone}</span>
      </p>
    </>
  );
}

function ToHome({ address: a }: { address: AddressSnapshot }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="font-semibold">{a.recipient_name}</p>
      <p className="money">{a.phone}</p>
      <p>
        {[a.tole, a.ward != null ? t("docs.ward", { ward: a.ward }) : null, a.municipality]
          .filter(Boolean)
          .join(", ")}
      </p>
      <p>
        {a.district}, {a.province}
      </p>
      {a.landmark && <p className="font-medium">{t("docs.landmark", { landmark: a.landmark })}</p>}
    </>
  );
}

export function PackingSlipPage() {
  const { orderId = "" } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const slip = useQuery({
    queryKey: ["seller", "slip", orderId],
    queryFn: () =>
      withSession(() =>
        api.GET("/api/v1/seller/orders/{order_id}/slip", {
          params: { path: { order_id: orderId } },
        }),
      ),
    retry: false,
  });
  if (!slip.data) return <State query={slip} />;
  const s = slip.data;
  const a = s.address;

  return (
    <Sheet back={{ to: "/seller/orders", label: t("docs.backToOrders") }}>
      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-stone-900 pb-4">
        <div>
          <p className="text-sm text-stone-600">{t("docs.slipTitle")}</p>
          <h1 className="money text-5xl font-semibold tracking-tight">{s.number}</h1>
        </div>
        <div className="text-right text-sm">
          <p className="font-medium" lang="en">
            {s.shop_name}
          </p>
          <p>{t("docs.shipsFrom", { district: s.ships_from_district })}</p>
          <p className="text-stone-600">{formatDateTime(s.placed_at, lang)}</p>
        </div>
      </header>
      <section aria-labelledby="slip-to" className="space-y-1 text-lg">
        <h2 id="slip-to" className="font-sans text-sm font-semibold text-stone-500">
          {t("docs.deliverTo")}
        </h2>
        {a.pickup_point ? <ToCounter address={a} point={a.pickup_point} /> : <ToHome address={a} />}
      </section>
      <div
        className={`rounded-lg border-2 px-4 py-3 text-xl font-semibold ${s.cod_to_collect_paisa > 0 ? "border-stone-900" : "border-stone-300 text-stone-600"}`}
      >
        {s.cod_to_collect_paisa > 0
          ? t("docs.collect", { amount: formatNpr(s.cod_to_collect_paisa, lang) })
          : t("docs.nothingToCollect")}
      </div>
      {s.is_gift && (
        <section
          aria-labelledby="slip-gift"
          className="space-y-1 rounded-lg border-2 border-dashed border-stone-900 px-4 py-3"
        >
          <h2 id="slip-gift" className="font-sans text-base font-semibold">
            {t("docs.gift.packing")}
          </h2>
          {s.gift_message && <p className="whitespace-pre-line text-lg">{s.gift_message}</p>}
        </section>
      )}
      <Lines items={s.items} prices={false} />
    </Sheet>
  );
}

/** The slip a buyer prints for a gift parcel (Nepal roadmap N4): the message and the items,
 * never a price. The API sends no amounts, so none can show here. */
export function GiftSlipPage() {
  const { orderId = "" } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const slip = useQuery({
    queryKey: ["orders", "gift-slip", orderId],
    queryFn: () =>
      withSession(() =>
        api.GET("/api/v1/orders/{order_id}/gift-slip", {
          params: { path: { order_id: orderId } },
        }),
      ),
    retry: false,
  });
  if (!slip.data) return <State query={slip} />;
  const g = slip.data;

  return (
    <Sheet back={{ to: `/orders/${orderId}`, label: t("docs.backToOrder") }}>
      <header className="space-y-1 border-b border-stone-200 pb-4 text-center">
        <h1 className="text-3xl font-semibold">{t("docs.gift.title")}</h1>
        <p className="text-stone-600">{t("docs.gift.for", { name: g.recipient_name })}</p>
      </header>
      {g.gift_message && (
        <blockquote className="mx-auto max-w-[50ch] text-center font-display text-2xl leading-snug whitespace-pre-line">
          {g.gift_message}
        </blockquote>
      )}
      <section aria-labelledby="gift-items" className="space-y-2">
        <h2 id="gift-items" className="font-sans text-sm font-semibold text-stone-500">
          {t("docs.gift.inside")}
        </h2>
        <ul className="divide-y divide-stone-100 text-sm">
          {g.items.map((i, n) => (
            <li key={n} className="flex justify-between gap-3 py-2">
              <span lang="en">
                {i.name_en}
                <OptionText attributes={i.variant_attributes} className="block text-stone-600" />
              </span>
              <span>
                {t("docs.gift.qty", { count: i.quantity, n: formatNumber(i.quantity, lang) })}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <p className="border-t border-stone-200 pt-4 text-center text-xs text-stone-500">
        {t("docs.gift.footer", { shop: g.seller_name, number: g.number })}
      </p>
    </Sheet>
  );
}
