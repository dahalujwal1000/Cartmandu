import { useId, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";

import { Icon } from "./icons";

type Props = {
  title: string;
  onClose: () => void;
  /** "alert" when something went wrong, else a polite "status". */
  role: "status" | "alert";
  boxRef?: Ref<HTMLDivElement>;
  action?: ReactNode;
  children?: ReactNode;
};

/** What a button inside the navy bar looks like. */
export const NOTICE_ACTION =
  "inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 font-semibold underline press-navy focus-visible:outline-brass-300 disabled:opacity-60";

/**
 * A navy bar above whatever is fixed to the bottom of the screen, so it shows wherever the shopper
 * had scrolled to. There is no timer: it stays until it is closed or the shopper leaves the page.
 */
export function FloatingNotice({ title, onClose, role, boxRef, action, children }: Props) {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <div
      ref={boxRef}
      role={role}
      tabIndex={-1}
      aria-labelledby={titleId}
      className="fixed inset-x-4 bottom-[calc(1rem+var(--covered,0px))] z-30 mx-auto flex max-w-md items-center gap-1 rounded-xl bg-brand-900 py-1 pr-1 pl-4 text-white shadow-[var(--shadow-float)] motion-safe:animate-pop-in md:bottom-[calc(1.5rem+var(--covered,0px))]"
    >
      <div className="min-w-0 flex-1 py-1.5">
        <p id={titleId} className="font-semibold">
          {title}
        </p>
        {children}
      </div>
      {action}
      <button
        type="button"
        onClick={onClose}
        aria-label={t("common.close")}
        className="grid size-11 shrink-0 place-items-center rounded-lg text-brand-100 press-navy hover:text-white focus-visible:outline-brass-300"
      >
        <Icon name="cross" />
      </button>
    </div>
  );
}
