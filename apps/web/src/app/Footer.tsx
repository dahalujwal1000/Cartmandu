import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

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

const UNSPLASH_URL =
  "https://unsplash.com/?utm_source=trusted_commerce_nepal_fyp&utm_medium=referral";
const ABO_URL = "https://amazon-berkeley-objects.s3.amazonaws.com/index.html";
const CC_BY_URL = "https://creativecommons.org/licenses/by/4.0/";

/**
 * The page's end, on lokta shade. Shoppers get the ways back in (categories, cart, orders,
 * account, selling) and the photo credits; riders and sellers, who work here rather than shop,
 * get only the brand and the demo note. Every link goes to a page that exists in this build.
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

  return (
    <footer className="border-t border-stone-200 bg-stone-100 text-stone-700">
      <div className="mx-auto max-w-6xl px-4 pt-12 pb-8">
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
          </div>

          {!working && (
            <nav
              aria-label={t("footer.label")}
              className="grid grid-cols-2 gap-x-6 sm:grid-cols-[auto_auto] sm:justify-start sm:gap-x-16 md:pt-1 lg:col-span-2 lg:grid-cols-2 lg:gap-x-6"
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
                {signedIn ? (
                  <FooterLink to="/account">{t("account.title")}</FooterLink>
                ) : (
                  <>
                    <FooterLink to="/login">{t("auth.login.link")}</FooterLink>
                    <FooterLink to="/register">{t("auth.register.link")}</FooterLink>
                    <FooterLink to="/register?as=seller">{t("footer.sell")}</FooterLink>
                  </>
                )}
              </LinkColumn>
            </nav>
          )}
        </div>

        {/* Fine print: who made it, whose photos, and (for the demo) whether the API is up. */}
        <div className="mt-10 flex flex-col gap-3 border-t border-stone-200 pt-6 text-sm text-stone-600 sm:mt-12 sm:flex-row sm:items-end sm:justify-between sm:gap-10">
          <div className="space-y-1.5 text-pretty">
            {!working && (
              <p>
                <Trans
                  i18nKey="footer.credits"
                  components={{
                    unsplash: <ExternalLink href={UNSPLASH_URL} />,
                    abo: <ExternalLink href={ABO_URL} />,
                    license: <ExternalLink href={CC_BY_URL} />,
                  }}
                />
              </p>
            )}
            <p>{t("footer.project")}</p>
          </div>
          <div className="shrink-0 text-xs">
            <ApiStatus />
          </div>
        </div>
      </div>
    </footer>
  );
}

function LinkColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      {/* A list heading: Mukta, like everything people scan (The Two Voices Rule). */}
      <h2 className="font-sans text-[0.95rem] font-semibold text-stone-900">{title}</h2>
      <ul className="mt-2">{children}</ul>
    </div>
  );
}

function FooterLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <li>
      <Link
        to={to}
        className="inline-flex min-h-11 items-center text-[0.95rem] text-stone-700 underline-offset-4 hover:text-brand-800 hover:underline pointer-fine:min-h-9"
      >
        {children}
      </Link>
    </li>
  );
}

/** Children come from <Trans>, which fills the link text from the translation. */
function ExternalLink({ href, children }: { href: string; children?: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="underline decoration-stone-400 underline-offset-2 hover:text-brand-800 hover:decoration-brand-700"
    >
      {children}
    </a>
  );
}
