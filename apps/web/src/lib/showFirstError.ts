import { moveTo } from "./moveTo";

/** Take the reader to the first field that a form marked as wrong, once it has marked them. */
export function showFirstError(form: HTMLElement) {
  requestAnimationFrame(() => {
    const field = form.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!field) return;
    const { top, bottom } = field.getBoundingClientRect();
    const covered = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
    if (top > covered && bottom < window.innerHeight) field.focus({ preventScroll: true });
    else moveTo(field, "center");
  });
}
