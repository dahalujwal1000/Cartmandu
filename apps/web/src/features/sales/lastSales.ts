import type { CurrentSaleOut } from "../../api/client";

/**
 * The sales this browser was last told about. Until today's answer arrives they hold the place of
 * the festival's decorations and of the links to its sale, so the page does not move down when it
 * does. Nothing here decides a price: those always come from the API.
 */
const KEY = "cartmandu.sales";

function isSale(value: unknown): value is CurrentSaleOut {
  const sale = value as Partial<CurrentSaleOut> | null;
  return (
    typeof sale?.slug === "string" &&
    typeof sale.name_en === "string" &&
    typeof sale.ends_at === "string"
  );
}

/** The remembered sales that have not ended since. */
export function lastSales(): CurrentSaleOut[] | undefined {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!Array.isArray(saved)) return undefined;
    return saved.filter(isSale).filter((sale) => Date.parse(sale.ends_at) > Date.now());
  } catch {
    // Storage blocked or unreadable: the page simply waits for the answer.
    return undefined;
  }
}

export function rememberSales(sales: CurrentSaleOut[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(sales));
  } catch {
    // Storage full or blocked: the next visit waits for the answer.
  }
}
