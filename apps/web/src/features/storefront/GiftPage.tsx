import { useEffect, useId, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";

import { EmptyState } from "../../components/EmptyState";
import { Box, Loading } from "../../components/Skeletons";
import { usePageSize } from "../../hooks/useColumns";
import { usePageTitle } from "../../hooks/usePageTitle";
import { formatDay, kathmanduIsoDay } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { CardGrid } from "../catalog/CardGrid";
import { ProductCard } from "../catalog/ProductCard";
import { SkeletonCards } from "../catalog/SkeletonCards";
import { useDeliveryDistrict } from "../checkout/api";
import { DistrictSelect } from "../checkout/DistrictSelect";
import { themes } from "../sales/FestivalArt";
import {
  arriveBy,
  festivalAt,
  festivalFor,
  festivalsAhead,
  giftsPath,
  nextLooks,
  type FestivalTheme,
} from "../sales/festivalCalendar";
import { FestivalMotion } from "../sales/FestivalMotion";
import { useFestivalPage } from "../sales/festivalSkin";
import { festivalWhen } from "../sales/festivalText";
import { useGiftFestival, useShopFestival } from "../sales/shopLook";
import {
  FIRST_DISTRICT,
  GIFTS,
  giftNote,
  PEOPLE,
  useFestivalGifts,
  type GiftQuery,
} from "./festivalGifts";
import { NotFoundPage } from "./NotFoundPage";

const PAISA = 100;
const MAX_RUPEES = 1_000_000;

/** /gifts: the festival the shop wears, or the next one. */
export function GiftsNowPage() {
  const worn = useGiftFestival();
  const theme = worn?.theme ?? nextLooks(kathmanduIsoDay(new Date()), 1)[0]?.festival.theme;
  return <Navigate replace to={theme ? giftsPath(theme) : "/products"} />;
}

/** /gifts/dashain: one festival's gifts, by person and budget (ADR 0048). */
export function GiftPage() {
  const theme = festivalAt(useParams().festival ?? "");
  return theme ? <Gifts key={theme} theme={theme} /> : <NotFoundPage />;
}

/** Who the gift is for and the budget are in the address (?for=her&max=1000), to share them. */
function useGiftFilters() {
  const [search, setSearch] = useSearchParams();
  const who = PEOPLE.find((person) => person === search.get("for"));
  const rupees = Number(search.get("max"));
  const valid = Number.isInteger(rupees) && rupees > 0 && rupees <= MAX_RUPEES;
  function set(name: "for" | "max", value: string | undefined) {
    const next = new URLSearchParams(search);
    if (value) next.set(name, value);
    else next.delete(name);
    setSearch(next, { replace: true });
  }
  return {
    who,
    maxPaisa: valid ? rupees * PAISA : undefined,
    set,
    clear: () => setSearch({}, { replace: true }),
  };
}

function Gifts({ theme }: { theme: FestivalTheme }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const today = kathmanduIsoDay(new Date());
  const shop = useShopFestival();
  // Dressed for its own festival; the moving layer only when the whole shop has it on.
  useFestivalPage(theme, shop?.theme === theme && shop.full);
  const festival = festivalFor(theme, today)!; // A festival chosen by name is always there.
  const name = t(`festival.names.${theme}`);
  const title = t("festival.gifts.name", { festival: name });
  usePageTitle(title);

  const { who, maxPaisa, set, clear } = useGiftFilters();
  const [chosen, setChosen] = useDeliveryDistrict();
  const limit = usePageSize(GIFTS, "page");
  const query: GiftQuery = { theme, district: chosen || FIRST_DISTRICT, who, maxPaisa, limit };
  // First what can be there in time. When that is nothing at all: every gift, with its own day.
  const by = festival.date && arriveBy(festival.date);
  const possible = !!by && by >= today;
  const inTime = useFestivalGifts({ ...query, by }, { enabled: possible });
  const found = inTime.data?.pages[0];
  // With a person chosen, `people` still names everybody there is a gift for.
  const nothingInTime = !maxPaisa && found?.total === 0 && !found.people.length;
  const late = !!by && (!possible || nothingInTime);
  const anyTime = useFestivalGifts(query, { enabled: !by || late });
  const gifts = by && !late ? inTime : anyTime;

  const first = gifts.data?.pages[0];
  const items = [
    ...new Map(
      gifts.data?.pages.flatMap((page) => page.items).map((gift) => [gift.product.id, gift]),
    ).values(),
  ];
  const people = PEOPLE.filter((person) => person === who || first?.people.includes(person));
  const budgets = [...new Set([...(first?.budgets ?? []), ...(maxPaisa ? [maxPaisa] : [])])];
  budgets.sort((a, b) => a - b);
  const needed = festival.date?.needed ? "tika" : undefined;
  const dates = { festival: name, district: first?.district ?? query.district };

  return (
    <div className="space-y-4 sm:space-y-7">
      <header
        style={{ backgroundColor: themes[theme] }}
        className="festival-scene flex min-h-24 items-center rounded-2xl px-4 py-3 text-white sm:min-h-44 sm:px-8 sm:py-4"
      >
        <FestivalMotion theme={theme} />
        <div className="festival-copy min-w-0 space-y-1 sm:space-y-2">
          <h1 className="font-display text-2xl font-bold text-balance sm:text-4xl">{title}</h1>
          <p className="text-brand-100">{festivalWhen(festival, today, t, lang)}</p>
        </div>
      </header>

      {by && (
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 sm:gap-y-3">
          <div aria-live="polite" className="max-w-[60ch] min-w-0 flex-1 basis-80 space-y-1">
            {late && <h2 className="text-xl font-bold">{t("festival.gifts.late")}</h2>}
            <p className="text-pretty text-stone-700 max-sm:text-sm">
              {late
                ? t("festival.gifts.lateHint", { context: needed, ...dates })
                : t("festival.shelf.by", { context: needed, ...dates, date: formatDay(by, lang) })}
            </p>
          </div>
          <DistrictField value={query.district} onChange={setChosen} />
        </div>
      )}

      {gifts.isPending ? (
        <Loading className="space-y-4 sm:space-y-7">
          <Box className="h-11 rounded-xl sm:h-20" />
          <SkeletonCards count={GIFTS} />
        </Loading>
      ) : gifts.isError ? (
        <div role="alert" className="surface flex flex-wrap items-center gap-3 p-5 text-stone-700">
          {t("home.loadError")}
          <button type="button" onClick={() => void gifts.refetch()} className="btn-secondary">
            {t("catalog.retry")}
          </button>
        </div>
      ) : (
        <>
          {people.length + budgets.length > 0 && (
            <FilterRow>
              <Chips label={t("festival.gifts.who")}>
                {people.map((person) => (
                  <Chip
                    key={person}
                    on={person === who}
                    onClick={() => set("for", person === who ? undefined : person)}
                  >
                    {t(`festival.gifts.people.${person}`)}
                  </Chip>
                ))}
              </Chips>
              <Chips label={t("festival.gifts.budget")}>
                {budgets.map((paisa) => (
                  <Chip
                    key={paisa}
                    on={paisa === maxPaisa}
                    onClick={() =>
                      set("max", paisa === maxPaisa ? undefined : String(paisa / PAISA))
                    }
                  >
                    {t("festival.gifts.upTo", { price: formatNpr(paisa, lang) })}
                  </Chip>
                ))}
              </Chips>
            </FilterRow>
          )}
          {items.length > 0 ? (
            <div className="space-y-2 sm:space-y-4">
              <p role="status" className="text-sm text-stone-600">
                {t("festival.gifts.count", {
                  count: first?.total ?? 0,
                  n: formatNumber(first?.total ?? 0, lang),
                })}
              </p>
              <CardGrid
                aria-label={t("festival.gifts.list")}
                aria-busy={gifts.isPlaceholderData}
                className="aria-busy:opacity-60"
              >
                {items.map((gift) => (
                  <ProductCard
                    key={gift.product.id}
                    product={gift.product}
                    offerId={gift.offer_id}
                    note={giftNote(gift, today, t, lang, late)}
                  />
                ))}
              </CardGrid>
              {gifts.hasNextPage && (
                <div className="pt-4 text-center">
                  <button
                    type="button"
                    onClick={() => void gifts.fetchNextPage()}
                    disabled={gifts.isFetchingNextPage}
                    className="btn-secondary px-6"
                  >
                    {gifts.isFetchingNextPage ? t("common.loading") : t("catalog.loadMore")}
                  </button>
                </div>
              )}
            </div>
          ) : who || maxPaisa ? (
            <div role="status" className="surface space-y-4 p-6 text-center">
              <p>{t("festival.gifts.none")}</p>
              <button type="button" onClick={clear} className="btn-secondary">
                {t("festival.gifts.clear")}
              </button>
            </div>
          ) : (
            <EmptyState
              title={t("festival.gifts.empty")}
              action={{ to: "/products", label: t("home.hero.start") }}
            />
          )}
        </>
      )}
      <NearFestivals except={theme} today={today} />
    </div>
  );
}

function DistrictField({ value, onChange }: { value: string; onChange: (d: string) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="flex items-center gap-2 text-sm max-sm:w-full">
      <label htmlFor={id} className="font-medium text-stone-800">
        {t("delivery.deliverTo")}
      </label>
      <DistrictSelect
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("delivery.chooseDistrict")}
        className="field min-h-11 w-48 min-w-0 text-sm max-sm:flex-1"
      />
    </div>
  );
}

