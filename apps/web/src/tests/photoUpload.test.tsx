import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Photo } from "../features/media/api";
import { PhotoPicker } from "../features/media/PhotoPicker";
import { KycCard } from "../features/seller/KycCard";
import { json, mockApi } from "./mockApi";

/** Photos on their way to the shop: made smaller, sent one by one, removed meanwhile. That a real
 * browser keeps them upright is in tests/e2e/photo-upload.spec.ts. */

const MB = 1_000_000;
const photo = (bytes: number, name = "kettle.jpg", type = "image/jpeg") =>
  new File([new Uint8Array(bytes)], name, { type });

/** jsdom cannot draw: this plays a browser that can. Returns the sizes it was asked to draw. */
function browserThatDraws(taken: { width: number; height: number }, bytes: number) {
  const drawn: [number, number][] = [];
  const read = vi.fn(() => Promise.resolve({ ...taken, close: () => undefined }));
  vi.stubGlobal("createImageBitmap", read);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: () => undefined,
  } as unknown as null);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    done,
    type,
  ) {
    drawn.push([this.width, this.height]);
    done(new Blob([new Uint8Array(bytes)], { type }));
  });
  return { drawn, read };
}

const stored = (id: string) => ({
  id,
  url: `/api/v1/media/${id}/1200.webp`,
  thumb: `/api/v1/media/${id}/640.webp`,
  width: 1200,
  height: 900,
});

function Picker() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  return (
    <PhotoPicker target="product" max={3} value={photos} onChange={setPhotos} label="Photos" />
  );
}

const show = (part: React.ReactElement) =>
  render(<QueryClientProvider client={new QueryClient()}>{part}</QueryClientProvider>);

const sent = (requests: Request[]) => requests.filter((r) => r.method === "POST");
const bytesOf = async (request: Request) => (await request.clone().arrayBuffer()).byteLength;

describe("photos on their way to the shop", () => {
  beforeEach(() => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });

  it("makes a large photo smaller before it is sent", async () => {
    const { drawn } = browserThatDraws({ width: 4000, height: 3000 }, 300_000);
    const { requests } = mockApi({ "POST /api/v1/media": () => json(stored("m1"), 201) });
    show(<Picker />);

    await userEvent.upload(screen.getByLabelText("Add photos"), photo(9 * MB));

    expect(await screen.findByRole("img", { name: "Photo 1" })).toBeVisible();
    expect(drawn).toEqual([[1600, 1200]]);
    expect(await bytesOf(sent(requests)[0]!)).toBe(300_000);
    expect(sent(requests)[0]!.headers.get("Content-Type")).toBe("image/jpeg");
  });

  it("leaves a photo alone that is small already", async () => {
    const { read } = browserThatDraws({ width: 1200, height: 900 }, 100_000);
    const { requests } = mockApi({ "POST /api/v1/media": () => json(stored("m1"), 201) });
    show(<Picker />);

    await userEvent.upload(screen.getByLabelText("Add photos"), photo(200_000));

    expect(await screen.findByRole("img", { name: "Photo 1" })).toBeVisible();
    expect(read).not.toHaveBeenCalled();
    expect(await bytesOf(sent(requests)[0]!)).toBe(200_000);
  });

  it("sends the photo as it is when the browser cannot make it smaller", async () => {
    const { requests } = mockApi({ "POST /api/v1/media": () => json(stored("m1"), 201) });
    show(<Picker />);

    await userEvent.upload(screen.getByLabelText("Add photos"), photo(2 * MB));

    expect(await screen.findByRole("img", { name: "Photo 1" })).toBeVisible();
    expect(await bytesOf(sent(requests)[0]!)).toBe(2 * MB);
  });

  it("does not spend data on a photo that would be refused", async () => {
    const { requests } = mockApi();
    show(<Picker />);

    await userEvent.upload(screen.getByLabelText("Add photos"), photo(9 * MB));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This photo is too large. Choose one under 5 MB.",
    );
    expect(sent(requests)).toHaveLength(0);
  });

  it("says which photo is on its way, and forgets one that is removed meanwhile", async () => {
    const answers: (() => void)[] = [];
    mockApi({
      "POST /api/v1/media": () =>
        new Promise((done) => answers.push(() => done(json(stored(`m${answers.length}`), 201)))),
    });
    show(<Picker />);
    const files = [photo(10, "a.jpg"), photo(10, "b.jpg")];

    await userEvent.upload(screen.getByLabelText("Add photos"), files);
    expect(await screen.findByText("Uploading 1 of 2…")).toBeVisible();
    await waitFor(() => expect(answers).toHaveLength(1));
    act(() => answers[0]!());
    expect(await screen.findByText("Uploading 2 of 2…")).toBeVisible();
    await userEvent.click(await screen.findByRole("button", { name: "Remove photo 1" }));
    await waitFor(() => expect(answers).toHaveLength(2));
    act(() => answers[1]!());

    expect(await screen.findByLabelText("Add photos")).toBeEnabled();
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(screen.getByRole("img")).toHaveAttribute("src", stored("m2").thumb);
  });

  it("makes the photo of a certificate smaller too, but keeps its small print", async () => {
    const { drawn } = browserThatDraws({ width: 3000, height: 4000 }, 700_000);
    const { requests } = mockApi({
      "GET /api/v1/seller/kyc-document": () => json(null),
      "POST /api/v1/seller/kyc-document": () =>
        json({ content_type: "image/webp", uploaded_at: "2026-12-11T05:00:00Z" }, 201),
    });
    show(<KycCard />);

    await userEvent.upload(await screen.findByLabelText(/^Certificate file/), photo(7 * MB));
    await userEvent.click(screen.getByRole("button", { name: "Upload certificate" }));

    expect(await screen.findByText(/^On file: photo/)).toBeVisible();
    expect(drawn).toEqual([[2000, 2667]]);
    expect(await bytesOf(sent(requests)[0]!)).toBe(700_000);
  });
});
