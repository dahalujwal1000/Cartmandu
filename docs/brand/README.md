# Cartmandu logo kit (Himal Cart)

Palette taken from the live site: Indigo #1F1F4E (navbar), Indigo 600 #2E3192 (buttons), Gold #E8A947 (accent and CTA), Hero teal #14475C, Paper #F6F3EC, Lilac #D9D9EC, Ink #1C1C28. Theme colour #1D1E47. Wordmark: Merriweather 700, same as the site headings.
All text is outlined to paths, so the SVGs look the same everywhere with no fonts installed.
Snow caps are real cut-outs, so the logo takes the colour of whatever it sits on.

## Which file where
| Background | Use |
|---|---|
| White, paper, light | `logo/cartmandu-lockup-light.svg` (or `stacked-light`) |
| Indigo, deep teal, dark | `logo/cartmandu-lockup-dark.svg` (or `stacked-dark`) |
| Gold backgrounds (like the Start shopping button) | `*-indigo.svg` |
| Receipts, stamps, 1-colour print | `*-black.svg` |
| Photos, mid-tone or busy backgrounds | `*-white.svg` |

| Job | File |
|---|---|
| Website header | `logo/cartmandu-lockup-light.svg` |
| Square spaces (splash, profile) | `logo/cartmandu-stacked-*.svg` |
| Symbol only | `mark/cartmandu-mark-*.svg` |
| Browser tab | `favicon/favicon.svg` + `favicon/favicon.ico` (see `head-snippet.html`) |
| Phone home screen | `icons/apple-touch-icon.png`, `icons/icon-192.png`, `icons/icon-512.png` |
| Android adaptive icon | `icons/icon-maskable-512.png` |
| App stores | `icons/cartmandu-app-icon-square-1024.png` |
| Social profile | `social/cartmandu-avatar-*-1024.png` (safe to crop to a circle) |
| Link previews | `social/og-image-dark.png`, `og-image-light.png` (1200x630) |
| Page header on socials | `social/cover-1500x500-dark.png` |

## Rules
- Clear space: one wheel's width on every side.
- Lockup never narrower than 120 px; below 48 px use the mark, below 32 px use the favicon version.
- At a festival the shop's own header may hang a small ornament on the cart (`LogoOrnament.tsx`: a kite, a diya, a Santa hat). The logo under it keeps its shape, its colours and its sun, and the ornament stands still. Everywhere else the logo stays plain: footer, sign-in, documents, seller, rider and admin screens, app icon and favicon.
- Do not put it on red, recolour the sun, add shadows or gradients, or stretch it.
- Favicon: the SVG is transparent and switches to Paper in dark tabs; ICO and PNG use an Indigo tile so they read on any tab colour.
