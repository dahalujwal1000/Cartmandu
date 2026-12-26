import { Box, Loading } from "../../components/Skeletons";

/** The photo's frame, the same before and after it loads. On a phone it comes first and goes from
 * edge to edge; its height there is in styles/phone.css. */
export const PHOTO_FRAME = "photo-first aspect-square w-full md:max-h-[32rem] md:rounded-2xl";

/** A product page that is still loading. Phones have the photo first, then the price. */
export function ProductLoading({ phone }: { phone: boolean }) {
  return (
    <Loading className="md:space-y-8">
      {!phone && <Box className="h-5 w-56 rounded" />}
      <div className="grid gap-4 md:grid-cols-2 md:gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div className="min-w-0">
          <Box className={PHOTO_FRAME} />
        </div>
        <div className="space-y-4 md:space-y-6">
          {phone && <Box className="h-16 w-3/5 rounded" />}
          <div className="space-y-2">
            {!phone && <Box className="h-5 w-24 rounded" />}
            <Box className="h-11 w-4/5 rounded" />
            <Box className="h-5 w-40 rounded" />
          </div>
          {!phone && <Box className="h-16 w-3/5 rounded" />}
          <Box className="h-72 rounded-xl" />
        </div>
      </div>
    </Loading>
  );
}
