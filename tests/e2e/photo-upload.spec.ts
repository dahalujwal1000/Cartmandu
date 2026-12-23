import { expect, test, type Page } from "@playwright/test";

import { signIn } from "./support";

/**
 * A photo as a phone takes it: large, and lying on its side with a note (EXIF) that says how to
 * turn it. The browser makes it smaller before it is sent. jsdom cannot draw, so only this test
 * sees that the photo is still upright and still a picture.
 */
const MB = 1_000_000;

/** 4000 x 3000 pixels, red on the left and blue on the right, with the grain of a real photo. */
async function takePhoto(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 4000;
    canvas.height = 3000;
    const paper = canvas.getContext("2d")!;
    const pixels = paper.createImageData(4000, 3000);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const left = (i / 4) % 4000 < 2000;
      const grain = Math.random() * 90;
      pixels.data[i] = left ? 160 + grain : grain;
      pixels.data[i + 1] = grain;
      pixels.data[i + 2] = left ? grain : 160 + grain;
      pixels.data[i + 3] = 255;
    }
    paper.putImageData(pixels, 0, 0);
    const blob = await new Promise<Blob>((done) =>
      canvas.toBlob((b) => done(b!), "image/jpeg", 0.95),
    );
    const url = await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as string);
      reader.readAsDataURL(blob);
    });
    return url.slice(url.indexOf(",") + 1);
  });
  const jpeg = Buffer.from(base64, "base64");
  // EXIF with one entry: orientation 6, "turn a quarter clockwise". The left side becomes the top.
  const exif = Buffer.from(
    "ffe10022" +
      "457869660000" +
      "4d4d002a00000008" +
      "0001" +
      "0112000300000001" +
      "00060000" +
      "00000000",
    "hex",
  );
  return Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
}

test("a large photo from a phone is sent small and arrives upright", async ({
  page,
}) => {
  await signIn(page, "s001.seller@example.com");
  await page.goto("/seller/products/new");
  const buffer = await takePhoto(page);
  expect(buffer.length, "larger than the server takes").toBeGreaterThan(5 * MB);

  const sending = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().includes("/api/v1/media"),
  );
  await page
    .getByLabel("Add photos")
    .setInputFiles({ name: "IMG_0042.jpg", mimeType: "image/jpeg", buffer });

  const body = (await sending).postDataBuffer();
  expect(body!.length, "bytes on the way").toBeLessThan(2 * MB);
  const photo = page.getByRole("img", { name: "Photo 1" });
  await expect(photo).toBeVisible();
  const arrived = await photo.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const paper = canvas.getContext("2d")!;
    paper.drawImage(img, 0, 0);
    const colour = (y: number) => {
      const [red, , blue] = paper.getImageData(canvas.width / 2, y, 1, 1).data;
      return red! > blue! ? "red" : "blue";
    };
    return {
      upright: canvas.height > canvas.width,
      top: colour(canvas.height * 0.2),
      bottom: colour(canvas.height * 0.8),
    };
  });
  expect(arrived).toEqual({ upright: true, top: "red", bottom: "blue" });
});
