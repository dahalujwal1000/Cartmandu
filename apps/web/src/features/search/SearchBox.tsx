import { productName } from "../../lib/productName";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type FormEvent, type KeyboardEvent, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

import { api, type SuggestResponse, toApiError } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { categoryName } from "../catalog/api";

export const SUGGEST_DELAY_MS = 200;
const MIN_CHARS = 2;

type Option =
  | { kind: "category"; key: string; label: string; href: string }
  | { kind: "product"; key: string; label: string; href: string; detail: string };

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Product search with autosuggest, following the WAI-ARIA combobox pattern. Both variants
 *  sit on the indigo shell: "header" is the compact bar, "hero" the large home-page field. */
export function SearchBox({ variant = "header" }: { variant?: "header" | "hero" }) {
  const hero = variant === "hero";
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const urlQuery = location.pathname === "/products" ? (params.get("q") ?? "") : "";

  const [text, setText] = useState(urlQuery);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const debounced = useDebounced(text.trim(), SUGGEST_DELAY_MS);

  // Keep the box in step with the URL (back button, links to other searches).
  useEffect(() => setText(urlQuery), [urlQuery]);
  useEffect(() => setOpen(false), [location.key]);

  const suggest = useQuery<SuggestResponse>({
    queryKey: ["suggest", debounced],
    enabled: open && debounced.length >= MIN_CHARS,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/search/suggest", {
        params: { query: { q: debounced } },
        signal,
      });
      if (error || !data) throw toApiError(error, response.status);
      return data;
    },
  });

  const options: Option[] =
    open && debounced.length >= MIN_CHARS && suggest.data
      ? [
          ...suggest.data.categories.map((c) => ({
            kind: "category" as const,
            key: `c-${c.slug}`,
            label: categoryName(c, i18n.language),
            href: `/products?category=${c.slug}`,
          })),
          ...suggest.data.products.map((p) => ({
            kind: "product" as const,
            key: `p-${p.slug}`,
            label: productName(p, i18n.language),
            href: `/products/${p.slug}`,
            detail: p.best_price_paisa != null ? formatNpr(p.best_price_paisa, i18n.language) : "",
          })),
        ]
      : [];
  const expanded = options.length > 0;

  function go(href: string) {
    setOpen(false);
    setActive(-1);
    navigate(href);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const choice = options[active];
    if (choice) return go(choice.href);
    const q = text.trim();
    if (q) go(`/products?q=${encodeURIComponent(q)}`);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!expanded) return setOpen(true);
      event.preventDefault();
      // -1 means "the text box itself"; moving past either end wraps through it.
      const n = options.length;
      setActive((i) =>
        event.key === "ArrowDown" ? (i + 1 >= n ? -1 : i + 1) : i - 1 < -1 ? n - 1 : i - 1,
      );
    } else if (event.key === "Escape") {
      if (expanded) {
        event.preventDefault();
        setOpen(false);
        setActive(-1);
      } else {
        setText("");
      }
    }
  }

  const activeOption = active >= 0 ? options[active] : undefined;

  const input = (className: string) => (
    <input
      id={`${listId}-input`}
      type="search"
      role="combobox"
      aria-expanded={expanded}
      aria-controls={`${listId}-list`}
      aria-autocomplete="list"
      aria-activedescendant={activeOption ? `${listId}-${activeOption.key}` : undefined}
      autoComplete="off"
      enterKeyHint="search"
      value={text}
      // The hero's button already says "Search", so its placeholder goes straight to examples.
      placeholder={t(hero ? "search.heroPlaceholder" : "search.placeholder")}
      onChange={(e) => {
        setText(e.target.value);
        setOpen(true);
        setActive(-1);
      }}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={onKeyDown}
      className={`border-0 text-stone-900 placeholder:text-stone-500 focus:outline-none ${className}`}
    />
  );

  return (
    <form role="search" onSubmit={submit} className="relative w-full min-w-0">
      <label htmlFor={`${listId}-input`} className="sr-only">
        {t("search.label")}
      </label>
      {hero ? (
        // The white bar is the field: icon, input and a labelled button share one pill.
        <div className="flex items-center gap-2 rounded-full bg-white py-1.5 pr-1.5 pl-5 shadow-[0_1px_2px_rgb(0_0_0/0.2)] focus-within:ring-[3px] focus-within:ring-brass-300">
          <svg
            viewBox="0 0 20 20"
            className="hidden h-5 w-5 shrink-0 text-stone-500 sm:block"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="9" cy="9" r="6" />
            <path d="m14 14 4 4" strokeLinecap="round" />
          </svg>
          {input("h-12 min-w-0 flex-1 bg-transparent text-base sm:text-lg")}
          <button
            type="submit"
            className="h-12 shrink-0 rounded-full bg-brand-700 px-5 text-[0.95rem] font-semibold text-white hover:bg-brand-800 sm:px-7 sm:text-base"
          >
            {t("search.submit")}
          </button>
        </div>
      ) : (
        // DESIGN.md 3.2: a white bar, the icon, the field and a labelled navy button.
        <div className="flex items-center gap-2 rounded-[10px] bg-white py-1 pr-1 pl-3 focus-within:ring-[3px] focus-within:ring-brass-400">
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5 shrink-0 text-stone-600"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>
          {input("h-10 min-w-0 flex-1 bg-transparent text-[0.95rem]")}
          <button
            type="submit"
            className="h-10 shrink-0 rounded-lg bg-brand-700 px-4 text-[0.95rem] font-semibold text-white hover:bg-brand-800"
          >
            {t("search.submit")}
          </button>
        </div>
      )}
      <ul
        id={`${listId}-list`}
        role="listbox"
        aria-label={t("search.suggestions")}
        hidden={!expanded}
        className="absolute top-full right-0 left-0 z-20 mt-2 max-h-96 overflow-y-auto rounded-xl bg-white py-1.5 text-stone-900 shadow-[0_12px_32px_-8px_rgb(20_20_51/0.35)]"
      >
        {options.map((option, index) => (
          <li
            key={option.key}
            id={`${listId}-${option.key}`}
            role="option"
            aria-selected={index === active}
            // mousedown fires before the input's blur closes the list.
            onMouseDown={(e) => {
              e.preventDefault();
              go(option.href);
            }}
            onMouseEnter={() => setActive(index)}
            className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-2 text-[0.95rem] ${
              index === active ? "bg-brand-50 text-brand-900" : "text-stone-800"
            }`}
          >
            <span className="truncate">
              {option.kind === "category" && (
                <span className="mr-2 text-xs text-stone-500">{t("search.inCategory")}</span>
              )}
              {option.label}
            </span>
            {option.kind === "product" && option.detail && (
              <span className="shrink-0 text-xs font-medium text-stone-600">{option.detail}</span>
            )}
          </li>
        ))}
      </ul>
      <p className="sr-only" aria-live="polite">
        {expanded ? t("search.count", { count: options.length }) : ""}
      </p>
    </form>
  );
}
