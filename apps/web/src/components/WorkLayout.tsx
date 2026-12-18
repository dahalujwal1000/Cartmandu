import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { NavLink, useLocation, matchPath } from "react-router-dom";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { Drawer } from "./Drawer";
import { Icon, type IconName } from "./icons";

export type WorkNavItem = {
  /** A route ("/seller/orders") or an anchor on this page ("#password"). */
  to: string;
  label: string;
  end?: boolean;
  icon?: IconName;
  /** A waiting count shown beside the label, with words for screen readers. */
  count?: number;
  countText?: string;
  countLabel?: string;
};

export type WorkNavGroup = { label?: string; items: WorkNavItem[] };

/** Panel routes share a grouped menu. Account anchors keep their sticky section tabs. */
export function WorkLayout({
  navLabel,
  groups,
  aside,
  children,
}: {
  navLabel: string;
  groups: WorkNavGroup[];
  /** Extra content under the menu on wide screens (for example a sign-out button). */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLElement>(null);
  const anchors = groups
    .flatMap((group) => group.items)
    .filter((item) => item.to.startsWith("#"))
    .map((item) => item.to.slice(1))
    .join(",");
  const current = useSectionInView(anchors, menu);
  const uid = useId();
  const { pathname } = useLocation();

  const narrow = useMediaQuery("(width < 48rem)", false);
  const disclosure = narrow && !anchors;
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const activeItem = groups
    .flatMap((group) => group.items)
    .find((item) => matchPath({ path: item.to, end: item.end ?? false }, pathname));
  useEffect(() => setExpanded(false), [pathname, narrow]);

  // Phones: bring the current link into view in the sideways row.
  useEffect(() => {
    const scroller = row.current;
    const active = scroller?.querySelector<HTMLElement>("[aria-current]");
    if (!anchors || !narrow || !scroller || !active) return;
    const center = () => {
      scroller.scrollLeft = active.offsetLeft - (scroller.clientWidth - active.offsetWidth) / 2;
    };
    center();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(center);
    observer?.observe(active);
    observer?.observe(scroller);
    return () => observer?.disconnect();
  }, [anchors, narrow, current]);

  const links = (
    <div
      ref={row}
      id={uid}

      className={
        disclosure
          ? "space-y-4 p-3"
          : "flex overflow-x-auto border-b border-stone-200 px-4 [scrollbar-width:none] max-md:[mask-image:linear-gradient(to_right,#000_calc(100%-2.5rem),transparent)] sm:px-6 md:flex-col md:gap-4 md:overflow-visible md:border-b-0 md:p-1"
      }
    >
      {groups.map((group, i) => (
        <div key={group.label ?? i} className={disclosure ? "block" : "flex shrink-0 md:block"}>
          {group.label && (
            <p
              id={`${uid}-g${i}`}
              className={`${disclosure ? "" : "hidden"} px-3 pb-1 text-[0.75rem] font-semibold tracking-[0.06em] text-stone-500 uppercase md:block`}
            >
              {group.label}
            </p>
          )}
          <ul
            aria-labelledby={group.label ? `${uid}-g${i}` : undefined}
            className={disclosure ? "grid" : "flex md:flex-col md:gap-0.5"}
          >
            {group.items.map((item) => (
              <li key={item.to}>
                <WorkNavLink
                  item={item}
                  current={current}
                  close={disclosure ? () => setExpanded(false) : undefined}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {aside && <div className="hidden md:block">{aside}</div>}
    </div>
  );
  return (
    <div className="md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:items-start md:gap-8 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
      <nav
        ref={menu}
        onKeyDown={(event) => {
          if (expanded && event.key === "Escape") {
            setExpanded(false);
            toggle.current?.focus();
          }
        }}
        aria-label={navLabel}
        className={
          disclosure
            ? "surface mb-4 print:hidden"
            : `-mx-4 mb-6 sm:-mx-6 md:sticky md:mx-0 md:mb-0 md:overflow-y-auto md:[scrollbar-width:thin] print:hidden ${anchors ? "sticky top-(--work-top) z-20 max-md:mb-3 max-md:bg-stone-50 md:max-h-[calc(100dvh-var(--work-top)-1rem)]" : "md:top-[5.5rem] md:max-h-[calc(100dvh-7rem)]"}`
        }
      >
        {disclosure && (
          <button
            type="button"
            ref={toggle}
            aria-expanded={expanded}
            aria-haspopup="dialog"
            onClick={() => setExpanded((open) => !open)}
            className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm"
          >
            <Icon name="menu" />
            <span className="font-semibold text-brand-800">{navLabel}</span>
            <span className="ml-auto text-stone-600">{activeItem?.label}</span>
            <Icon
              name="chevron"
              className={`size-4 shrink-0 text-brand-800 ${expanded ? "-rotate-90" : "rotate-90"}`}
            />
          </button>
        )}
        {disclosure
          ? expanded && (
              <Drawer menu title={navLabel} close={() => setExpanded(false)}>
                {links}
              </Drawer>
            )
          : links}
      </nav>
      <div className={anchors ? "min-w-0 [&_section[id]]:scroll-mt-(--section-offset)" : "min-w-0"}>
        {children}
      </div>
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

function WorkNavLink({
  item,
  current,
  close,
}: {
  item: WorkNavItem;
  current?: string;
  close?: () => void;
}) {
  const content = (
    <>
      {item.icon && <Icon name={item.icon} className="size-[18px] opacity-80" />}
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
      onClick={close}
      className={({ isActive }) =>
        close
          ? `flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-[0.95rem] wrap-anywhere ${isActive ? "bg-brand-50 font-semibold text-brand-800" : "font-medium text-stone-700"}`
          : `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`
      }
    >
      {content}
    </NavLink>
  );
}

// Anchor menus share one measured offset with scroll tracking. The header can wrap
// when the viewport, language or text size changes. On phones the tab row sticks too.
export function useSectionInView(key: string, menu: RefObject<HTMLElement>, mobileTabs = true) {
  const [current, setCurrent] = useState<string>();
  useLayoutEffect(() => {
    const nav = menu.current;
    const layout = nav?.parentElement;
    const header = document.querySelector("header");
    if (!key || !nav || !layout || !header) return;
    const sections = key
      .split(",")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => !!el);
    const narrow = window.matchMedia?.("(width < 48rem)");
    let offset = 0;
    function update() {
      const last = sections[sections.length - 1];
      const atBottom =
        window.scrollY > 0 &&
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
      const visible = sections.filter(
        (section) => section.getBoundingClientRect().top <= offset + 2,
      );
      setCurrent((atBottom ? last : (visible[visible.length - 1] ?? sections[0]))?.id);
    }
    const measure = () => {
      const height = header.offsetHeight;
      offset = height + (mobileTabs && narrow?.matches ? nav.offsetHeight : 0) + 16;
      layout.style.setProperty("--work-top", height + (narrow?.matches ? 0 : 16) + "px");
      layout.style.setProperty("--section-offset", offset + "px");
      update();
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    for (const el of [header, nav, layout, ...sections]) observer?.observe(el);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", update);
    };
  }, [key, menu, mobileTabs]);
  return current;
}
