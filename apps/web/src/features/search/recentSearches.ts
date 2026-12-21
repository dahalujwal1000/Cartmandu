const KEY = "cartmandu.recentSearches";
const LIMIT = 5;

/** Only explicit search submissions are kept. Suggestions and unfinished text stay private. */
export function recentSearches(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((q): q is string => typeof q === "string" && !!q.trim()).slice(0, LIMIT);
  } catch {
    return [];
  }
}

export function rememberSearch(query: string) {
  const term = query.trim();
  if (!term) return;
  const others = recentSearches().filter((q) => q.toLowerCase() !== term.toLowerCase());
  try {
    localStorage.setItem(KEY, JSON.stringify([term, ...others].slice(0, LIMIT)));
  } catch {
    // Search still works when this browser blocks storage.
  }
}

export function forgetSearches() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Storage is optional.
  }
}
