/** Many catalogue translations are category words. Keep the exact model alongside them. */
export function productName(
  product: { name_en: string; name_ne?: string | null },
  language: string,
) {
  const local = product.name_ne?.trim();
  if (!language.startsWith("ne") || !local || local === product.name_en) return product.name_en;
  return local.includes(product.name_en) ? local : `${local} · ${product.name_en}`;
}
