# Product photos implementation plan

**Goal:** up to five real photos per ABO product, with swipe on phones and zoom everywhere.

**Spec:** `docs/superpowers/specs/2026-12-22-product-photos-design.md`

**How it runs:** inline, tests first, uncommitted until the owner has tried it.

## Constraints

- No new dependency. No API, OpenAPI or migration change.
- English and Nepali strings, usable at 360 px, 44 px targets, WCAG 2.1 AA.
- `ProductPage.tsx` shrinks: the gallery moves to its own file.
- New strings and tests go in their own block and file, away from the uncommitted carousel work.

## Review focus

- A photo that fails to load, on the page and in full screen.
- Back, Escape or a double click on close must never leave the product page.
- A double tap must not zoom in and straight out again.
- Turning the phone must stay on the same photo.
- Keyboard focus must not stay on a photo that is no longer on screen.

## Tasks

- [x] **1. Photos.** `scripts/build_abo_catalogue.py`: `pick_photos(main_id, other_ids, dims, skip)
  -> list[str]`, `Candidate.photos`, `data/catalogue/abo_photo_skips.json`. Tests:
  `tests/unit/test_abo_photos.py`, `tests/unit/test_catalogue_files.py`.
- [x] **2. Packaging and docs of the data.** `infra/railway/package.sh`, README, Makefile,
  `data_sources.md`, `phase-status.md`, attribution.
- [x] **3. `ProductImage`.** New `size="screen"` (whole photo, no frame) and `onFail`; `loading` is
  written before `src`, or Safari and Firefox ignore it.
- [x] **4. `PhotoStrip`.** `{ index, onIndex, onMove, label, children }`: scroll snap; keeps `index`, the
  scroll position and the focused photo in step.
- [x] **5. `ProductGallery`.** `{ images }`: strip, badge, small photos, credit, opens the viewer
  with the history state `photoViewer`.
- [x] **6. `PhotoViewer`.** `{ photos, index, onIndex, onFail, page }`: dialog, close and Back, arrows, zoom.
- [x] **7. Strings, `DESIGN.md`, `docs/user-guide.md`.**
- [x] **8. Dev database.** Only `products.images` of the ABO products, matched on `external_ref`.
- [x] **9. Checks.** Web, API catalogue tests, `make lint`, production build, end-to-end; a real
  browser at 360, 390 and 1440 px in English and Nepali with axe, keyboard, Back and slow data.

Web tests live in `apps/web/src/tests/productGallery.test.tsx`; one end-to-end test covers swipe,
zoom, Back and axe on a phone.
