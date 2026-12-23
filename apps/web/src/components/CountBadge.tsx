import { useTranslation } from "react-i18next";

import { formatNumber } from "../lib/money";

const MOST = 99;

/** The number on an icon in the header; the link's own label says it in words. "99+" is written
 * smaller, or it would hide the icon. */
export function CountBadge({ count }: { count: number }) {
  const { i18n } = useTranslation();
  if (count <= 0) return null;
  const many = count > MOST;
  return (
    <span
      aria-hidden="true"
      className={`absolute top-0.5 right-0 min-w-[1.25rem] rounded-full bg-brass-300 text-center leading-5 font-bold text-brand-900 ring-2 ring-brand-900 ${many ? "px-0.5 text-[0.62rem]" : "px-1 text-[0.72rem]"}`}
    >
      {many ? `${MOST}+` : formatNumber(count, i18n.language)}
    </span>
  );
}
