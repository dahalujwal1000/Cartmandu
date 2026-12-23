import type { SellerListing } from "../../api/client";
import { nprInput } from "../../lib/money";
import type { OfferForm } from "./schemas";

/** What the form for a new offer starts with. */
export const NEW_OFFER: OfferForm = {
  price_paisa: "",
  stock: "",
  delivery_fee_paisa: "0",
  delivery_days_min: "2",
  delivery_days_max: "4",
  cod_available: true,
};

type Terms = Pick<
  SellerListing,
  | "price_paisa"
  | "stock"
  | "delivery_fee_paisa"
  | "delivery_days_min"
  | "delivery_days_max"
  | "cod_available"
>;

/** An offer as the texts of the form's fields. */
export function offerForm(offer: Terms): OfferForm {
  return {
    price_paisa: nprInput(offer.price_paisa),
    stock: String(offer.stock),
    delivery_fee_paisa: nprInput(offer.delivery_fee_paisa),
    delivery_days_min: String(offer.delivery_days_min),
    delivery_days_max: String(offer.delivery_days_max),
    cod_available: offer.cod_available,
  };
}