/** People and budgets: beside each other on a computer, one row to swipe on a phone. A shared
 * address can have a budget on that stands outside the screen: the row starts there. */
function FilterRow({ children }: { children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = row.current;
    const on = [...(box?.querySelectorAll<HTMLElement>("[aria-pressed=true]") ?? [])].at(-1);
    if (!box || !on || on.offsetLeft + on.offsetWidth <= box.clientWidth) return;
    box.scrollLeft = on.offsetLeft - 16;
  }, []);
  return (
    <div ref={row} className="chip-row sm:gap-x-10 sm:gap-y-4">
      {children}
    </div>
  );
}

function Chips({ label, children }: { label: string; children: ReactNode[] }) {
  const id = useId();
  if (!children.length) return null;
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="max-sm:not-first:border-l max-sm:not-first:border-stone-300 max-sm:not-first:pl-2 sm:space-y-2"
    >
      <p id={id} className="text-sm font-semibold text-stone-900 max-sm:sr-only">
        {label}
      </p>
      <div className="flex gap-2 sm:flex-wrap">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="press min-h-11 rounded-lg border border-control bg-white px-4 text-sm font-medium text-stone-900 hover:bg-stone-100 aria-pressed:border-brand-700 aria-pressed:bg-brand-700 aria-pressed:text-white"
    >
      {children}
    </button>
  );
}

function NearFestivals({ except, today }: { except: FestivalTheme; today: string }) {
  const { t } = useTranslation();
  const others = festivalsAhead(today).filter((f) => f.theme !== except);
  if (!others.length) return null;
  return (
    <nav
      aria-labelledby="near-festivals"
      className="flex flex-wrap items-baseline gap-x-6 gap-y-1 border-t border-stone-200 pt-4"
    >
      <h2 id="near-festivals" className="font-semibold text-stone-900">
        {t("festival.gifts.near")}
      </h2>
      {others.map(({ theme }) => (
        <Link
          key={theme}
          to={giftsPath(theme)}
          className="inline-flex min-h-11 items-center font-semibold text-brand-700 hover:underline"
        >
          {t("festival.gifts.name", { festival: t(`festival.names.${theme}`) })}
        </Link>
      ))}
    </nav>
  );
}
