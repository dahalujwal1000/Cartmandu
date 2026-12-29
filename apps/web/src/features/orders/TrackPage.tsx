import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { api, ApiError, type TrackedOrder } from "../../api/client";
import { FormField } from "../../components/FormField";
import { OptionText } from "../../components/OptionText";
import { usePageTitle } from "../../hooks/usePageTitle";
import { formatDateTime } from "../../lib/dates";
import { formatNumber } from "../../lib/money";
import { productName } from "../../lib/productName";
import { SignInLink } from "../auth/login/LoginDialog";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { ProductImage } from "../catalog/ProductImage";
import { ArrivalNote } from "./ArrivalNote";
import { handover } from "./handover";
import { orderNumberIs } from "./orderNumber";
import { OrderThread, ON_ITS_WAY } from "./OrderProgress";
import { OrderStatusBadge } from "./OrderStatusBadge";

const NUMBER_PROBLEM = { none: "track.numberWrong", half: "track.numberHalf" };

/** What is wrong with a number, so that a slip is not one of the few guesses the server allows. */
function numberProblem(number: string): string | undefined {
  if (!number.trim()) return "track.numberMissing";
  const is = orderNumberIs(number);
  return is === "whole" ? undefined : NUMBER_PROBLEM[is];
}

/** A guest finds an order on any device, by its number and phone (ADR 0046). Only to look: the
 * code, cancelling and returns stay on the device the order was placed with. */
export function TrackPage() {
  const { t } = useTranslation();
  usePageTitle(t("track.title"));
  const [number, setNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [asked, setAsked] = useState(false);
  const find = useMutation({
    mutationFn: () =>
      withSession(() =>
        api.POST("/api/v1/orders/lookup", {
          body: { number: number.trim(), phone: phone.trim() },
        }),
      ),
  });

  const wrongNumber = numberProblem(number);

  function submit(event: FormEvent) {
    event.preventDefault();
    setAsked(true);
    if (!wrongNumber && phone.trim()) find.mutate();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-3xl leading-tight font-semibold text-balance sm:text-4xl">
          {t("track.title")}
        </h1>
        <p className="text-pretty text-stone-700">{t("track.intro")}</p>
      </div>
      <form noValidate onSubmit={submit} className="surface space-y-4 p-4 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label={t("track.number")}
            hint={t("track.numberHint")}
            error={asked && wrongNumber ? t(wrongNumber) : undefined}
            maxLength={40}
            autoComplete="off"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
          <FormField
            label={t("track.phone")}
            hint={t("track.phoneHint")}
            error={asked && !phone.trim() ? t("track.phoneMissing") : undefined}
            type="tel"
            maxLength={40}
            autoComplete="tel-national"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <button type="submit" disabled={find.isPending} className="btn-primary">
          {t(find.isPending ? "track.finding" : "track.find")}
        </button>
        {find.isError && <NotFound error={find.error} />}
      </form>
      {find.data && <Found key={find.submittedAt} order={find.data} />}
    </div>
  );
}

function NotFound({ error }: { error: unknown }) {
  const { t } = useTranslation();
  const missing = error instanceof ApiError && error.problem.code === "order_not_found";
  return (
    <div role="alert" className="text-red-700">
      <p>{t(missing ? "track.notFound" : cartErrorKey(error))}</p>
      {missing && (
        <p className="text-stone-700">
          {t("track.account")}{" "}
          <SignInLink from="/orders" className="font-medium text-brand-700 underline">
            {t("auth.login.link")}
          </SignInLink>
        </p>
      )}
    </div>
  );
}

function Found({ order }: { order: TrackedOrder }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const closed = order.status === "CANCELLED" || order.status === "REFUNDED";

  return (
    <section aria-labelledby="track-heading" className="surface divide-y divide-stone-200">
      <div className="space-y-1 p-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2
            id="track-heading"
            ref={heading}
            tabIndex={-1}
            className="text-2xl font-semibold outline-none"
          >
            {t("orders.number", { number: order.number })}
          </h2>
          <OrderStatusBadge status={order.status} pickup={order.pickup} />
        </div>
        <p className="text-sm text-stone-600">
          {t("orders.placedOn", { date: formatDateTime(order.placed_at, lang, { bs: true }) })} ·{" "}
          {t("orders.from", { seller: order.seller_name })}
        </p>
      </div>
      {!closed && (
        <div className="space-y-4 p-4 text-sm sm:p-6">
          <OrderThread order={order} />
          {ON_ITS_WAY.includes(order.status) && (
            <ArrivalNote order={{ ...order, can_cancel: false }} />
          )}
          {order.status === "DELIVERED_AWAITING_OTP" && (
            <p className="font-medium text-stone-900">{t("track.code")}</p>
          )}
        </div>
      )}
      <ul className="divide-y divide-stone-100">
        {order.items.map((item, index) => (
          <li key={index} className="flex gap-3 p-4 sm:px-6">
            <ProductImage image={item.image} size="thumb" className="size-16 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1">
              <Link
                to={`/products/${item.product_slug}`}
                className="line-clamp-2 font-medium hover:underline"
              >
                {productName(item, lang)}
              </Link>
              <OptionText
                attributes={item.variant_attributes}
                className="block text-sm font-medium text-stone-800"
              />
              <p className="text-sm text-stone-600">× {formatNumber(item.quantity, lang)}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="space-y-2 p-4 sm:px-6">
        <h3 className="text-lg font-semibold">{t("orders.history")}</h3>
        <ol className="space-y-3 border-l border-stone-300 pl-4 text-sm">
          {[...order.events].reverse().map((event, index) => (
            <li key={index}>
              <p className="font-medium text-stone-900">
                {t(`orders.status.${event.status}`, handover(order))}
              </p>
              <p className="text-xs text-stone-600">{formatDateTime(event.at, lang)}</p>
            </li>
          ))}
        </ol>
      </div>
      <p className="p-4 text-sm text-pretty text-stone-700 sm:px-6">
        {t("track.onlyLook")} {t("track.lost")}{" "}
        <Link
          to={`/complaints?order=${order.number}`}
          className="font-medium text-brand-700 underline"
        >
          {t("complaints.title")}
        </Link>
      </p>
    </section>
  );
}
