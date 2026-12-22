import { useTranslation } from "react-i18next";

import type { SellerOrder } from "../../api/client";
import { OptionText } from "../../components/OptionText";
import { formatNumber } from "../../lib/money";
import { ProductImage } from "../catalog/ProductImage";

/** What to pack: photo, name, option (size, colour) and how many. More than one is in bold.
 * Many products share one Nepali name ("जुत्ता"), so the exact English name stays beside it. */
export function OrderItems({ items }: { items: SellerOrder["items"] }) {
  const { i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <ul className="space-y-2 text-[0.95rem] text-stone-800">
      {items.map((item) => {
        const nepali = lang.startsWith("ne") && item.name_ne;
        return (
          <li key={item.id} className="flex items-center gap-3">
            <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-stone-100 ring-1 ring-stone-200/70 ring-inset">
              <ProductImage image={item.image} size="thumb" className="h-full w-full" />
            </span>
            <span className="min-w-0">
              <span lang={nepali ? "ne" : "en"}>{nepali || item.name_en}</span>{" "}
              <span
                className={`whitespace-nowrap ${item.quantity > 1 ? "font-bold text-stone-900" : "text-stone-600"}`}
              >
                × {formatNumber(item.quantity, lang)}
              </span>
              {nepali && (
                <span lang="en" className="block text-sm text-stone-600">
                  {item.name_en}
                </span>
              )}
              <OptionText
                attributes={item.variant_attributes}
                className="block text-sm font-semibold text-stone-900"
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
