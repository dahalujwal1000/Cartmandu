import { Box } from "../../components/Skeletons";
import { fillRows, type Room, useColumns } from "../../hooks/useColumns";
import { type CardRows, LoadingGrid } from "./CardGrid";

type Props = {
  /** At least this many: the last row is filled. */
  count?: number;
  /** Where the cards will stand (hooks/useColumns.ts). */
  room?: Room;
  rows?: CardRows;
  /** The cards end in a button (saved items). */
  action?: boolean;
};

/** Product cards that are still loading: the photo, then the name, price and sellers under it. */
export function SkeletonCards({ count = 8, room = "page", rows, action = false }: Props) {
  const shown = fillRows(count, useColumns(room));
  return (
    <LoadingGrid rows={rows}>
      {Array.from({ length: shown }, (_, i) => (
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
    </LoadingGrid>
  );
}
