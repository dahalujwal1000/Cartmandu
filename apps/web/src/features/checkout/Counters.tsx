import { useQueries } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Cart, PickupPoint } from "../../api/client";
import { districtName } from "../../lib/districtName";
import { formatNpr } from "../../lib/money";
import { feeAtCounter, offersIn, parcels } from "../cart/parcels";
import { deliveryEstimates } from "./api";

/** So many counters are quicker to search than to read. */
const MANY = 6;

/** Delivery to a counter: what the way to its district costs, and what is left to pay. */
interface CounterFee {
  route: number;
  paisa: number;
}

/** What delivery to these districts costs. Where no answer comes nothing exact is said. */
function useCounterFees(cart: Cart, districts: string[], off: number): Map<string, CounterFee> {
  const offers = offersIn(cart);
  const answers = useQueries({ queries: districts.map((d) => deliveryEstimates(d, offers)) });
  const fees = new Map<string, CounterFee>();
  answers.forEach(({ data }, index) => {
    const sent = data && parcels(cart, data);
    if (!sent) return;
    const route = [...sent.values()].reduce((sum, parcel) => sum + parcel.fee_paisa, 0);
    fees.set(districts[index]!, { route, paisa: feeAtCounter(sent.values(), off) });
  });
  return fees;
}

const isMeant = (part: string, point: PickupPoint, lang: string) => {
  const words = [point.name, point.address, point.district, districtName(point.district, lang)];
  return words.join(" ").toLocaleLowerCase().includes(part.trim().toLocaleLowerCase());
};

/** The counters of the buyer's district, and the others for who asks for them or has none nearby. */
export function Counters({
  cart,
  points,
  off,
  district,
  chosen,
  feeToDoor,
  busy,
  onChoose,
}: {
  cart: Cart;
  points: PickupPoint[];
  /** What collecting takes off the fee of a parcel. */
  off: number;
  district: string;
  /** The counter that the price is for, and that price. */
  chosen: { id: string; fee: number } | null;
  feeToDoor: number;
  busy: boolean;
  onChoose: (pointId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [asked, setAsked] = useState(false);
  const [part, setPart] = useState("");
  const near = points.filter((point) => point.district === district);
  const far = points.filter((point) => point.district !== district);
  const open = asked || near.length === 0 || far.some((point) => point.id === chosen?.id);
  const shown = open ? points : near;
  const fees = useCounterFees(cart, [...new Set(shown.map((point) => point.district))], off);
  const found = far.filter(
    (point) => point.id === chosen?.id || isMeant(part, point, i18n.language),
  );

  const box = (point: PickupPoint) => {
    const known = fees.get(point.district);
    const sure = point.id === chosen?.id ? chosen.fee : undefined;
    const fee = sure === undefined ? known : { route: known?.route ?? sure, paisa: sure };
    return (
      <CounterBox
        key={point.id}
        point={point}
        checked={point.id === chosen?.id}
        busy={busy}
        onChoose={onChoose}
      >
        <FeeLines fee={fee} district={point.district} door={feeToDoor} off={off} />
      </CounterBox>
    );
  };

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm">{t("checkout.pickup.choose")}</legend>
      {near.length > 0 ? (
        <h4 className="text-sm font-semibold">{t("checkout.pickup.nearby", { district })}</h4>
      ) : (
        <p className="text-sm font-medium text-brass-900">
          {t("checkout.pickup.noneNearby", { district })}
        </p>
      )}
      {near.map(box)}
      {far.length > 0 && !open && (
        <button
          type="button"
          onClick={() => setAsked(true)}
          className="min-h-11 text-sm font-medium text-brand-700 underline"
        >
          {t("checkout.pickup.showElsewhere", { n: far.length })}
        </button>
      )}
      {far.length > 0 && open && (
        <>
          <h4 className="pt-1 text-sm font-semibold">{t("checkout.pickup.elsewhere")}</h4>
          {far.length >= MANY && <Search value={part} onChange={setPart} />}
          {found.map(box)}
          {found.length === 0 && (
            <p className="text-sm text-stone-600">{t("checkout.pickup.notFound")}</p>
          )}
        </>
      )}
    </fieldset>
  );
}

function Search({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {t("checkout.pickup.find")}
      </label>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="field mt-1 w-full"
      />
    </div>
  );
}

function CounterBox({
  point,
  checked,
  busy,
  onChoose,
  children,
}: {
  point: PickupPoint;
  checked: boolean;
  busy: boolean;
  onChoose: (pointId: string) => void;
  children: React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  return (
    <label
      className={`flex cursor-pointer gap-3 rounded-lg border bg-white px-3.5 py-3 text-sm ${
        checked ? "border-brand-600 ring-1 ring-brand-600" : "border-stone-200"
      }`}
    >
      <input
        type="radio"
        name="counter"
        checked={checked}
        disabled={busy}
        onChange={() => onChoose(point.id)}
        className="mt-1"
      />
      <span className="min-w-0 space-y-0.5 [&>span]:block">
        <span className="font-medium">{point.name}</span>{" "}
        <span className="text-stone-700">
          {point.address}, {districtName(point.district, i18n.language)}
        </span>{" "}
        {children}{" "}
        <span className="text-stone-600">
          {t("checkout.pickup.hours", { hours: point.opening_hours })} · {point.phone}
        </span>
      </span>
    </label>
  );
}

/** The fee, what it is beside the one to the door, and where the way to the counter costs more, why
 *  it is not simply less. */
function FeeLines({
  fee,
  district,
  door,
  off,
}: {
  fee: CounterFee | undefined;
  district: string;
  door: number;
  off: number;
}) {
  const { t, i18n } = useTranslation();
  const rupees = (paisa: number) => formatNpr(paisa, i18n.language);
  if (!fee) {
    return door > 0 ? <span>{t("checkout.pickup.saving", { amount: rupees(off) })}</span> : null;
  }
  const more = fee.paisa - door;
  const beside =
    more === 0
      ? t("checkout.pickup.same")
      : t(more < 0 ? "checkout.pickup.less" : "checkout.pickup.more", {
          amount: rupees(Math.abs(more)),
        });
  return (
    <>
      <span className={more < 0 ? "text-juniper-800" : ""}>
        <FeeWords paisa={fee.paisa} />, {beside}
      </span>
      {fee.route !== door && fee.route !== fee.paisa && (
        <span className="text-stone-600">
          {t("checkout.pickup.split", {
            route: rupees(fee.route),
            district,
            off: rupees(fee.route - fee.paisa),
          })}
        </span>
      )}
    </>
  );
}

export function FeeWords({ paisa }: { paisa: number }) {
  const { t, i18n } = useTranslation();
  if (paisa === 0) return t("cart.freeDelivery");
  return t("checkout.pickup.fee", { fee: formatNpr(paisa, i18n.language) });
}
