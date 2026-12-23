import type { ReactNode } from "react";

/** A line about somebody's last day. It stands out when the day is near, or over. */
export function LastDay({ urgent, children }: { urgent: boolean; children: ReactNode }) {
  return urgent ? (
    <p className="w-fit rounded-lg bg-amber-50 px-3 py-1.5 text-sm font-semibold text-pretty text-amber-900">
      {children}
    </p>
  ) : (
    <p className="text-sm font-semibold text-pretty text-stone-800">{children}</p>
  );
}
