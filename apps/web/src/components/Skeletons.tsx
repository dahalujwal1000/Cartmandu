import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/**
 * Loading boxes (DESIGN.md, Loading). A page's boxes have the shape of what comes after them, so
 * nothing on screen moves when it arrives. Always use these, not a box that turns into the
 * content: a browser counts a reused element that changes size as a jump.
 */
type LoadingProps = { className?: string; children: ReactNode };

/** Holds a page's or section's boxes and says "Loading…" once to screen readers. */
export function Loading({ className, children }: LoadingProps) {
  const { t } = useTranslation();
  return (
    <div aria-busy="true" className={className}>
      <p className="sr-only">{t("common.loading")}</p>
      {children}
    </div>
  );
}

/** A line of text, a photo or a whole card: `className` gives its size and corners. */
export function Box({ className }: { className: string }) {
  return <div className={`animate-pulse bg-stone-200 ${className}`} />;
}

/** A page title. */
export function TitleBox({ className = "w-56" }: { className?: string }) {
  return <Box className={`h-9 max-w-full rounded sm:h-11 ${className}`} />;
}

/** For a page whose own shape is not known yet, such as one that waits for the signed-in user. */
export function PageLoading() {
  return (
    <Loading className="space-y-6">
      <TitleBox />
      <Box className="h-40 rounded-xl" />
      <Box className="h-40 rounded-xl" />
    </Loading>
  );
}
