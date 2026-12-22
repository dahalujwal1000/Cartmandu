import { useEffect, useRef, useState, useId } from "react";
import { Icon } from "../../components/icons";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { Avatar } from "../../components/Panel";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { SignInLink } from "./login/LoginDialog";

import { useCurrentUser, useLogout } from "./api";

export function AccountMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();
  const location = useLocation();
  useEffect(() => setOpen(false), [location]);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: user, isPending } = useCurrentUser();
  const logout = useLogout();
  const mobile = useMediaQuery("(width < 64rem)", false);

  if (isPending) return null;
  const hi = user ? t("auth.menu.hi", { name: user.full_name.split(" ")[0] }) : "";

  if (!user) {
    return (
      <nav aria-label={t("auth.menu.label")} className="flex items-center gap-1 text-[0.95rem]">
        <SignInLink className="inline-flex min-h-11 items-center justify-center rounded-full font-medium text-white press-navy max-sm:w-11 sm:rounded-lg sm:px-2.5">
          {/* Phones show the person icon to keep the header on one row; the name stays. */}
          <span className="sm:hidden">
            <Icon name="person" />
          </span>
          <span className="max-sm:sr-only">{t("auth.login.link")}</span>
        </SignInLink>
        {/* Phones reach sign-up from the sign-in popup; the header has no room for both. */}
        <SignInLink
          view="register"
          className="press hidden min-h-10 items-center rounded-lg bg-stone-50 px-3.5 font-semibold text-brand-900 hover:bg-white active:bg-stone-300 sm:inline-flex"
        >
          {t("auth.register.link")}
        </SignInLink>
      </nav>
    );
  }

  const initials = user.full_name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  const row =
    "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[0.95rem] font-medium hover:bg-stone-100 focus-visible:bg-stone-100";
  return (
    <nav
      aria-label={t("auth.menu.label")}
      ref={root}
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.preventDefault();
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <button
        type="button"
        ref={toggle}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        // On phones the initials are all a sighted person sees, so they are part of the name.
        aria-label={mobile ? `${initials}, ${hi}, ${t("account.title")}` : undefined}
        onClick={() => setOpen(!open)}
        className="flex h-11 min-w-11 items-center justify-center gap-2 rounded-full press-navy aria-expanded:bg-brand-800 lg:pr-2 lg:pl-1 [&>span:first-child]:size-8"
      >
        <Avatar name={user.full_name} />
        <span className="hidden max-w-28 truncate text-sm font-medium lg:block">{hi}</span>
        <span className="sr-only">{t("account.title")}</span>
        <Icon
          name="chevron"
          className={`hidden size-4 lg:block ${open ? "-rotate-90" : "rotate-90"}`}
        />
      </button>
      {open && (
        <div
          id={id}
          className="absolute top-full right-0 z-50 mt-2 max-h-[calc(100dvh-6rem)] w-60 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-stone-200 bg-white p-1.5 text-stone-900 shadow-lg"
        >
          <p className="mx-2 mb-1 border-b border-stone-200 px-1 py-2 text-sm font-semibold wrap-anywhere">
            {user.full_name}
          </p>
          <Link to="/account" className={row}>
            <Icon name="person" />
            {t("account.title")}
          </Link>
          {user.role === "buyer" && (
            <>
              <Link to="/orders" className={row}>
                <Icon name="box" />
                {t("orders.title")}
              </Link>
              <Link to="/wishlist" className={row}>
                <Icon name="heart" />
                {t("wishlist.title")}
              </Link>
              {!user.is_guest && (
                <Link to="/messages" className={row}>
                  <Icon name="chat" />
                  {t("chat.title")}
                </Link>
              )}
            </>
          )}
          <div className="mt-1 border-t border-stone-200 pt-1">
            <button
              type="button"
              disabled={logout.isPending}
              className={row + " text-red-700"}
              onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/") })}
            >
              {t("auth.logout")}
            </button>
          </div>
        </div>
      )}
    </nav>
  );
}
