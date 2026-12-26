import { useTranslation } from "react-i18next";

import { formatNumber } from "../lib/money";

const MOST = 99;

/** What the badge stands on: the navy header, or the white bar with the tabs. */
const GROUND = {
  navy: "bg-brass-300 text-brand-900 ring-brand-900",
  white: "bg-brand-700 text-white ring-white",
};

type Props = { count: number; on?: keyof typeof GROUND };

/** The number on an icon in the header or a tab; the link's own label says it in words. */
export function CountBadge({ count, on = "navy" }: Props) {
  const { i18n } = useTranslation();
  if (count <= 0) return null;
  const many = count > MOST;
  return (
    <span
      aria-hidden="true"
      className={`absolute min-w-[1.25rem] rounded-full text-center text-xs leading-5 font-bold ring-2 ${GROUND[on]} ${on === "navy" ? "top-0.5 right-0" : "-top-2 left-3"} ${many ? "px-0.5" : "px-1"}`}
    >
      {many ? `${MOST}+` : formatNumber(count, i18n.language)}
    </span>
  );
}
