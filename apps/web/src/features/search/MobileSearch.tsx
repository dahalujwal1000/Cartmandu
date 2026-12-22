import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";

import { Icon } from "../../components/icons";
import { useFocusReturn } from "../../hooks/useFocusReturn";
import { useLeaving } from "../../hooks/useLeaving";
import { SearchBox } from "./SearchBox";

/** Keep a history entry for the sheet so the phone's Back gesture and the arrow agree.
 * A selection replaces this entry, so Back from a result returns to the original page. */
export function MobileSearch({ iconOnly = false }: { iconOnly?: boolean }) {
  const { t } = useTranslation();
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const trigger = useRef<HTMLButtonElement>(null);
  const query = pathname === "/products" ? new URLSearchParams(search).get("q") : "";
  const buttonLabel = iconOnly
    ? t("search.label")
    : query
      ? t("search.label") + ", " + query
      : t("search.mobilePlaceholder");
  const open = state?.mobileSearch === true;
  const dialog = useRef<HTMLDialogElement>(null);
  const shown = useLeaving(open, dialog);

  useLayoutEffect(() => {
    const sheet = dialog.current;
    if (!open || !sheet) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (sheet.showModal) sheet.showModal();
    else sheet.open = true;
    sheet.querySelector("input")?.focus({ preventScroll: true });

    // iOS and Android can resize only the visual viewport when the keyboard appears.
    const viewport = window.visualViewport;
    function fit() {
      if (!sheet || !viewport) return;
      sheet.style.height = viewport.height + "px";
      sheet.style.top = viewport.offsetTop + "px";
    }
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    return () => {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      sheet.close?.();
      document.body.style.overflow = overflow;
    };
  }, [open]);

  useFocusReturn(open, dialog, trigger);

  function close() {
    if (open) navigate(-1); // a second tap while it leaves must not leave the page too
  }

  return (
    <div role="search" className={iconOnly ? "shrink-0" : "min-w-0 flex-1"}>
      <button
        type="button"
        ref={trigger}
        aria-label={buttonLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() =>
          navigate(
            { pathname, search, hash },
            {
              state: { ...state, mobileSearch: true },
              preventScrollReset: true,
              flushSync: true,
            },
          )
        }
        className={
          iconOnly
            ? "grid size-11 place-items-center rounded-full press-navy"
            : "flex h-11 w-full items-center gap-2 rounded-[10px] bg-white px-3 text-left text-base text-stone-600 focus-visible:outline-brass-300"
        }
      >
        <Icon name="search" className="size-[1.375rem]" />
        {!iconOnly && (
          <span className={query ? "truncate text-stone-900" : "truncate"}>
            {query || (
              <>
                <span className="min-[370px]:hidden">{t("search.submit")}</span>
                <span className="max-[370px]:hidden">{t("search.mobilePlaceholder")}</span>
              </>
            )}
          </span>
        )}
      </button>
      {shown && (
        <dialog
          ref={dialog}
          aria-label={t("search.label")}
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              close();
            }
          }}
          className="overlay fixed inset-x-0 top-0 bottom-auto m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-white text-stone-900 [--away-opacity:0] backdrop:bg-brand-900/40"
        >
          <SearchBox onBack={close} />
        </dialog>
      )}
    </div>
  );
}
