# ADR 0023: Photo uploads for listings and reviews

- Status: Accepted (Phase 5)
- Date: 2026-12-10

## Context

Products listed with "New listing" had no photo, and reviews could not carry one (ADR 0014 left
this until storage existed). Catalogue photos are hotlinked from Unsplash or the ABO set; nothing
the platform stored came from users. An upload route is new attack surface: a file that claims to
be a photo can be a script, a polyglot, a decompression bomb, or carry the uploader's GPS position.

## Decision

1. **Raw body, no multipart.** `POST /api/v1/media?purpose=product|review` takes the photo itself
   (`image/jpeg`, `image/png`, `image/webp`), like the CSV import, so `python-multipart` is not
   needed. At most 5 MB, checked against `Content-Length` and while reading. `RequestGuard` keeps
   its 2 MB cap and NUL check everywhere else; this one path gets 5 MB and no NUL check, because
   photos are binary (ADR 0021 amended).
2. **Decode, never trust.** Pillow (roadmap decision D3) opens the bytes; the format it finds must
   equal the declared type; images over 40 megapixels are refused before decoding. The first frame
   is turned upright (EXIF orientation), converted to RGB or RGBA, and written again as WebP at
   320, 640 and 1200 px wide (never enlarged). Nothing of the original file is served: EXIF and
   GPS, comments and any bytes after the image data (polyglots) are gone.
3. **Who uploads.** Sellers upload `product` photos, buyers `review` photos; guests cannot upload.
   30 uploads a minute per user.
4. **Storage (D2).** Files live at `{MEDIA_ROOT}/{id}/{width}.webp`, a Docker volume `media-data`
   at `/data/media`. Table `media_files` keeps owner, purpose, status and size.
   `GET /api/v1/media/{id}/{width}.webp` is public (ids are random UUIDs) with
   `Cache-Control: public, max-age=31536000, immutable` and the API's `nosniff` and `default-src
   'none'` headers. A future private purpose (seller KYC documents) gets no public route.
5. **Attach by id.** A listing (`photo_ids`, at most 8, the first is the main photo) or review
   (`photo_ids`, at most 3) names uploads; another user's upload or one sent for another purpose is
   "not found". Only the seller who added a product (`products.created_by_seller_id`) can change
   its photos (`PUT /seller/offers/{id}/photos`); catalogue products keep theirs. Review photos are
   stored on the review, so a held or hidden review's photos are not listed either.
6. **Clean-up.** Uploads not attached within 24 hours, and photos removed from a listing or a
   deleted review, are deleted by the media sweep (in the API process every `MEDIA_SWEEP_MINUTES`,
   or `python -m app.jobs.media_sweep`).

7. **Smaller before it is sent** (added 2026-12-23). Phones take photos of 5 to 12 MB, which the
   limit refused and which cost mobile data for pixels that point 2 throws away. The browser now
   sends a photo over 500 KB at most 1600 px wide (2000 px for a certificate), in its own format at
   quality 0.85. The server's checks stay as they are, because anybody can call the API. A browser
   that cannot do this sends the photo as it was. It uses `createImageBitmap` with
   `imageOrientation: "from-image"`: an `<img>` of the chosen file would need `blob:` in our
   security headers, and a browser that does not know the option refuses it instead of sending the
   photo on its side.

## Consequences

- The photo of a held review can still be opened by anyone who already has its URL; it is not
  listed anywhere. Acceptable for a demo; a signed-URL scheme would close it (ADR 0042 has one, for
  photos in returns and disputes).
- One API host owns the files. Several hosts would need shared storage (S3-compatible) behind the
  same `media_service` functions.
- Backups must include the `media-data` volume (M13).

## Tests

`apps/api/tests/integration/test_media.py`: three widths, EXIF removed, small photos not enlarged,
type mismatch, text and SVG refused, polyglot re-encoded, 5 MB limit, 2 MB guard elsewhere, roles,
unknown widths, listing photos in order, another seller's upload, 8-photo limit, reorder and
remove, catalogue products, review photos and the 3-photo limit, sweep. Web: `seller.test.tsx`
("listing photos"), `reviews.test.tsx`, `photoUpload.test.tsx`; in a real browser
`tests/e2e/photo-upload.spec.ts` (a large photo is sent small and arrives upright).
