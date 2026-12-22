import { useTranslation } from "react-i18next";

import { optionText } from "../lib/options";

/** The size or other option of an item. Nothing for a product that comes in one kind only. */
export function OptionText({
  attributes,
  className,
}: {
  attributes: Record<string, unknown>;
  className?: string;
}) {
  const { t } = useTranslation();
  if (Object.keys(attributes).length === 0) return null;
  return <span className={className}>{optionText(attributes, t)}</span>;
}
