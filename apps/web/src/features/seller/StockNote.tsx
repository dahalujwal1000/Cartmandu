import { useTranslation } from "react-i18next";

/** "8 in stock", "Only 3 left" or "Out of stock"; the last two are what a seller acts on. */
export function StockNote({ stock, low }: { stock: number; low: boolean }) {
  const { t } = useTranslation();
  if (stock === 0) {
    return (
      <span className="font-semibold whitespace-nowrap text-red-700">
        {t("seller.products.outOfStock")}
      </span>
    );
  }
  if (low) {
    return (
      <span className="font-semibold whitespace-nowrap text-stone-900">
        {t("seller.products.lowStock", { count: stock })}
      </span>
    );
  }
  return (
    <span className="whitespace-nowrap text-stone-600">
      {t("seller.products.inStock", { count: stock })}
    </span>
  );
}
