import type { ReactNode } from "react";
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
  "groceries-pets",
  "home-lifestyle",
  "health-beauty",
];

/**
 * The page's end, on lokta shade. Shoppers get the brand, its promise and the ways back in
 * (categories, cart, orders, account, selling); every link goes to a page that exists in this
 * build. Riders and sellers, who work here rather than shop, get one quiet line instead. Photo
 * credits sit under each product photo (ImageCredit), not here.
 */
export function Footer({ working }: { working: boolean }) {
  const { t, i18n } = useTranslation();
  const user = useCurrentUser();
  const categories = useCategories();
  const signedIn = Boolean(user.data);
  const offered = FOOTER_CATEGORIES.flatMap((slug) => {
    const cat = categories.data?.find((c) => c.slug === slug);
    return cat ? [cat] : [];
  });

  if (working) {
    // The header already carries the brand, and the shopper's promise ("after you confirm
    // delivery") is not addressed to a rider or seller: only what this demo is, and the API.
    return (
      <footer className="border-t border-stone-200 bg-cream-200 text-stone-600 print:hidden">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-3 px-4 py-5 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-10 sm:px-6">
          <p className="max-w-2xl leading-relaxed text-pretty">{t("app.demoNote")}</p>
          <div className="shrink-0 text-xs">
            <ApiStatus />
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="border-t border-stone-200 bg-cream-200 text-stone-700 print:hidden">
      <div className="mx-auto max-w-[1180px] px-4 py-12 sm:px-6">
        {/* From 1024px the footer sits on the product grid's four columns: the brand takes two,
            Shop and Your account start on the third and fourth. Below that the link columns are
            only as wide as their links (beside the brand from 768px), so none is mostly empty. */}
        <div className="grid gap-y-8 md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-12 lg:grid-cols-4 lg:gap-x-6">
          <div className="max-w-[26rem] lg:col-span-2">
            <Link to="/" className="inline-flex rounded-md text-brand-900">
              <Logo onPaper />
            </Link>
            <p className="mt-3 text-[0.95rem] leading-relaxed text-pretty">{t("app.tagline")}</p>
            {/* The demo's limits, stated where every page ends (DESIGN.md), beside the promise
                they qualify rather than in the fine print. */}
            <p className="mt-4 text-sm leading-relaxed text-pretty text-stone-600">
              {t("app.demoNote")}
            </p>
            <div className="mt-5 text-xs text-stone-600">
              <ApiStatus />
            </div>
          </div>

          <nav
            aria-label={t("footer.label")}
            className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-[auto_auto_auto] sm:justify-start sm:gap-x-16 md:pt-1 lg:col-span-2 lg:grid-cols-3 lg:gap-x-6"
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
              {signedIn && <FooterLink to="/wishlist">{t("wishlist.title")}</FooterLink>}
              {signedIn ? (
                <FooterLink to="/account">{t("account.title")}</FooterLink>
              ) : (
                <>
                  <li>
                    <SignInLink className={FOOTER_LINK}>{t("auth.login.link")}</SignInLink>
                  </li>
                  <FooterLink to="/register">{t("auth.register.link")}</FooterLink>
                  <FooterLink to="/register?as=seller">{t("footer.sell")}</FooterLink>
                </>
              )}
            </LinkColumn>
            <LinkColumn title={t("footer.helpLinks")}>
              <FooterLink to="/help">{t("site.help.title")}</FooterLink>
              <FooterLink to="/returns-policy">{t("site.returns.title")}</FooterLink>
              <FooterLink to="/terms">{t("site.terms.title")}</FooterLink>
              <FooterLink to="/privacy">{t("site.privacy.title")}</FooterLink>
              <FooterLink to="/ad-choices">{t("site.adChoices.title")}</FooterLink>
              <FooterLink to="/contact">{t("site.contact.title")}</FooterLink>
            </LinkColumn>
          </nav>
        </div>
      </div>
    </footer>
  );
}

function LinkColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      {/* A list heading: Hind, like everything people scan (The Two Voices Rule). */}
      <h2 className="font-sans text-[0.95rem] font-semibold text-stone-900">{title}</h2>
      <ul className="mt-2">{children}</ul>
    </div>
  );
}

const FOOTER_LINK =
  "inline-flex min-h-11 items-center text-[0.95rem] text-stone-700 underline-offset-4 hover:text-brand-800 hover:underline pointer-fine:min-h-9";

function FooterLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <li>
      <Link to={to} className={FOOTER_LINK}>
        {children}
      </Link>
    </li>
  );
}
