import { useTranslation } from "react-i18next";

/** Small photos that open in full size. `alt` is a text with a {{number}} that says whose they are. */
export function PhotoLinks({
  photos,
  alt,
}: {
  photos: { url: string; thumb: string }[];
  alt: string;
}) {
  const { t } = useTranslation();
  if (photos.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {photos.map((photo, index) => (
        // The address of a private photo changes each time it is read; its place does not.
        <li key={index}>
          <a href={photo.url} target="_blank" rel="noreferrer" className="block rounded-lg">
            <img
              src={photo.thumb}
              alt={t(alt, { number: index + 1 })}
              loading="lazy"
              className="h-20 w-20 rounded-lg border border-stone-200 object-cover"
            />
          </a>
        </li>
      ))}
    </ul>
  );
}
