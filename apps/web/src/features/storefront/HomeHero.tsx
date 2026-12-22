import { type CSSProperties, type ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { CurrentSaleOut, ProductSummary } from "../../api/client";
import { BuyerProtection } from "../../components/BuyerProtection";
import { Icon } from "../../components/icons";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useCategories, useDeals, useProducts } from "../catalog/api";
import { saleName, useRunningSale } from "../sales/api";
import { Countdown } from "../sales/Countdown";
import { FestivalArt, themes } from "../sales/FestivalArt";
import { FestivalMotion } from "../sales/FestivalMotion";
import { festivalOf } from "../sales/festivalSkin";
import { HeroCarousel, type Slide } from "./HeroCarousel";
import { HeroShowcase, SaleShowcase, type HeroItem } from "./HeroShowcase";
import "./showcase.css";

const CRAFTS = "nepali-handicrafts";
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

function useCollection(category: string, enabled: boolean) {
  const products = useProducts({ category, sort: "rating" }, 8, enabled);
  return enabled ? (products.data?.pages[0]?.items.filter((p) => p.in_stock) ?? []) : [];
}

export function HomeHero() {
  const { t, i18n } = useTranslation();
  const desktop = useMediaQuery("(width >= 48rem)", false);
  const running = useRunningSale();
  const theme = festivalOf(running?.theme);
  const categories = useCategories();
  const has = (slug: string) => !!categories.data?.some((c) => c.slug === slug);
  const crafts = useProducts({ category: CRAFTS }, 12);
  const stock = has(CRAFTS) ? (crafts.data?.pages[0]?.items.filter((p) => p.in_stock) ?? []) : [];
  const pending = categories.isPending || (has(CRAFTS) && crafts.isPending);
  // Give the first collection priority. Other departments use small, cached catalogue pages.
  const devices = useCollection("electronic-devices", !pending && has("electronic-devices"));
  const fashion = useCollection("womens-fashion", !pending && has("womens-fashion"));
  const home = useCollection("home-lifestyle", !pending && has("home-lifestyle"));
  const deals = useDeals(8).data?.pages[0]?.items.filter((item) => item.product.in_stock) ?? [];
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
      title: running.available_offers > 0 ? saleName(running, i18n.language) : t("home.hero.start"),
      content: <SaleSlide sale={running} desktop={desktop} />,
    });
  }
  collection(
    "crafts",
    "/c/" + CRAFTS,
    "#22234e",
    ordered(stock, FEATURED),
    FEATURED.every((slug) => stock.some((p) => p.slug === slug)),
  );
  collection(
    "devices",
    "/c/electronic-devices",
    "#163451",
    ordered(devices, ["apple-macbook-air-m2-8gb-256gb", "xiaomi-redmi-13c-6gb-128gb"]),
  );
  collection(
    "fashion",
    "/c/womens-fashion",
    "#672d40",
    ordered(fashion, ["eden-ivy-womens-backpack", "flavia-womens-grey-fashion-sandals"]),
  );
  collection(
    "home",
    "/c/home-lifestyle",
    "#21483e",
    ordered(home, [
      "rivet-geometric-ceramic-table-lamp-with-bulb",
      "stone-beam-contemporary-floral-medallion-wool-area-rug",
    ]),
  );
  if (!pending) collection("deals", "/deals", "#80431d", deals);

  return (
    <section
      aria-label={t("home.hero.label")}
      aria-roledescription={slides.length > 1 ? t("home.hero.carousel") : undefined}
      className={
        "mx-auto max-w-[1180px] px-3 sm:px-6 " + (theme ? "pt-10 sm:pt-12" : "pt-3 sm:pt-[22px]")
      }
    >
      {slides.length ? (
        <HeroCarousel key={running?.slug} slides={slides} />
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
      <div className="flex items-center justify-center gap-2.5 py-2 text-brand-900 sm:gap-3 sm:py-3">
        <Icon name="shield" className="size-6 shrink-0 sm:size-7" />
        <p className="text-base leading-snug font-semibold text-balance sm:text-xl">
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
  children,
  headline,
}: {
  title: ReactNode;
  eyebrow?: string;
  to: string;
  action: string;
  children?: ReactNode;
  headline?: string;
}) {
  return (
    <div className="hero-copy">
      {eyebrow && <p className="hero-eyebrow">{eyebrow}</p>}
      <h1 className={headline}>{title}</h1>
      {children}
      <Link to={to} draggable={false} className={CTA}>
        {action}
        <Icon name="arrow" className="hidden size-4 min-[24rem]:block sm:size-5" />
      </Link>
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
      headline="hero-intro"
      to="/products"
      action={t("home.hero.start")}
    />
  );
}

function SaleSlide({ sale, desktop }: { sale: CurrentSaleOut; desktop: boolean }) {
  const { t, i18n } = useTranslation();
  const theme = festivalOf(sale.theme);
  const available = sale.available_offers > 0;
  return (
    <div className="home-hero hero-event" style={theme ? heroStyle(themes[theme]) : undefined}>
      {available ? (
        <HeroCopy
          title={saleName(sale, i18n.language)}
          to={"/sale/" + sale.slug}
          action={t("sale.shop")}
        >
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-brand-100 md:text-base">
            {t("sale.endsIn")}
            <Countdown to={sale.ends_at} className="font-semibold text-white" />
          </p>
        </HeroCopy>
      ) : (
        <CatalogueIntro />
      )}
      {theme ? (
        <>
          <FestivalMotion theme={theme} ambient />
          <div aria-hidden="true" className="hero-art relative">
            <FestivalArt theme={theme} />
          </div>
        </>
      ) : (
        available && <SaleShowcase slug={sale.slug} desktop={desktop} />
      )}
    </div>
  );
}
