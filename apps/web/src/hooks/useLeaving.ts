import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * Whether a pop-up is still on the page. After `open` turns false it stays until the motion this
 * started is over, so it can leave the way it came (styles/overlays.css). Where nothing moves
 * (reduced motion, older browsers) it goes at once.
 */
export function useLeaving(open: boolean, popup: RefObject<Element>): boolean {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);

  useLayoutEffect(() => {
    if (open || !shown) return;
    const motions = popup.current?.getAnimations?.() ?? [];
    if (motions.length === 0) {
      setShown(false);
      return;
    }
    let reopened = false;
    void Promise.allSettled(motions.map((motion) => motion.finished)).then(() => {
      if (!reopened) setShown(false);
    });
    return () => {
      reopened = true;
    };
  }, [open, shown, popup]);

  return shown;
}
