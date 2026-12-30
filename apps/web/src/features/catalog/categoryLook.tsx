import { Icon, LineIcon } from "../../components/icons";
import shortNames from "../../i18n/categoryShort.json";
import icons from "./categoryIcons.json";

/*
 * How categories look on the page of all categories. The Android app packs both files as well.
 * An icon is the lines of an SVG on a grid of 24, by the slug of the category. Most are Tabler
 * Icons (MIT, public/icons/MIT-tabler.txt); curtain, dress, kurta, topi and cap are our own.
 */
const PATHS = new Map(Object.entries(icons));
const SHORT = new Map(Object.entries(shortNames));

/** The name under an icon in the narrow rail. By the full name, so that a category that an admin
 * renames is called what it is called now. */
export const railName = (name: string) => SHORT.get(name) ?? name;

/** A new subcategory has the icon of its main category, a new main category a box. */
export function CategoryIcon({
  slug,
  main,
  className,
}: {
  slug: string;
  main: string;
  className?: string;
}) {
  const path = PATHS.get(slug) ?? PATHS.get(main);
  return path ? (
    <LineIcon path={path} className={className} />
  ) : (
    <Icon name="box" className={className} />
  );
}
