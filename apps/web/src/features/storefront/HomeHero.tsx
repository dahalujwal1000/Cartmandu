import { type CSSProperties, type ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { CurrentSaleOut, ProductSummary } from "../../api/client";
import { BuyerProtection } from "../../components/BuyerProtection";
import { Icon } from "../../components/icons";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { kathmanduIsoDay } from "../../lib/dates";
import { useCategories, useDeals, useProducts } from "../catalog/api";
import { saleName, useRunningSale } from "../sales/api";
import { Countdown } from "../sales/Countdown";
import { FestivalArt, themes } from "../sales/FestivalArt";
import type { FestivalTheme, ShopFestival } from "../sales/festivalCalendar";
import { FestivalMotion } from "../sales/FestivalMotion";
import { festivalOf } from "../sales/festivalSkin";
import { festivalWhen } from "../sales/festivalText";
import { SHELF_ID, type Shelf } from "./FestivalShelf";
import { HeroCarousel, type Slide } from "./HeroCarousel";
import { HeroShowcase, SaleShowcase, type HeroItem } from "./HeroShowcase";
import "./showcase.css";

/** The grounds of the collections: navy and its two quiet neighbours, never two alike in a row. */
const NAVY = "var(--color-brand-800)";
const NIGHT_BLUE = "var(--color-night-blue)";
const NIGHT_PLUM = "var(--color-night-plum)";

export const CRAFTS = "nepali-handicrafts";
const FEATURED = [
  "local-artisan-lokta-paper-notebook-handmade",
  "local-artisan-handmade-tibetan-singing-bowl-5-inch",
  "local-artisan-felt-ball-coaster-set-of-6",
];
const CTA =
  "press inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-lg bg-brass-400 px-3 py-2 text-center text-sm font-semibold text-brand-900 hover:bg-brass-300 active:bg-brass-200 sm:px-[18px] sm:text-base";

function heroStyle(color: string): CSSProperties {
  return { "--hero-ground": color } as CSSProperties;
}

function ordered(items: ProductSummary[], slugs: string[]): HeroItem[] {
  const featured = slugs.flatMap((slug) => items.filter((p) => p.slug === slug));
  return [...featured, ...items.filter((p) => !slugs.includes(p.slug))].map((product) => ({
    product,
  }));
}

/** The banner and the deals row show the same deals, so they share one request. */
export const HOME_DEALS = 18;

function useCollection(category: string, enabled: boolean) {
  const products = useProducts({ category, sort: "rating" }, 8, enabled);
  return enabled ? (products.data?.pages[0]?.items.filter((p) => p.in_stock) ?? []) : [];
}

/** The home page's banner. A running sale leads, or without one the greeting of the festival the
 * shop wears, the first of `festivals`; the collections follow. `shelf`: its gifts further down. */
export function HomeHero({ festivals, shelf }: { festivals: ShopFestival[]; shelf?: Shelf }) {
  const [festival, ...alsoToday] = festivals;
  const { t, i18n } = useTranslation();
  const desktop = useMediaQuery("(width >= 48rem)", false);
  const running = useRunningSale();
  const categories = useCategories();
  const has = (slug: string) => !!categories.data?.some((c) => c.slug === slug);
  const crafts = useProducts({ category: CRAFTS }, 12);
  const stock = has(CRAFTS) ? (crafts.data?.pages[0]?.items.filter((p) => p.in_stock) ?? []) : [];
  const pending = categories.isPending || (has(CRAFTS) && crafts.isPending);
  // Give the first collection priority. Other departments use small, cached catalogue pages.
  const devices = useCollection("electronic-devices", !pending && has("electronic-devices"));
  const fashion = useCollection("womens-fashion", !pending && has("womens-fashion"));
  const home = useCollection("home-lifestyle", !pending && has("home-lifestyle"));
  const deals =
    useDeals({}, HOME_DEALS).data?.pages[0]?.items.filter((item) => item.product.in_stock) ?? [];
  const slides: Slide[] = [];

  function collection(key: string, to: string, color: string, items: HeroItem[], describe = true) {
    if (items.length === 0) return;
    const label = key === "crafts" ? "home.hero" : "home.hero." + key;
    const title = t(key === "crafts" ? "home.hero.gifts" : label + ".title");
    slides.push({
      id: key,
      title,
      content: (
        <div className="home-hero" style={heroStyle(color)}>
          <HeroCopy
            title={title}
            eyebrow={t(label + ".category")}
            to={to}
            action={t(label + ".shop")}
          >
            {describe && <p className="hero-description">{t(label + ".description")}</p>}
          </HeroCopy>
          <HeroShowcase items={items} count={desktop ? 2 : 1} />
        </div>
      ),
    });
  }

  if (running) {
    slides.push({
      id: "sale-" + running.slug,
      title: saleName(running, i18n.language),
      content: <SaleSlide sale={running} desktop={desktop} greeting={festival?.theme} />,
    });
  } else if (festival) {
    slides.push({
      id: "greeting-" + festival.theme,
      title: t(`festival.greetings.${festival.theme}`),
      content: (
        <GreetingSlide
          festival={festival}
          also={alsoToday.map((other) => other.theme)}
          shelf={shelf}
          desktop={desktop}
        />
      ),
    });
  }
  // A sale or a festival that starts while the page is open takes the banner's first place.
  const lead = slides[0]?.id;
  collection(
    "crafts",
    "/c/" + CRAFTS,
    NAVY,
    ordered(stock, FEATURED),
    FEATURED.every((slug) => stock.some((p) => p.slug === slug)),
  );
  collection(
    "devices",
    "/c/electronic-devices",
    NIGHT_BLUE,
    ordered(devices, ["apple-macbook-air-m2-8gb-256gb", "xiaomi-redmi-13c-6gb-128gb"]),
  );
  collection(
    "fashion",
    "/c/womens-fashion",
    NIGHT_PLUM,
    ordered(fashion, ["eden-ivy-womens-backpack", "flavia-womens-grey-fashion-sandals"]),
  );
  collection(
    "home",
    "/c/home-lifestyle",
    NAVY,
    ordered(home, [
      "rivet-geometric-ceramic-table-lamp-with-bulb",
      "stone-beam-contemporary-floral-medallion-wool-area-rug",
    ]),
  );
  if (!pending) collection("deals", "/deals", NIGHT_BLUE, deals);

  return (
    <section
      aria-label={t("home.hero.label")}
      aria-roledescription={slides.length > 1 ? t("home.hero.carousel") : undefined}
      className={
        "mx-auto max-w-[1180px] px-3 sm:px-6 " + (festival ? "pt-10 sm:pt-12" : "pt-3 sm:pt-[22px]")
      }
    >
      {slides.length ? (
        <HeroCarousel key={lead} slides={slides} />
      ) : (
        <div className="home-hero overflow-hidden rounded-xl text-white" aria-busy={pending}>
          {pending ? (
            <div className="m-auto h-8 w-1/3 rounded bg-white/15">
              <span className="sr-only">{t("common.loading")}</span>
            </div>
          ) : (
            <CatalogueIntro />
          )}
        </div>
      )}
      {/* Gold is the money Cartmandu holds: the promise wears it (DESIGN.md, Colours). */}
      <div className="my-3 flex min-h-14 items-center justify-center gap-2.5 rounded-xl bg-brass-100 px-3 py-1.5 text-brand-900 sm:gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brass-400">
          <Icon name="shield" className="size-5" />
        </span>
        <p className="text-base leading-snug font-semibold text-balance sm:text-lg">
          {t("home.hero.protection")}
        </p>
        <BuyerProtection className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-brand-700 underline underline-offset-4 hover:no-underline sm:text-base">
          {t("home.hero.how")}
        </BuyerProtection>
      </div>
    </section>
  );
}

function HeroCopy({
  title,
  eyebrow,
  to,
  action,
  label,
  children,
}: {
  title: ReactNode;
  eyebrow?: string;
  /** A page, or "#id" for a place further down this one. */
  to: string;
  action: string;
  /** The button's whole name, when there is only room for a part of it. */
  label?: string;
  children?: ReactNode;
}) {
  const below = to.startsWith("#");
  const button = {
    draggable: false,
    "aria-label": label,
    className: CTA,
    children: (
      <>
        {action}
        <Icon
          name="arrow"
          className={"hidden size-4 min-[24rem]:block sm:size-5" + (below ? " rotate-90" : "")}
        />
      </>
    ),
  };
  return (
    <div className="hero-copy">
      {eyebrow && <p className="hero-eyebrow">{eyebrow}</p>}
      <h1>{title}</h1>
      {children}
      {below ? <a href={to} {...button} /> : <Link to={to} {...button} />}
    </div>
  );
}

function CatalogueIntro() {
  const { t } = useTranslation();
  return (
    <HeroCopy
      title={
        <Trans
          i18nKey="home.hero.title"
          components={{ accent: <span className="text-brass-400" /> }}
        />
      }
      to="/products"
      action={t("home.hero.start")}
    />
  );
}

/** A slide in a festival's colours: its picture beside the words, and `gifts` in front of it. */
function FestivalSlide({
  theme,
  gifts,
  children,
}: {
  theme: FestivalTheme;
  gifts?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className="home-hero hero-event"
      data-gifts={gifts ? "" : undefined}
      style={heroStyle(themes[theme])}
    >
      {children}
      <FestivalMotion theme={theme} ambient />
      <div aria-hidden="true" className="hero-art">
        <FestivalArt theme={theme} />
      </div>
      {gifts}
    </div>
  );
}

/** Greets for the festival, says when it is and shows a few real gifts for it. `also`: other
 * festivals of the same day. */
function GreetingSlide({
  festival,
  also,
  shelf,
  desktop,
}: {
  festival: ShopFestival;
  also: FestivalTheme[];
  shelf?: Shelf;
  desktop: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { theme } = festival;
  const see = t("festival.shelf.see", { festival: t(`festival.names.${theme}`) });
  const button = !shelf
    ? { to: "/products", action: t("home.hero.start") }
    : shelf.late
      ? { to: "#" + SHELF_ID, action: t("festival.gifts.see") }
      : {
          to: "#" + SHELF_ID,
          action: desktop ? see : t("festival.shelf.seeShort"),
          label: desktop ? undefined : see,
        };
  return (
    <FestivalSlide
      theme={theme}
      gifts={
        !!shelf &&
        (shelf.pending || shelf.spare.length > 0) && (
          <HeroShowcase items={shelf.spare} count={desktop ? 2 : 1} prices />
        )
      }
    >
      <HeroCopy title={t(`festival.greetings.${theme}`)} {...button}>
        {also.map((other) => (
          <p key={other} className="font-semibold text-brass-200 md:text-lg">
            {t(`festival.greetings.${other}`)}
          </p>
        ))}
        <p className="text-sm text-balance text-brand-100 md:text-base">
          <span>{festivalWhen(festival, kathmanduIsoDay(new Date()), t, i18n.language)}</span>
          {shelf?.late && <span> {t("festival.gifts.late")}</span>}
        </p>
      </HeroCopy>
    </FestivalSlide>
  );
}

/** `greeting`: the festival the shop wears. A sale of another festival does not wish it. */
function SaleSlide({
  sale,
  desktop,
  greeting,
}: {
  sale: CurrentSaleOut;
  desktop: boolean;
  greeting?: FestivalTheme;
}) {
  const { t, i18n } = useTranslation();
  const theme = festivalOf(sale.theme);
  const greets = greeting && (!theme || theme === greeting);
  const copy = (
    <HeroCopy
      eyebrow={greets ? t(`festival.greetings.${greeting}`) : undefined}
      title={saleName(sale, i18n.language)}
      to={"/sale/" + sale.slug}
      action={t("sale.shop")}
    >
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-brand-100 md:text-base">
        {t("sale.endsIn")}
        <Countdown to={sale.ends_at} className="font-semibold text-white" />
      </p>
    </HeroCopy>
  );
  if (theme) return <FestivalSlide theme={theme}>{copy}</FestivalSlide>;
  return (
    <div className="home-hero hero-event">
      {copy}
      <SaleShowcase slug={sale.slug} desktop={desktop} />
    </div>
  );
}
