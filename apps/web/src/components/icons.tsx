/**
 * The work pages' small line icons: one stroke weight, drawn on a 24px grid, always beside a
 * word (never the only label), so they are hidden from screen readers.
 */
const PATHS = {
  chart: "M4 3v18h17M9 16v-5m5 5V5m5 11V8",
  undo: "M9 4 3 10l6 6M3 10h12a6 6 0 0 1 6 6v4",
  layers: "m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5",
  edit: "M14 5l5 5M4 20l5-1L21 7l-5-5L4 14z",
  menu: "M3 5h18M3 12h18M3 19h18",
  heart:
    "M20.8 5.8a5.4 5.4 0 0 0-7.6 0L12 7l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6L12 22l8.8-8.6a5.4 5.4 0 0 0 0-7.6Z",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3",
  bell: "M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20a2.5 2.5 0 0 0 4 0",
  globe: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20",
  plus: "M12 5v14M5 12h14",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  // The wheels are drawn as two small circles.
  cart: "M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2M8.25 19.5a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 1 0-2.5 0M15.75 19.5a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 1 0-2.5 0",
  home: "M3 10l9-7 9 7v11h-7v-7h-4v7H3z",
  chevron: "m9 6 6 6-6 6",
  ruler: "M3 17 17 3l4 4L7 21zM14 6l2 2m-5 1 2 2m-5 1 2 2m-5 1 2 2",
  box: "M21 8 12 3 3 8m18 0v8l-9 5m9-13-9 5m0 8-9-5V8m9 13v-8M3 8l9 5",
  store:
    "M4 10v10h16V10M3 6l1.5-3h15L21 6v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0V6Zm6 14v-5h6v5",
  shield: "M12 3 4.5 6v5.5c0 4.5 3.2 8.3 7.5 9.5 4.3-1.2 7.5-5 7.5-9.5V6L12 3Zm-3 9 2 2 4-4",
  scooter:
    "M3 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0m14 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 18h10M15 6h2l2.5 10M4 14h6l3 4",
  check: "m5 12.5 4.5 4.5L19 7.5",
  cross: "M6 6l12 12M18 6 6 18",
  money: "M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6.5 10v4M17.5 10v4",
  gift: "M4 11h16v10H4zM2.5 7h19v4h-19zM12 7v14m0-14C10 2 5 2.5 6 5.5 6.5 7 9 7 12 7c3 0 5.5 0 6-1.5C19 2.5 14 2 12 7",
  tag: "M3 12V4h8l10 10-8 8L3 12Zm5-4h.01",
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0",
  megaphone: "M4 10v4h3l7 4V6L7 10H4Zm14-1a4 4 0 0 1 0 6M7 14l1 5h3l-1-4",
  folder:
    "M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11Z",
  pin: "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  chat: "M4 5h16v11H9l-5 4V5Z",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4.5 4.5",
  star: "m12 3.5 2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5Z",
  flag: "M5 21V4m0 0h11l-2 4 2 4H5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4.5l3 2",
  bolt: "M13 3 5 13h6l-1 8 8-10h-6l1-8Z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return <LineIcon path={PATHS[name]} className={className} />;
}

/** The same lines for a drawing that is kept elsewhere (features/catalog/categoryIcons.json). */
export function LineIcon({ path, className = "h-5 w-5" }: { path: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d={path} />
    </svg>
  );
}
