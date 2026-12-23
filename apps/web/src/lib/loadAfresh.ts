const KEY = "cartmandu.loadedAfresh";
const A_MINUTE_MS = 60_000;

/** A new release replaces the files of the one before it. A tab that was open meanwhile and needs
 * one of them loads the page again, with the new code. Not twice in a minute and not without a
 * connection: then it returns false, and the visitor is told instead. */
export function loadAfresh(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY));
    if (!navigator.onLine || Date.now() - last < A_MINUTE_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false; // without storage it could go on for ever
  }
  window.location.reload();
  return true;
}
