import { useEffect, type RefObject } from "react";

/**
 * Gives the focus back to `opener` when a pop-up closes, unless the page has put it elsewhere by
 * then. A normal effect, not a layout effect: while React commits, it moves the focus back into
 * the pop-up, which is still on the page while it leaves.
 */
export function useFocusReturn(
  open: boolean,
  popup: RefObject<Element>,
  opener: RefObject<HTMLElement>,
) {
  useEffect(() => {
    if (!open) return;
    const box = popup.current;
    const back = opener.current;
    return () => {
      const at = document.activeElement;
      if (at === document.body || box?.contains(at)) back?.focus({ preventScroll: true });
    };
  }, [open, popup, opener]);
}
