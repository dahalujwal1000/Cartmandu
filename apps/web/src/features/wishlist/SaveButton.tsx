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
  onPhoto = false,
}: {
  slug: string;
  name: string;
  /** On a card: a smaller circle in the photo's corner. The area that takes a tap stays 44px. */
  onPhoto?: boolean;
}) {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  const { signedIn, canSave } = useCanSave();
  const wishlist = useWishlist();
  const toggle = useToggleSaved();
  const outline = "text-stone-700 hover:text-madder-700";
  const base = `press group inline-flex size-11 items-center justify-center rounded-full pointer-fine:size-9 ${onPhoto ? "absolute top-0.5 right-0.5 z-10 pointer-fine:top-2 pointer-fine:right-2" : ""}`;
  const circle = `inline-flex items-center justify-center rounded-full bg-white/90 shadow-sm ring-1 ring-stone-200 group-active:bg-stone-200 ${onPhoto ? "size-8 pointer-fine:size-9" : "size-full"}`;

  if (!signedIn) {
    return (
      <SignInLink
        from={pathname + search}
        reason="save"
        onSignedIn={() => toggle.mutate({ slug, saved: false })}
        className={`${base} ${outline}`}
        aria-label={t("wishlist.signInToSave", { name })}
      >
        <span className={circle}>
          <Heart filled={false} />
        </span>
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
      className={`${base} ${saved ? "text-madder-700" : outline}`}
    >
      <span className={circle}>
        <Heart filled={saved} />
      </span>
    </button>
  );
}
