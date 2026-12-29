import { useTranslation } from "react-i18next";

import type { AddressSnapshot, CheckoutQuote, PickupPointSnapshot } from "../../api/client";
import { districtName } from "../../lib/districtName";
import { formatNpr } from "../../lib/money";
import { AddressSummary } from "./AddressSummary";
import { PickupSummary } from "./pickup";
import { QualityHints } from "./QualityHints";

const HEADING = "text-sm font-semibold text-stone-600";

/** The counter comes first, and the address only says who the recipient is. */
export function CollectFrom({
  address,
  point,
}: {
  address: AddressSnapshot;
  point: PickupPointSnapshot;
}) {
  const { t } = useTranslation();
  return (
    <>
      <PickupSummary point={point} heading={t("checkout.pickup.at")} />
      <Recipient address={address} />
    </>
  );
}

function Recipient({ address }: { address: AddressSnapshot }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-0.5">
      <h3 className={HEADING}>{t("checkout.pickup.recipient")}</h3>
      <AddressSummary address={address} />
      <p className="text-sm text-stone-600">{t("checkout.pickup.notThere")}</p>
    </div>
  );
}

/** Where the order goes. For a counter that comes first, and the address only says who the
 *  recipient is. */
export function WhereTo({ quote, collecting }: { quote: CheckoutQuote; collecting: boolean }) {
  const { t } = useTranslation();
  if (!collecting) {
    return (
      <div className="space-y-2">
        <h3 className={HEADING}>{t("checkout.deliveringTo")}</h3>
        <AddressSummary address={quote.address} />
        <QualityHints flags={quote.address.quality_flags} />
      </div>
    );
  }
  const point = quote.address.pickup_point;
  return (
    <div className="space-y-3">
      {point ? (
        <CollectFrom address={quote.address} point={point} />
      ) : (
        <>
          <div className="text-sm">
            <h3 className={HEADING}>{t("checkout.pickup.at")}</h3>
            <p>{t("checkout.pickup.choose")}</p>
          </div>
          <Recipient address={quote.address} />
        </>
      )}
    </div>
  );
}

/** The same in one line, beside the button. */
export function GoesTo({ quote }: { quote: CheckoutQuote }) {
  const { t, i18n } = useTranslation();
  const { pickup_point: point, recipient_name, district } = quote.address;
  const place = districtName(point?.district ?? district, i18n.language);
  return (
    <p className="text-center text-sm font-medium">
      {t(point ? "checkout.pickup.at" : "checkout.deliveringTo")}: {point?.name ?? recipient_name},{" "}
      {place}
    </p>
  );
}

/** Another place or another fee than in the cart. */
export function NotAsSaid({
  quote,
  chosen,
  feeBefore,
}: {
  quote: CheckoutQuote;
  /** The district that the prices in the shop are for. */
  chosen: string;
  /** What the cart said, if it knew. */
  feeBefore: number | undefined;
}) {
  const { t, i18n } = useTranslation();
  const point = quote.address.pickup_point;
  const district = point?.district ?? quote.address.district;
  const elsewhere = chosen !== "" && chosen !== district;
  const sameFee = feeBefore === undefined || feeBefore === quote.delivery_fee_paisa;
  if (!elsewhere && sameFee) return null;
  const fees = {
    before: formatNpr(feeBefore ?? 0, i18n.language),
    after: formatNpr(quote.delivery_fee_paisa, i18n.language),
  };
  const words = elsewhere
    ? [
        t("checkout.otherPlace", { district, chosen: districtName(chosen, i18n.language) }),
        feeBefore !== undefined && t(sameFee ? "checkout.sameFee" : "checkout.otherFee", fees),
      ]
    : [t(point ? "checkout.pickup.changedFee" : "checkout.changedFee", fees)];
  return (
    <p
      role="status"
      className="rounded-lg bg-brass-50 px-4 py-3 text-sm text-stone-800 ring-1 ring-brass-200"
    >
      {words.filter(Boolean).join(" ")}
    </p>
  );
}
