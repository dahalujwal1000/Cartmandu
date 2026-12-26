import { useLayoutEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { Icon } from "../components/icons";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { Logo } from "../components/Logo";
import { useCurrentUser } from "../features/auth/api";
import { CartLink } from "../features/cart/CartLink";
import { MobileSearch } from "../features/search/MobileSearch";

/** Track the last turning point, ignoring small finger movements and overscroll. */
function useCondensedHeader(enabled: boolean) {
  const { pathname } = useLocation();
  const [condensed, setCondensed] = useState(false);
  useLayoutEffect(() => {
    setCondensed(false);
    if (!enabled) return;

    let compact = false;
    let pivot = Math.max(0, window.scrollY);
    function scroll() {
      const y = Math.max(0, window.scrollY);
      pivot = compact ? Math.max(pivot, y) : Math.min(pivot, y);
      if (compact ? y < 48 || pivot - y >= 16 : y > 80 && y - pivot >= 24) {
        compact = !compact;
        pivot = y;
        setCondensed(compact);
      }
    }
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, [enabled, pathname]);
  return enabled && condensed;
}

/** A shared link can be the first page of this visit, so `home` says where Back leads then. */
function BackButton({ home }: { home: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      aria-label={t("search.back")}
      className="grid size-11 shrink-0 place-items-center rounded-full press-navy focus-visible:outline-brass-300"
      onClick={() => {
        if (window.history.state?.idx > 0) navigate(-1);
        else navigate(home, { replace: true });
      }}
    >
      <Icon name="arrow" className="size-6 rotate-180" />
    </button>
  );
}

type Props = {
  home: boolean;
  product: boolean;
  /** The page has its own bar at the bottom, so the cart is up here and not among the tabs. */
  ownBar: boolean;
  /** What the logo wears near a festival. */
  ornament?: ReactNode;
  children: ReactNode;
};

/** The shop's top bar on a phone, with the same three places on every page (DESIGN.md, Phones):
 * the mark or the way back, the search, and the language or the cart. */
export function MobileShopHeader({ home, product, ownBar, ornament, children }: Props) {
  const { isPending } = useCurrentUser();
  const condensed = useCondensedHeader(!ownBar);
  return (
    <header
      data-condensed={condensed}
      className="mobile-storefront-header sticky top-0 z-40 flex items-center bg-brand-900 px-2 text-white sm:px-6 print:hidden"
    >
      {home ? (
        <div className="shop-extra">
          <Link
            to="/"
            className="grid size-11 place-items-center rounded-md focus-visible:outline-brass-300"
          >
            <Logo compact ornament={ornament} />
          </Link>
        </div>
      ) : (
        <BackButton home={product ? "/products" : "/"} />
      )}
      <MobileSearch />
      {!ownBar ? (
        <div className="shop-extra">
          <LanguageSwitcher />
        </div>
      ) : isPending ? (
        <span aria-hidden="true" className="size-11 shrink-0" />
      ) : (
        <CartLink />
      )}
      {children}
    </header>
  );
}
