import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "./icons";

export function Drawer({
  title,
  close,
  children,
  centered = false,
  menu = false,
  busy = false,
  footer,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  centered?: boolean;
  menu?: boolean;
  busy?: boolean;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const { t } = useTranslation();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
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
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, []);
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
          ? "fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white text-stone-900 shadow-xl backdrop:bg-brand-900/50"
          : `fixed inset-y-0 m-0 h-dvh max-h-none w-full overflow-y-auto overscroll-contain bg-white text-stone-900 shadow-xl backdrop:bg-brand-900/40 motion-safe:open:animate-[drawer-in_180ms_ease-out] ${menu ? "mr-auto max-w-[min(21rem,91vw)] [--entry:-100%]" : "ml-auto max-w-xl [--entry:100%]"}`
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
