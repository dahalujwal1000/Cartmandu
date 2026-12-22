import type { NewListingForm } from "./schemas";
import type { SizeDraft } from "./SizesField";

/** The sizes are apart: which rules the form has depends on whether there are any. */
export type NewListingDraft = NewListingForm & {
  /** null: as usual in the category. */
  sized: boolean | null;
  sizes: SizeDraft[];
};

export const EMPTY: NewListingDraft = {
  name_en: "",
  name_ne: "",
  brand: "",
  description: "",
  category: "",
  sku: "",
  mrp_paisa: "",
  price_paisa: "",
  stock: "",
  delivery_fee_paisa: "0",
  delivery_days_min: "2",
  delivery_days_max: "4",
  cod_available: true,
  sized: null,
  sizes: [],
};

/** The half-written form, kept in this browser tab only. Storage can be blocked: then no draft. */
export function readDraft(key: string): NewListingDraft | null {
  try {
    const saved = sessionStorage.getItem(key);
    return saved ? { ...EMPTY, ...(JSON.parse(saved) as Partial<NewListingDraft>) } : null;
  } catch {
    return null;
  }
}

export function writeDraft(key: string, form: NewListingDraft) {
  try {
    const started = JSON.stringify(form) !== JSON.stringify(EMPTY);
    if (started) sessionStorage.setItem(key, JSON.stringify(form));
    else sessionStorage.removeItem(key);
  } catch {
    // Private windows can refuse storage; the form itself still works.
  }
}
