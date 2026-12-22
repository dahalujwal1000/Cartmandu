import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFocusReturn } from "../hooks/useFocusReturn";
import { useLeaving } from "../hooks/useLeaving";
import { Icon } from "./icons";

/** Give it `open`, instead of leaving it out of the page, to let it leave the way it came. */
export function Drawer({
  open = true,
  title,
  close,
  children,
  centered = false,
  menu = false,
  busy = false,
  footer,
}: {
  open?: boolean;
  title: string;
  close: () => void;
  children: ReactNode;
  centered?: boolean;
  menu?: boolean;
  busy?: boolean;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const id = useId();
  const { t } = useTranslation();
  const shown = useLeaving(open, ref);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const before = document.activeElement;
    opener.current = before instanceof HTMLElement ? before : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (dialog.showModal) dialog.showModal();
    else {
      dialog.open = true;
      dialog.querySelector("button")?.focus({ preventScroll: true });
    }
    return () => {
      dialog.close?.();
      document.body.style.overflow = overflow;
    };
  }, [open]);
  useFocusReturn(open, ref, opener);
  if (!shown) return null;
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          if (!busy) close();
        }
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) close();
      }}
      className={
        centered
          ? "overlay fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white text-stone-900 shadow-xl [--away-opacity:0] [--away:scale(0.97)] backdrop:bg-brand-900/50"
          : `overlay fixed inset-y-0 m-0 h-dvh max-h-none w-full overflow-y-auto overscroll-contain bg-white text-stone-900 shadow-xl backdrop:bg-brand-900/40 ${menu ? "mr-auto max-w-[min(21rem,91vw)] [--away:translateX(-100%)]" : "ml-auto max-w-xl [--away:translateX(100%)]"}`
      }
    >
      <div className={footer ? "flex min-h-full flex-col" : "min-h-full"}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-stone-200 bg-white py-2 pl-5 pr-3">
          <h2 id={id} className="panel-title wrap-anywhere">
            {title}
          </h2>
          <button
            type="button"
            disabled={busy}
            aria-label={t("admin.ui.close")}
            onClick={close}
            className="btn-ghost size-11 p-0"
          >
            <Icon name="cross" />
          </button>
        </div>
        {children}
        {footer && (
          <div className="sticky bottom-0 mt-auto border-t border-stone-200 bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}
