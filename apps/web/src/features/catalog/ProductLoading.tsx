import { Box, Loading } from "../../components/Skeletons";

/** The photo's frame, the same before and after it loads. */
export const PHOTO_FRAME =
  "aspect-square w-full rounded-2xl max-md:max-h-[clamp(10rem,calc(60svh-13rem),34svh)] md:max-h-[32rem]";

/** A product page that is still loading. Phones have the name above the photo. */
export function ProductLoading({ phone }: { phone: boolean }) {
  return (
    <Loading className="space-y-3 md:space-y-8">
      <Box className="h-5 w-56 rounded" />
      {phone && <Box className="h-7.5 w-4/5 rounded" />}
      <div className="grid gap-4 md:grid-cols-2 md:gap-10 lg:grid-cols-[1.1fr_1fr]">
        <Box className={PHOTO_FRAME} />
        <div className="space-y-4 md:space-y-6">
          <div className="space-y-2">
            {!phone && <Box className="h-5 w-24 rounded" />}
            <Box className="h-11 w-4/5 rounded" />
            <Box className="h-5 w-40 rounded" />
          </div>
          <Box className="h-16 w-3/5 rounded" />
          <Box className="h-72 rounded-xl" />
        </div>
      </div>
    </Loading>
  );
}
