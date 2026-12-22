import type { SellerListing } from "../../api/client";

/** A product's sizes stand next to each other in the list: they belong in one row together. */
export function byProduct(items: SellerListing[]): SellerListing[][] {
  const products: SellerListing[][] = [];
  for (const item of items) {
    const last = products.at(-1);
    if (last?.[0]!.product_slug === item.product_slug) last.push(item);
    else products.push([item]);
  }
  return products;
}
