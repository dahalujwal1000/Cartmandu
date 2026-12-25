import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** The Himal Cart (docs/brand): a cart carrying the hills, with the sun rising over them. The
 * cart takes the text colour (white on the indigo header, indigo on paper); the snow caps are
 * cut-outs, so they show the background. The sun is always gold (brand rule: never recoloured). */
export function LogoMark({
  className = "h-7 w-7",
  ornament,
}: {
  className?: string;
  ornament?: ReactNode;
}) {
  return (
    <svg
      viewBox="-0.5 -0.1 62.5 59.1"
      className={`overflow-visible ${className}`}
      aria-hidden="true"
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M53 42 L22 42 L21.84 42.11 L21.63 42.23 L21.4 42.33 L21.17 42.41 L20.93 42.46 L20.69 42.49 L20.44 42.5 L20.2 42.48 L19.95 42.44 L19.72 42.37 L19.49 42.29 L19.27 42.18 L19.06 42.05 L18.87 41.89 L18.69 41.73 L18.53 41.54 L18.39 41.34 L18.27 41.13 L18.17 40.9 L18.09 40.67 L11.1 15.5 L5 15.5 L4.75 15.49 L4.51 15.45 L4.27 15.39 L4.04 15.31 L3.82 15.2 L3.61 15.08 L3.41 14.93 L3.23 14.77 L3.07 14.59 L2.92 14.39 L2.8 14.18 L2.69 13.96 L2.61 13.73 L2.55 13.49 L2.51 13.25 L2.5 13 L2.51 12.75 L2.55 12.51 L2.61 12.27 L2.69 12.04 L2.8 11.82 L2.92 11.61 L3.07 11.41 L3.23 11.23 L3.41 11.07 L3.61 10.92 L3.82 10.8 L4.04 10.69 L4.27 10.61 L4.51 10.55 L4.75 10.51 L5 10.5 L13 10.5 L13.25 10.51 L13.5 10.55 L13.74 10.61 L13.97 10.7 L14.2 10.81 L14.41 10.94 L14.61 11.09 L14.79 11.26 L14.96 11.45 L15.1 11.65 L15.23 11.87 L15.33 12.09 L15.41 12.33 L17.58 20.14 L26.25 10.34 L26.39 10.21 L26.55 10.11 L26.83 10.02 L27.02 10 L27.3 10.05 L27.56 10.17 L27.77 10.36 L33.98 17.9 L42.28 7.31 L42.42 7.19 L42.59 7.09 L42.86 7.01 L43.05 7 L43.24 7.03 L43.51 7.14 L43.73 7.32 L58.73 23.32 L58.89 23.55 L58.96 23.72 L59 24 L58.96 24.28 L53.96 41.28 L53.84 41.55 L53.64 41.77 L53.47 41.88 L53.29 41.96ZM47.8 15.6 L43 10.6 L39.4 15.1 L41.7 14.5 L43.6 16.1 L45.5 14.5ZM30.4 17.6 L27 13.6 L23.4 17.5 L25.2 16.5 L26.8 17.9 L28.4 16.5Z"
      />
      <circle fill="currentColor" cx="26" cy="51" r="5" />
      <circle fill="currentColor" cx="48" cy="51" r="5" />
      <circle className="fill-brass-400" cx="35" cy="6.5" r="3.6" />
      {ornament}
    </svg>
  );
}

/** Mark plus wordmark (Cartmandu / कार्टमाण्डु), set in the display face. `compact` keeps only
 * the mark on phones (the name stays for screen readers), for headers with more icons. Near a
 * festival the shop's own header hangs an `ornament` on the mark (LogoOrnament.tsx). */
export function Logo({ compact = false, ornament }: { compact?: boolean; ornament?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark
        className={compact ? "size-10 shrink-0 sm:size-8" : "size-7 shrink-0 sm:size-8"}
        ornament={ornament}
      />
      <span
        className={`font-display text-xl leading-none font-semibold tracking-[-0.01em] ${compact ? "max-sm:sr-only" : ""}`}
      >
        {t("app.name")}
      </span>
    </span>
  );
}
