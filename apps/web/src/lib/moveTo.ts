/**
 * Take the reader to an element: it comes into view and gets the focus, for keyboards and screen
 * readers. The page glides there, unless the device asks for less motion.
 */
export function moveTo(element: HTMLElement | null, block: ScrollLogicalPosition) {
  if (!element) return;
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView?.({ behavior: still ? "auto" : "smooth", block });
  element.focus({ preventScroll: true });
}
