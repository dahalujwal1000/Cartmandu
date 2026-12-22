import { useLayoutEffect, useRef, type ReactNode } from "react";

type Props = {
  index: number;
  onIndex: (index: number) => void;
  /** Called while the row moves, first of all when a swipe begins. */
  onMove?: () => void;
  label: string;
  children: ReactNode;
};

/**
 * Photos side by side, one on screen at a time. The browser does the swiping (scroll snap), so the
 * row follows the finger and also works with a trackpad, a keyboard and a screen reader. This only
 * keeps `index` and the scroll position in step, whichever of the two moves first.
 *
 * Each child is one photo as wide as the row. Its button has tabIndex 0 when it is on screen.
 */
export function PhotoStrip({ index, onIndex, onMove, label, children }: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const scrolledTo = useRef(0);

  useLayoutEffect(() => {
    const row = strip.current;
    if (!row) return;
    if (scrolledTo.current !== index) {
      scrolledTo.current = index;
      row.scrollLeft = index * row.clientWidth;
    }
    // Focus must not stay behind on a photo that has left the screen.
    if (row.contains(document.activeElement))
      row.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  }, [index]);

  function handleScroll() {
    const row = strip.current;
    if (!row?.clientWidth) return;
    onMove?.();
    const at = Math.round(row.scrollLeft / row.clientWidth);
    if (at === scrolledTo.current) return;
    scrolledTo.current = at;
    onIndex(at);
  }

  return (
    <div
      ref={strip}
      role="group"
      aria-label={label}
      onScroll={handleScroll}
      className="flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
    >
      {children}
    </div>
  );
}
