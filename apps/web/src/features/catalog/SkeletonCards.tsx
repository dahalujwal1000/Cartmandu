import { Box } from "../../components/Skeletons";

/** How product cards are laid out on the shopping pages. */
export const CARD_GRID =
  "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4";
/** The same on the home page, whose sections hold eight cards. */
export const HOME_GRID =
  "grid gap-x-6 gap-y-7 [grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr))] max-sm:grid-cols-2 max-sm:gap-x-4";

type Props = {
  count?: number;
  grid?: string;
  /** The cards end in a button (saved items). */
  action?: boolean;
};

/** Product cards that are still loading: the photo, then the name, price and sellers under it. */
export function SkeletonCards({ count = 8, grid = CARD_GRID, action = false }: Props) {
  return (
    <div className={grid}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <Box className="aspect-square rounded-xl" />
          <div className="h-34 space-y-2.5 pt-3 sm:h-40">
            <Box className="h-4 w-4/5 rounded" />
            <Box className="h-4 w-1/2 rounded" />
            <Box className="h-5 w-2/5 rounded" />
            <Box className="h-3.5 w-3/5 rounded" />
          </div>
          {action && <Box className="mt-2 h-11 rounded-lg" />}
        </div>
      ))}
    </div>
  );
}
