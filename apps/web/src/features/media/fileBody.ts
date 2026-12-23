import { ApiError } from "../../api/client";

/** The most the server takes (MAX_BYTES in its media/service.py). */
const MAX_BYTES = 5_000_000;
/** Quick to send on any connection, so it is left alone. */
const SMALL_ENOUGH = 500_000;
const QUALITY = 0.85;

/**
 * A file as the body of a request. A photo is first made as small as the shop needs it: phones
 * take photos of 5 to 12 MB, and the server keeps a smaller copy anyway. What is still too large
 * is refused here, with the server's own code, before it costs any data.
 */
export async function fileBody(file: File, width: number, tooLarge: string) {
  const sent = file.type.startsWith("image/") ? await smallerPhoto(file, width) : file;
  if (sent.size > MAX_BYTES) {
    throw new ApiError({ title: "Too large", status: 413, detail: "Over 5 MB", code: tooLarge });
  }
  const bytes = await readBytes(sent);
  return {
    body: bytes as unknown as string, // the generated type of a binary body
    bodySerializer: (body: string) => body,
    headers: { "Content-Type": sent.type },
  };
}

/** The same photo, upright and at most `width` pixels wide. */
async function smallerPhoto(file: File, width: number): Promise<Blob> {
  if (file.size <= SMALL_ENOUGH) return file;
  try {
    // Not an <img>: our security headers allow no pictures from blob: addresses. A browser that
    // does not know "from-image" refuses it, so a photo never ends up on its side.
    const photo = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, width / photo.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(photo.width * scale);
    canvas.height = Math.round(photo.height * scale);
    const paper = canvas.getContext("2d")!;
    paper.imageSmoothingQuality = "high";
    paper.drawImage(photo, 0, 0, canvas.width, canvas.height);
    photo.close();
    // The same type as before, so a picture without a background stays without one.
    const drawn = await new Promise<Blob | null>((done) => canvas.toBlob(done, file.type, QUALITY));
    return drawn && drawn.size < file.size ? drawn : file;
  } catch {
    return file; // an old browser, or no photo at all: the server says what is wrong with it
  }
}

function readBytes(file: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error("could not read the file"));
    reader.readAsArrayBuffer(file);
  });
}
