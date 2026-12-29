import type { Cart, CartItem, DeliveryEstimate } from "../../api/client";
import { useDeliveryDistrict, useDeliveryEstimates } from "../checkout/api";

export type Parcel = Pick<
  DeliveryEstimate,
  "fee_paisa" | "days_min" | "days_max" | "cod_available"
>;

export const offersIn = (cart: Pick<Cart, "groups">) =>
  cart.groups.flatMap((group) => group.items.map((item) => item.offer_id));

const canBeSent = (item: CartItem) =>
  item.selected !== false && item.issue !== "unavailable" && item.issue !== "out_of_stock";

/** What each seller sends: all of it in one parcel, for the highest of its fees and in the longest
 *  of its times, and cash is taken only if it is for all of it. The server counts the same way.
 *  Undefined while delivery isn't known for one of the things. */
export function parcels(
  cart: Pick<Cart, "groups">,
  terms: Map<string, Parcel>,
): Map<string, Parcel> | undefined {
  const sent = new Map<string, Parcel>();
  for (const group of cart.groups) {
    const items = group.items.filter(canBeSent);
    const all = items.flatMap((item) => terms.get(item.offer_id) ?? []);
    if (all.length < items.length) return undefined;
    if (all.length === 0) continue;
    sent.set(group.seller_id, {
      fee_paisa: Math.max(...all.map((one) => one.fee_paisa)),
      days_min: Math.max(...all.map((one) => one.days_min)),
      days_max: Math.max(...all.map((one) => one.days_max)),
      cod_available: all.every((one) => one.cod_available),
    });
  }
  return sent;
}

/** What it costs to bring the same parcels to a counter: [off] less for each, but never less than
 *  nothing. */
export const feeAtCounter = (sent: Iterable<Pick<Parcel, "fee_paisa">>, off: number) =>
  [...sent].reduce((sum, parcel) => sum + Math.max(0, parcel.fee_paisa - off), 0);

/** What delivery of the cart is like in the district the shopper chose. Without one, the fee is the
 *  sellers' own, the one near them; [fee] is undefined while the one for the district isn't known. */
export function useCartDelivery(cart: Cart | undefined) {
  const [district, setDistrict] = useDeliveryDistrict();
  const offers = cart ? offersIn(cart) : [];
  const estimates = useDeliveryEstimates(district, offers);
  const sent = cart && district && estimates.data ? parcels(cart, estimates.data) : undefined;
  const known = sent && [...sent.values()].reduce((sum, parcel) => sum + parcel.fee_paisa, 0);
  return {
    district,
    setDistrict,
    parcels: sent,
    fee: district ? known : cart?.delivery_fee_paisa,
    failed: estimates.isError,
    askAgain: () => void estimates.refetch(),
  };
}

export type CartDelivery = ReturnType<typeof useCartDelivery>;
