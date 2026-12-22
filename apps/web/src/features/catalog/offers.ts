import type { DeliveryEstimate, Offer } from "../../api/client";

/** The server's rule (ADR 0034): the sale price holds only if the whole line fits in the sale. */
export function fitsSale(offer: Offer, quantity: number): boolean {
  return !offer.sale || quantity <= offer.sale.units_left;
}

/** The price at the door: a running sale counts, and one delivery at the chosen district's fee. */
export function delivered(offer: Offer, estimate?: DeliveryEstimate, quantity = 1): number {
  const unit = fitsSale(offer, quantity) ? offer.sale_price_paisa : null;
  return (unit ?? offer.price_paisa) * quantity + (estimate?.fee_paisa ?? offer.delivery_fee_paisa);
}

/** Sellers with stock first, the cheapest of them on top. */
export function cheapestFirst(
  offers: Offer[],
  price: (offer: Offer) => number = (offer) => delivered(offer),
): Offer[] {
  return [...offers].sort(
    (a, b) => Number(b.stock > 0) - Number(a.stock > 0) || price(a) - price(b),
  );
}
