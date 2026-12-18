import { useTranslation } from "react-i18next";

/** The bag with a brass check: the parcel arrives, then the payment is released. */
export function LogoMark({
  className = "h-7 w-7",
  onPaper = false,
}: {
  className?: string;
  /** On light paper the pale brass check would vanish; it takes a deeper brass there. */
  onPaper?: boolean;
}) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
      <path
        d="M8.5 12.5h15l-1.6 11.2a1.5 1.5 0 0 1-1.5 1.3h-8.8a1.5 1.5 0 0 1-1.5-1.3z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M12.4 12.5V11a3.6 3.6 0 0 1 7.2 0v1.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="m12.8 18.6 2.3 2.3 4.4-4.6"
        className={onPaper ? "stroke-brass-600" : "stroke-brass-300"}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Mark plus wordmark (Cartmandu / कार्टमाण्डु), set in the display face. `compact` keeps only
 * the mark on phones (the name stays for screen readers), for headers with more icons. */
export function Logo({
  onPaper = false,
  compact = false,
}: {
  onPaper?: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark
        className={compact ? "size-10 shrink-0 sm:size-8" : "size-7 shrink-0 sm:size-8"}
        onPaper={onPaper}
      />
      <span
        className={`font-display text-[1.2rem] leading-none font-semibold tracking-[-0.01em] sm:text-[1.35rem] ${compact ? "max-sm:sr-only" : ""}`}
      >
        {t("app.name")}
      </span>
    </span>
  );
}
