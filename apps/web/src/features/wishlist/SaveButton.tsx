import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";

import { SignInLink } from "../auth/login/LoginDialog";
import { useCanSave, useToggleSaved, useWishlist } from "./api";

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      <path
        d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Save a product to the wishlist (M6). Guests get the sign-in popup and stay on the page;
 * sellers, riders and admins see nothing. */
export function SaveButton({
  slug,
  name,
  className = "",
}: {
  slug: string;
  name: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  const { signedIn, canSave } = useCanSave();
  const wishlist = useWishlist();
  const toggle = useToggleSaved();
  const base = `inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-stone-700 shadow-sm ring-1 ring-stone-200 hover:text-madder-700 pointer-fine:h-9 pointer-fine:w-9 ${className}`;

  if (!signedIn) {
    return (
      <SignInLink
        from={pathname + search}
        className={base}
        aria-label={t("wishlist.signInToSave", { name })}
      >
        <Heart filled={false} />
      </SignInLink>
    );
  }
  if (!canSave) return null;
  const saved = !!wishlist.data?.items.some((i) => i.product.slug === slug);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={t("wishlist.save", { name })}
      disabled={toggle.isPending || wishlist.isPending}
      onClick={() => toggle.mutate({ slug, saved })}
      className={`${base} ${saved ? "text-madder-700" : ""}`}
    >
      <Heart filled={saved} />
    </button>
  );
}
