import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, type LinkProps } from "react-router-dom";

import type { User } from "../../../api/client";
import { PageLoading } from "../../../components/Skeletons";
import { useLeaving } from "../../../hooks/useLeaving";
import type { AuthFlow } from "../AuthFlow";
import type { PanelView, SignInReason } from "./LoginPanel";
import { ROLE_HOME, safeNext } from "./safeNext";

interface OpenOptions {
  /** A page to open after signing in (for example back to checkout). */
  from?: string;
  view?: PanelView;
  /** Says at the top of the popup what the shopper was about to do. */
  reason?: SignInReason;
  /** Finishes what they were about to do. Runs for buyers only. */
  onSignedIn?: () => void;
}

type SignInForm = typeof AuthFlow;

const LoginDialogContext = createContext<((options?: OpenOptions) => void) | null>(null);

/** Lets any page open the sign-in popup. Mounted once, inside the router. */
export function LoginDialogProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<OpenOptions>({});
  const [open, setOpen] = useState(false);
  const [Form, setForm] = useState<SignInForm>();
  const box = useRef<HTMLDivElement>(null);
  const shown = useLeaving(open, box);
  const { pathname } = useLocation();

  // Close on navigation away from the current page.
  useEffect(() => setOpen(false), [pathname]);

  const show = useCallback((next: OpenOptions = {}) => {
    setOptions(next);
    setOpen(true);
    // The form is not in the first download. It is usually here by now (app/laterPages.ts).
    import("../AuthFlow").then(
      (file) => setForm(() => file.AuthFlow),
      () => window.location.assign(fullPage(next)),
    );
  }, []);
  return (
    <LoginDialogContext.Provider value={show}>
      {children}
      {shown && (
        <LoginDialog
          open={open}
          box={box}
          options={options}
          Form={Form}
          onClose={() => setOpen(false)}
        />
      )}
    </LoginDialogContext.Provider>
  );
}

/** The sign-in page, for when the form cannot be fetched into the popup. It leads back here. */
function fullPage({ from, view }: OpenOptions): string {
  const back = from ?? window.location.pathname + window.location.search;
  return `${view === "register" ? "/register" : "/login"}?next=${encodeURIComponent(back)}`;
}

export function useLoginDialog() {
  return useContext(LoginDialogContext);
}

/**
 * A link to /login that opens the sign-in popup instead, so shoppers stay on their page. A new
 * tab (Ctrl or middle click) and the /login page itself still get the full page.
 */
export function SignInLink({
  from,
  view,
  reason,
  onSignedIn,
  onClick,
  ...props
}: Omit<LinkProps, "to"> & OpenOptions) {
  const open = useLoginDialog();
  const { pathname } = useLocation();
  return (
    <Link
      to={view === "register" ? "/register" : "/login"}
      state={from ? { from } : undefined}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        const plain =
          event.button === 0 &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey;
        if (
          event.defaultPrevented ||
          !open ||
          !plain ||
          pathname === "/login" ||
          pathname === "/register"
        )
          return;
        event.preventDefault();
        open({ from, view, reason, onSignedIn });
      }}
    />
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select, textarea, iframe, [tabindex]:not([tabindex="-1"])';

function LoginDialog({
  open,
  box,
  options,
  Form,
  onClose,
}: {
  /** False while it is on its way out. */
  open: boolean;
  box: RefObject<HTMLDivElement>;
  options: OpenOptions;
  /** Undefined while it is being fetched. */
  Form: SignInForm | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const headingId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const root = document.getElementById("root");
    root?.setAttribute("inert", "");
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    box.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === "Tab" && box.current) {
        // Keep focus inside the popup (the page behind is inert where supported).
        const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        const first = items[0];
        const last = items[items.length - 1];
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      root?.removeAttribute("inert");
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus();
    };
  }, [open, box]);

  const onSignedIn = useMemo(
    () => (user: User) => {
      onClose();
      if (user.role === "buyer") options.onSignedIn?.();
      const home = ROLE_HOME[user.role];
      const next = safeNext(options.from);
      // Staff go to their own area; shoppers stay on the page they were reading.
      if (home && !pathname.startsWith(home)) navigate(home);
      else if (next && next !== pathname) navigate(next);
    },
    [navigate, onClose, options, pathname],
  );

  return createPortal(
    <div
      data-leaving={open ? undefined : ""}
      className="fixed inset-0 z-50 flex items-end justify-center data-leaving:pointer-events-none sm:items-center sm:p-6"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-stone-950/55 [--away-opacity:0] motion-safe:animate-fade-in"
      />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="relative max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-[20px] bg-[#FAF7F2] px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_32px_rgba(28,25,23,0.18)] [--away:translateY(100%)] motion-safe:animate-sheet-up sm:max-w-[460px] sm:rounded-[20px] sm:px-8 sm:pt-10 sm:pb-8 sm:shadow-[0_24px_64px_rgba(28,25,23,0.28)] sm:[--away-opacity:0] sm:[--away:scale(0.97)] sm:motion-safe:animate-pop-in"
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-stone-300 sm:hidden"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label={t("auth.panel.close")}
          className="absolute top-2 right-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-stone-600 hover:bg-stone-200/70 hover:text-stone-900 sm:top-4 sm:right-4"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <div className="pt-6 sm:pt-0">
          {Form ? (
            <Form
              dialog
              headingId={headingId}
              initialView={options.view}
              reason={options.reason}
              onSignedIn={onSignedIn}
            />
          ) : (
            <PageLoading />
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
