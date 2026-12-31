import { DhakaBand } from "../components/DhakaBand";
import { BuyerProtection } from "../components/BuyerProtection";
import { LanguageLink } from "../components/LanguageSwitcher";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { Icon } from "../components/icons";
import { useState, useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { SignInLink } from "../features/auth/login/LoginDialog";

import { ApiStatus } from "../components/ApiStatus";
import { Logo } from "../components/Logo";
import { useCurrentUser } from "../features/auth/api";
import { categoryName, useCategories } from "../features/catalog/api";

/** Categories offered in the footer, in this order, when the catalogue has them. */
const FOOTER_CATEGORIES = [
  "electronic-devices",
  "mens-fashion",
  "womens-fashion",
  "kids-fashion",
  "groceries-pets",
  "home-lifestyle",
  "health-beauty",
];

/** Staff pages do not need to fetch the shopping catalogue. */
export function Footer({ working }: { working: boolean }) {
  const { t } = useTranslation();
  const user = useCurrentUser();
  if (working) {
    return (
      <footer className="border-t border-stone-200 bg-cream-200 pb-(--covered) text-stone-600 print:hidden">
        <div className="mx-auto flex max-w-(--page) flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-6">
          <p className="max-w-2xl leading-relaxed text-pretty">{t("app.demoNote")}</p>
          <div className="shrink-0 text-xs">
            <ApiStatus diagnostics={user.data?.role === "admin"} />
          </div>
        </div>
      </footer>
    );
  }

  return <ShopFooter signedIn={Boolean(user.data)} />;
}

function ShopFooter({ signedIn }: { signedIn: boolean }) {
  const { t, i18n } = useTranslation();
  const categories = useCategories();

  const offered = FOOTER_CATEGORIES.flatMap((slug) => {
    const cat = categories.data?.find((c) => c.slug === slug);
    return cat ? [cat] : [];
  });

  return (
    <footer className="bg-cream-200 pb-(--covered) text-stone-700 print:hidden">
      <DhakaBand className="h-6 text-brand-900" />
      <div className="mx-auto max-w-(--page) px-4 py-5 sm:px-6 sm:py-9">
        {/* From 1024px the footer has four equal columns: the brand takes two, Shop and Your
            account start on the third and fourth. Below that the link columns are
            only as wide as their links (beside the brand from 768px), so none is mostly empty. */}
        <div className="grid gap-y-4 md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-12 lg:grid-cols-4 lg:gap-x-6">
          <div className="max-w-[26rem] lg:col-span-2">
            <Link
              to="/"
              className="-my-2 inline-flex min-h-11 items-center rounded-md text-brand-900"
            >
              <Logo />
            </Link>
            <p className="mt-3 hidden text-sm leading-relaxed text-pretty sm:block">
              {t("app.tagline")}
            </p>
            {/* Names no wallet: which ones are switched on differs per server, and only checkout
                knows (PRODUCT.md, every claim must be true). */}
            <p className="mt-2 flex gap-2 text-sm leading-relaxed text-pretty sm:mt-3">
              <Icon name="money" className="mt-0.5 size-5 shrink-0 text-brand-900" />
              {t("footer.pay")}
            </p>
            {/* The demo's limits, stated where every page ends (DESIGN.md), beside the promise
                they qualify rather than in the fine print. */}
            <p className="mt-3 text-sm leading-relaxed text-pretty text-stone-600">
              {t("footer.demo")}
            </p>
            <LanguageLink className="mt-1 lg:hidden" />
            <div className="mt-3 empty:hidden">
              <ApiStatus problemsOnly />
            </div>
          </div>

          <nav
            aria-label={t("footer.label")}
            className="divide-y divide-stone-200 sm:grid sm:gap-y-4 sm:divide-y-0 sm:grid-cols-[auto_auto_auto] sm:justify-start sm:gap-x-16 md:pt-1 lg:col-span-2 lg:grid-cols-3 lg:gap-x-6"
          >
            <LinkColumn title={t("footer.shop")}>
              <FooterLink to="/products">{t("catalog.allProducts")}</FooterLink>
              {offered.map((cat) => (
                <FooterLink key={cat.slug} to={`/products?category=${cat.slug}`}>
                  {categoryName(cat, i18n.language)}
                </FooterLink>
              ))}
            </LinkColumn>
            <LinkColumn title={t("footer.account")}>
              <FooterLink to="/cart">{t("cart.title")}</FooterLink>
              <FooterLink to="/orders">{t("orders.title")}</FooterLink>
              {!signedIn && <FooterLink to="/track">{t("track.link")}</FooterLink>}
              {signedIn && <FooterLink to="/wishlist">{t("wishlist.title")}</FooterLink>}
              {signedIn ? (
                <FooterLink to="/account">{t("account.title")}</FooterLink>
              ) : (
                <>
                  <li>
                    <SignInLink className={FOOTER_LINK}>{t("auth.login.link")}</SignInLink>
                  </li>
                  <li>
                    <SignInLink view="register" className={FOOTER_LINK}>
                      {t("auth.register.link")}
                    </SignInLink>
                  </li>
                  <FooterLink to="/register?as=seller">{t("footer.sell")}</FooterLink>
                </>
              )}
            </LinkColumn>
            <LinkColumn title={t("footer.helpLinks")}>
              <li>
                <BuyerProtection className={FOOTER_LINK}>{t("protection.footer")}</BuyerProtection>
              </li>
              <FooterLink to="/app">{t("site.app.title")}</FooterLink>
              <FooterLink to="/about">{t("site.about.title")}</FooterLink>
              <FooterLink to="/help">{t("site.help.title")}</FooterLink>
              <FooterLink to="/returns-policy">{t("site.returns.title")}</FooterLink>
              <FooterLink to="/terms">{t("site.terms.title")}</FooterLink>
              <FooterLink to="/privacy">{t("site.privacy.title")}</FooterLink>
              <FooterLink to="/ad-choices">{t("site.adChoices.title")}</FooterLink>
              <FooterLink to="/complaints">{t("complaints.title")}</FooterLink>
              <FooterLink to="/contact">{t("site.contact.title")}</FooterLink>
            </LinkColumn>
          </nav>
        </div>
      </div>
    </footer>
  );
}

function LinkColumn({ title, children }: { title: string; children: ReactNode }) {
  const small = useMediaQuery("(width < 40rem)", false);
  const [open, setOpen] = useState(false);
  const id = useId();
  if (small)
    return (
      <div>
        <h2>
          <button
            type="button"
            className="flex min-h-12 w-full items-center justify-between text-left font-sans text-base font-semibold text-stone-900"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen(!open)}
          >
            {title}
            <Icon name="chevron" className={open ? "size-4 -rotate-90" : "size-4 rotate-90"} />
          </button>
        </h2>
        <ul id={id} hidden={!open} className="pb-2">
          {children}
        </ul>
      </div>
    );
  return (
    <div>
      {/* A list heading: Hind, like everything people scan (The Two Voices Rule). */}
      <h2 className="font-sans text-sm font-semibold text-stone-900">{title}</h2>
      <ul className="mt-2">{children}</ul>
    </div>
  );
}

const FOOTER_LINK =
  "inline-flex min-h-11 items-center text-sm text-stone-700 underline-offset-4 hover:text-brand-800 hover:underline pointer-fine:min-h-9";

function FooterLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <li>
      <Link to={to} className={FOOTER_LINK}>
        {children}
      </Link>
    </li>
  );
}
