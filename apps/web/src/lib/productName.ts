type Named = { name_en: string; name_ne?: string | null };

/** Fewer words than this say what kind of product it is ("जुत्ता"), not which one. */
const WORDS_IN_A_NAME = 3;

/** A full Nepali name stands alone. A kind of product gets the English name, with the model. */
export function productName(product: Named, language: string) {
  const local = product.name_ne?.trim();
  if (!language.startsWith("ne") || !local) return product.name_en;
  if (local.includes(product.name_en)) return local;
  const words = local.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
  return words.length >= WORDS_IN_A_NAME ? local : `${local} · ${product.name_en}`;
}
