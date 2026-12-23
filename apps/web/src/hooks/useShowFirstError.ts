import { useEffect } from "react";

import { showFirstError } from "../lib/showFirstError";

/** For every form at once. On a phone a wrong field can be far above the button, and then a tap
 * seemed to do nothing. */
export function useShowFirstError() {
  useEffect(() => {
    const onSubmit = (event: Event) => {
      if (event.target instanceof HTMLElement) showFirstError(event.target);
    };
    document.addEventListener("submit", onSubmit);
    return () => document.removeEventListener("submit", onSubmit);
  }, []);
}
