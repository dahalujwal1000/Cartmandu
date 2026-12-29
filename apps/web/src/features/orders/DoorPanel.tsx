import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { OrderDetail } from "../../api/client";
import { formatTime } from "../../lib/dates";
import { formatNpr } from "../../lib/money";
import { CounterLines } from "../checkout/pickup";
import { useOpenDeliveryCode } from "./api";
import { DoorProblemForm, GiveBack, InTheParcel } from "./DoorCheck";
import { handover } from "./handover";

const CLOCK_MS = 60_000;

/** The peak of the whole journey: the rider, or the counter, has the parcel for the buyer. They open
 * it there, and only then does the code release the money (ADR 0044). */
export function DoorPanel({ order }: { order: OrderDetail }) {
  const { t } = useTranslation();
  const [wrong, setWrong] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const found = order.door_problem;
  // What was pressed is gone from the panel: the keyboard goes on from its top.
  const done = () => {
    setWrong(false);
    panel.current?.focus();
  };

  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-labelledby="door-heading"
      className="overflow-hidden rounded-2xl bg-brand-900 text-white"
    >
      <div className="space-y-4 px-5 py-6 sm:px-8 sm:py-7">
        <h2
          id="door-heading"
          role="status"
          className="text-3xl leading-tight font-semibold sm:text-4xl"
        >
          {t(found ? "orders.door.giveBackTitle" : "orders.atDoorTitle", handover(order))}
        </h2>
        {order.address.pickup_point && (
          <div className="space-y-0.5 text-brand-100">
            <CounterLines
              point={order.address.pickup_point}
              name="text-lg font-medium text-white"
            />
          </div>
        )}
        {found ? (
          <GiveBack order={order} onFine={done} />
        ) : (
          <>
            <CheckFirst order={order} />
            {wrong ? (
              <DoorProblemForm order={order} onSent={done} onCancel={done} />
            ) : (
              <CodeAndDoubt order={order} onWrong={() => setWrong(true)} />
            )}
          </>
        )}
      </div>
    </section>
  );
}

function CheckFirst({ order }: { order: OrderDetail }) {
  const { t, i18n } = useTranslation();
  const cashDue = order.total_paisa - order.deposit_paisa;
  return (
    <>
      <p className="max-w-xl text-lg text-pretty">
        {order.is_gift
          ? t("orders.door.checkGift", { name: order.address.recipient_name, ...handover(order) })
          : t("orders.door.check", handover(order))}
      </p>
      <InTheParcel items={order.items} />
      {order.payment_method === "cod" && (
        <p className="font-display text-2xl font-semibold text-brass-300">
          {t("orders.atDoorCash", { amount: formatNpr(cashDue, i18n.language) })}
        </p>
      )}
    </>
  );
}

function CodeAndDoubt({ order, onWrong }: { order: OrderDetail; onWrong: () => void }) {
  const { t } = useTranslation();
  const expired = useExpired(order.delivery_code_expires_at);
  return (
    <>
      {expired ? (
        <Note>{t("shopUI.buyerExpired", handover(order))}</Note>
      ) : order.delivery_code_on_page ? (
        <CodeOnPage order={order} />
      ) : (
        <Note>{t("orders.atDoorNote", handover(order))}</Note>
      )}
      <button
        type="button"
        onClick={onWrong}
        className="btn min-h-12 border border-brand-300 px-5 text-white hover:bg-brand-800 max-sm:w-full"
      >
        {t("orders.door.wrong")}
      </button>
    </>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="max-w-xl text-pretty text-brand-100">{children}</p>;
}

/** Where no SMS is sent (ADR 0039). The code is fetched only when the buyer asks for it, and it
 * lives in this component's memory only. */
function CodeOnPage({ order }: { order: OrderDetail }) {
  const { t } = useTranslation();
  const request = useOpenDeliveryCode(order.id);
  // Once the rider asks for a new code the old digits are wrong: they must not stay on screen.
  const opened = request.data?.expires_at === order.delivery_code_expires_at && request.data;

  return (
    <>
      {order.is_gift && (
        <Note>
          {t("orders.code.gift", { name: order.address.recipient_name, ...handover(order) })}
        </Note>
      )}
      {opened ? (
        <Digits key={opened.code} code={opened.code} expires={opened.expires_at} />
      ) : (
        <button
          type="button"
          disabled={request.isPending}
          onClick={() => request.mutate()}
          className="btn min-h-12 bg-brass-400 px-6 text-base text-brand-900 hover:bg-brass-300 active:bg-brass-200 disabled:opacity-70 max-sm:w-full"
        >
          {t("orders.code.show")}
        </button>
      )}
      {request.isError && (
        <p role="alert" className="font-medium text-brass-200">
          {t("orders.code.failed")}
        </p>
      )}
    </>
  );
}

/** Large enough to be read from the buyer's phone. */
function Digits({ code, expires }: { code: string; expires: string }) {
  const { t, i18n } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  // The button that was pressed is gone: move on to what it brought, which is then read out.
  useEffect(() => box.current?.focus(), []);

  return (
    <div ref={box} tabIndex={-1} className="space-y-1">
      <p className="text-sm font-semibold text-brand-100">{t("orders.code.label")}</p>
      <p className="money font-display text-5xl leading-tight font-bold tracking-[0.18em]">
        <span aria-hidden="true">{code}</span>
        <span className="sr-only">{[...code].join(" ")}</span>
      </p>
      <p className="text-sm text-brand-100">
        {t("orders.code.until", { time: formatTime(expires, i18n.language) })}
      </p>
    </div>
  );
}

/** Whether the code's time is up, also when that happens while the page is open. */
function useExpired(expires?: string | null): boolean {
  const [now, setNow] = useState(Date.now);
  const remaining = expires ? Date.parse(expires) - now : Infinity;
  useEffect(() => {
    if (!Number.isFinite(remaining) || remaining <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(remaining, CLOCK_MS));
    return () => clearTimeout(timer);
  }, [remaining]);
  return remaining <= 0;
}
