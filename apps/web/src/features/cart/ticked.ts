import type { Cart, CartItem } from "../../api/client";

/** The lines that checkout will order: those not unticked in the cart. */
export function tickedItems(cart: Cart): CartItem[] {
  return cart.groups.flatMap((g) => g.items).filter((i) => i.selected !== false);
}

/** How many pieces checkout will order. */
export function tickedCount(cart: Cart): number {
  return tickedItems(cart).reduce((sum, i) => sum + i.quantity, 0);
}
