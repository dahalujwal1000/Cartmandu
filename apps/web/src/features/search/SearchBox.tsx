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

/** Header search with autosuggest, following the WAI-ARIA combobox pattern. */
export function SearchBox() {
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
            label: p.name_en,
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

  return (
    <form role="search" onSubmit={submit} className="relative w-full sm:max-w-md">
      <label htmlFor={`${listId}-input`} className="sr-only">
        {t("search.label")}
      </label>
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
        placeholder={t("search.placeholder")}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className="w-full rounded-full border border-stone-300 bg-stone-50 py-2 pl-4 pr-10 text-sm placeholder:text-stone-500 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
      />
      <button
        type="submit"
        aria-label={t("search.submit")}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-stone-500 hover:text-brand-700"
      >
        <svg
          viewBox="0 0 20 20"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <circle cx="9" cy="9" r="6" />
          <path d="m14 14 4 4" strokeLinecap="round" />
        </svg>
      </button>
      <ul
        id={`${listId}-list`}
        role="listbox"
        aria-label={t("search.suggestions")}
        hidden={!expanded}
        className="absolute left-0 right-0 top-full z-20 mt-1 max-h-96 overflow-y-auto rounded-lg border border-stone-200 bg-white py-1 shadow-lg"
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
            className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-2 text-sm ${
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
