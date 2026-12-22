import { Icon } from "../../components/icons";
import { productName } from "../../lib/productName";
import { useQuery } from "@tanstack/react-query";
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

import {
  api,
  type ProductImage as Image,
  type SuggestResponse,
  toApiError,
} from "../../api/client";
import { formatNpr } from "../../lib/money";
import { rememberSearch } from "./recentSearches";
import { SearchStart } from "./SearchStart";
import { ProductImage } from "../catalog/ProductImage";
import { categoryName } from "../catalog/api";

export const SUGGEST_DELAY_MS = 200;
const MIN_CHARS = 2;

type Option =
  | { kind: "category"; key: string; label: string; href: string }
  | {
      kind: "product";
      key: string;
      label: string;
      href: string;
      detail: string;
      image: Image | null;
    };

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** One combobox for desktop and the full-screen mobile search dialog. */
export function SearchBox({ onBack }: { onBack?: () => void }) {
  const mobile = !!onBack;
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const urlQuery = location.pathname === "/products" ? (params.get("q") ?? "") : "";

  const [text, setText] = useState(urlQuery);
  const [open, setOpen] = useState(mobile);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const term = text.trim();
  const debounced = useDebounced(term, SUGGEST_DELAY_MS);
  // Never let a slow response for a previous term be selected for the current one.
  const ready = open && term.length >= MIN_CHARS && term === debounced;

  // Keep the box in step with the URL (back button, links to other searches).
  useEffect(() => {
    setText(urlQuery);
    setOpen(mobile);
    setActive(-1);
  }, [location.key, mobile, urlQuery]);

  const suggest = useQuery<SuggestResponse>({
    queryKey: ["suggest", debounced],
    enabled: ready,
    retry: false,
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
    ready && suggest.data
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
            image: p.image,
            href: `/products/${p.slug}`,
            detail: p.best_price_paisa != null ? formatNpr(p.best_price_paisa, i18n.language) : "",
          })),
        ]
      : [];
  const expanded = options.length > 0;
  const list = useRef<HTMLUListElement>(null);
  const results = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (mobile && results.current) results.current.scrollTop = 0;
  }, [mobile, term]);
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const panel = list.current;
    const viewport = window.visualViewport;
    if (mobile || !expanded || !panel || !viewport) return;

    // The keyboard can shrink the visible viewport without resizing the layout.
    function fit() {
      if (!panel || !viewport) return;
      const space = viewport.height + viewport.offsetTop - panel.getBoundingClientRect().top - 8;
      panel.style.setProperty("--suggestion-space", Math.max(0, space) + "px");
    }
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, [mobile, expanded]);

  useEffect(() => {
    if (expanded && active >= 0) {
      list.current?.children[active]?.scrollIntoView?.({ block: "nearest" });
    }
  }, [active, expanded]);

  function go(href: string) {
    field.current?.blur();
    setOpen(false);
    setActive(-1);
    navigate(href, { replace: mobile });
  }

  function search(query: string) {
    if (!query) return;
    if (mobile) rememberSearch(query);
    go(`/products?q=${encodeURIComponent(query)}`);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const choice = options[active];
    if (choice) return go(choice.href);
    search(term);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!expanded) return setOpen(true);
      event.preventDefault();
      // -1 means "the text box itself"; moving past either end wraps through it.
      const n = options.length;
      setActive((i) =>
        event.key === "ArrowDown" ? (i + 1 >= n ? -1 : i + 1) : i - 1 < -1 ? n - 1 : i - 1,
      );
    } else if (!mobile && event.key === "Escape") {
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
      ref={field}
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
      maxLength={200}
      placeholder={t(mobile ? "search.mobilePlaceholder" : "search.placeholder")}
      onChange={(e) => {
        setText(e.target.value);
        setOpen(true);
        setActive(-1);
      }}
      onFocus={() => setOpen(true)}
      onBlur={() => {
        if (!mobile) {
          setOpen(false);
          setActive(-1);
        }
      }}
      onKeyDown={onKeyDown}
      className={`border-0 text-stone-900 placeholder:text-stone-500 focus:outline-none ${className}`}
    />
  );

  const status = suggest.isError ? t("search.unavailable") : t("search.noSuggestions");
  return (
    <form
      role={mobile ? undefined : "search"}
      onSubmit={submit}
      className={mobile ? "mobile-search-form flex h-full flex-col" : "relative w-full min-w-0"}
    >
      <label htmlFor={`${listId}-input`} className="sr-only">
        {t("search.label")}
      </label>
      <div className={mobile ? "flex shrink-0 items-center gap-1 bg-brand-900 py-2 pr-3 pl-1" : ""}>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={t("search.back")}
            className="grid size-11 shrink-0 place-items-center rounded-full text-white press-navy focus-visible:outline-brass-300"
          >
            <Icon name="arrow" className="size-6 rotate-180" />
          </button>
        )}
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-[10px] bg-white pl-3 text-stone-600 focus-within:ring-2 focus-within:ring-brass-400">
          <Icon name="search" className="size-5" />
          {input("h-11 min-w-0 flex-1 bg-transparent text-base lg:text-[0.95rem]")}
          {mobile ? (
            text && (
              <button
                type="button"
                className="press grid size-11 place-items-center rounded-lg hover:bg-stone-100 active:bg-stone-200"
                aria-label={t("search.clearInput")}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setText("");
                  setActive(-1);
                  field.current?.focus();
                }}
              >
                <Icon name="cross" />
              </button>
            )
          ) : (
            <button
              type="submit"
              className="press relative mr-1 h-9 shrink-0 rounded-[7px] before:absolute before:-inset-1 bg-brand-700 px-5 text-[0.95rem] font-semibold text-white hover:bg-brand-800 active:bg-brand-900"
            >
              {t("search.submit")}
            </button>
          )}
        </div>
      </div>
      <div
        ref={results}
        className={
          mobile
            ? "min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
            : ""
        }
      >
        {mobile &&
          (!term ? (
            <SearchStart search={search} go={go} />
          ) : (
            <button
              type="submit"
              className="flex w-full items-center gap-3 border-b border-stone-200 px-4 py-3 text-left text-base font-semibold text-brand-700 hover:bg-stone-50"
            >
              <Icon name="search" />
              <span className="min-w-0 flex-1 truncate">{t("search.searchFor", { q: term })}</span>
              <Icon name="arrow" />
            </button>
          ))}
        {mobile && ready && !suggest.isPending && !expanded && (
          <p role="status" className="px-4 py-3 text-sm text-stone-600">
            {status}
          </p>
        )}
        {mobile && expanded && (
          <p className="px-4 pt-4 pb-1 text-sm font-semibold text-stone-600">
            {t(suggest.data?.categories.length ? "search.suggestions" : "search.suggestedProducts")}
          </p>
        )}
        <ul
          ref={list}
          id={`${listId}-list`}
          role="listbox"
          aria-label={t("search.suggestions")}
          hidden={!expanded}
          className={
            mobile
              ? "divide-y divide-stone-100"
              : "absolute top-full right-0 left-0 z-20 mt-2 max-h-[min(24rem,var(--suggestion-space,55dvh))] overflow-y-auto overscroll-contain rounded-xl bg-white py-1.5 text-stone-900 shadow-[0_12px_32px_-8px_rgb(20_20_51/0.35)]"
          }
        >
          {options.map((option, index) => (
            <li
              key={option.key}
              id={`${listId}-${option.key}`}
              role="option"
              aria-selected={index === active}
              // mousedown fires before the input's blur closes the list.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(option.href)}
              onMouseEnter={() => setActive(index)}
              className={`flex min-h-11 cursor-pointer items-center justify-between gap-x-3 px-4 py-2.5 text-[0.95rem] ${
                index === active ? "bg-brand-50 text-brand-900" : "text-stone-800"
              }`}
            >
              <div
                aria-hidden="true"
                className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-stone-100 text-stone-500"
              >
                {option.kind === "product" ? (
                  <ProductImage image={option.image} size="thumb" className="size-11" />
                ) : (
                  <Icon name="layers" />
                )}
              </div>
              <div className="flex min-w-0 flex-1 items-center justify-between gap-x-2 max-lg:flex-col max-lg:items-start">
                <span className="min-w-0 max-w-full leading-snug wrap-anywhere max-lg:line-clamp-2 lg:truncate">
                  {option.kind === "category" && (
                    <span className="mr-2 text-xs text-stone-500">{t("search.inCategory")}</span>
                  )}
                  {option.label}
                </span>
                {option.kind === "product" && option.detail && (
                  <span className="shrink-0 text-sm font-semibold text-stone-800">
                    {option.detail}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p className="sr-only" aria-live="polite">
        {expanded ? t("search.count", { count: options.length }) : ""}
      </p>
    </form>
  );
}
