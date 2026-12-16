import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";

export type WorkNavItem = {
  /** A route ("/seller/orders") or an anchor on this page ("#password"). */
  to: string;
  label: string;
  end?: boolean;
  /** A waiting count shown beside the label, with words for screen readers. */
  count?: number;
  countText?: string;
  countLabel?: string;
};

export type WorkNavGroup = { label?: string; items: WorkNavItem[] };

/**
 * The work pages' frame (DESIGN.md, Panels): from 768px a grouped menu on the left that stays
 * in view while the page scrolls; on phones the same links in one row that scrolls sideways,
 * its right edge fading so it is clear there is more. One set of links either way, so a screen
 * reader hears each place once.
 */
export function WorkLayout({
  navLabel,
  groups,
  current,
  aside,
  children,
}: {
  navLabel: string;
  groups: WorkNavGroup[];
  /** For anchor menus: the section in view, marked as the current location. */
  current?: string;
  /** Extra content under the menu on wide screens (for example a sign-out button). */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const uid = useId();
  const { pathname } = useLocation();

  // Phones: bring the current link into view in the sideways row.
  useEffect(() => {
    const scroller = row.current;
    const active = scroller?.querySelector<HTMLElement>("[aria-current]");
    if (!scroller || !active || scroller.scrollWidth <= scroller.clientWidth) return;
    scroller.scrollLeft = active.offsetLeft - (scroller.clientWidth - active.offsetWidth) / 2;
  }, [pathname, current]);

  return (
    <div className="md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:items-start md:gap-8 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
      <nav
        aria-label={navLabel}
        className="-mx-4 mb-6 sm:-mx-6 md:sticky md:top-[5.5rem] md:mx-0 md:mb-0 md:max-h-[calc(100dvh-7rem)] md:overflow-y-auto md:[scrollbar-width:thin] print:hidden"
      >
        <div
          ref={row}
          className="flex overflow-x-auto border-b border-stone-200 px-4 [scrollbar-width:none] max-md:[mask-image:linear-gradient(to_right,#000_calc(100%-2.5rem),transparent)] sm:px-6 md:flex-col md:gap-4 md:overflow-visible md:border-b-0 md:p-1"
        >
          {groups.map((group, i) => (
            <div key={group.label ?? i} className="flex shrink-0 md:block">
              {group.label && (
                <p
                  id={`${uid}-g${i}`}
                  className="hidden px-3 pb-1 text-[0.75rem] font-semibold tracking-[0.06em] text-stone-500 uppercase md:block"
                >
                  {group.label}
                </p>
              )}
              <ul
                aria-labelledby={group.label ? `${uid}-g${i}` : undefined}
                className="flex md:flex-col md:gap-0.5"
              >
                {group.items.map((item) => (
                  <li key={item.to}>
                    <WorkNavLink item={item} current={current} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {aside && <div className="hidden md:block">{aside}</div>}
        </div>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

// Phones: underline tabs (the row the panels always had). From 768px: a quiet list where the
// current page sits on a white tile with a hairline, the way a selected row looks elsewhere.
const LINK =
  "group inline-flex min-h-11 items-center gap-2 px-3 text-[0.95rem] font-semibold whitespace-nowrap transition-colors duration-150 max-md:-mb-px max-md:border-b-2 md:w-full md:pointer-fine:min-h-9 md:rounded-lg md:font-medium md:whitespace-normal";
const LINK_IDLE =
  "border-transparent text-stone-600 hover:text-stone-900 md:hover:bg-stone-100 md:text-stone-700";
const LINK_ACTIVE =
  "border-brand-700 text-brand-800 md:bg-white md:font-semibold md:ring-1 md:ring-stone-200";

function WorkNavLink({ item, current }: { item: WorkNavItem; current?: string }) {
  const content = (
    <>
      <span className="min-w-0 flex-1">{item.label}</span>
      {/* The space keeps the link's spoken name "Sellers 1 waiting", not "Sellers1 waiting". */}
      {item.count ? " " : null}
      {item.count ? (
        <span className="money ml-auto rounded-full bg-brand-700 px-2 py-0.5 text-xs leading-4 font-semibold text-white">
          {item.countText ?? item.count}
          {item.countLabel && <span className="sr-only"> {item.countLabel}</span>}
        </span>
      ) : null}
    </>
  );

  if (item.to.startsWith("#")) {
    const active = current === item.to.slice(1);
    return (
      <a
        href={item.to}
        aria-current={active ? "location" : undefined}
        className={`${LINK} ${active ? LINK_ACTIVE : LINK_IDLE}`}
      >
        {content}
      </a>
    );
  }
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) => `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}
    >
      {content}
    </NavLink>
  );
}

/** The id of the first section still on screen, for an anchor menu ("you are here"). */
export function useSectionInView(ids: string[]): string | undefined {
  const key = ids.join(",");
  const [current, setCurrent] = useState<string | undefined>(ids[0]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const order = key.split(",");
    const onScreen = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) onScreen.add(entry.target.id);
          else onScreen.delete(entry.target.id);
        }
        const first = order.find((id) => onScreen.has(id));
        if (first) setCurrent(first);
      },
      // Below the sticky header, and only the upper part of the screen counts as "reading".
      { rootMargin: "-96px 0px -55% 0px" },
    );
    for (const id of order) {
      const node = document.getElementById(id);
      if (node) observer.observe(node);
    }
    return () => observer.disconnect();
  }, [key]);

  return current;
}
