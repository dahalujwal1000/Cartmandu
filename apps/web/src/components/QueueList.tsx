import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { formatNumber } from "../lib/money";
import { Icon } from "./icons";

type Queue = { label: string; to: string; count: number; urgent?: boolean };

export function QueueList({ rows }: { rows: Queue[] }) {
  const { t, i18n } = useTranslation();
  return (
    <ul className="mt-3 divide-y divide-stone-100 border-t border-stone-100">
      {rows.map(({ label, to, count, urgent = count > 0 }) => (
        <li key={to}>
          <Link
            to={to}
            className={`flex min-h-12 items-center gap-3 px-4 py-2 text-[0.95rem] hover:bg-stone-50 sm:px-5 ${urgent ? "font-semibold text-brand-800" : "text-stone-600"}`}
          >
            <span className="flex-1">{t(label)}</span>
            <span className={`money ${urgent ? "text-xl" : "font-medium"}`}>
              {formatNumber(count, i18n.language)}
            </span>
            <Icon name="chevron" className="size-4 shrink-0 text-stone-500" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
