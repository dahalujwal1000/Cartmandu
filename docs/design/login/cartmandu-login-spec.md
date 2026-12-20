# Cartmandu · Login screen — implementation spec

## Current sign-in and registration flow

The storefront opens sign-in and account creation in one dialog. On phones this is a scrollable bottom sheet. Switching forms keeps the shopping page in place and preserves the registration draft in memory until the dialog closes. Only the email address carries over to sign-in.

Direct links to `/login` and `/register` use the same controls with a shared desktop brand panel. A safe return path survives switching forms. Buyers register in one step. Sellers can start at `/register?as=seller`, enter their details or choose Google when available, then add their business name and nine-digit PAN or VAT number. Going back keeps the typed details and clears a pending Google credential.

## Original design reference

> **Paste this into Claude Code** (after copying both files into `docs/design/login/` in the repo):
>
> Implement the Cartmandu buyer login page at `/login` using `docs/design/login/cartmandu-login-spec.md` and `docs/design/login/cartmandu-login-reference.html`. Follow AGENTS.md for stack, folder structure and conventions. The HTML file is the source of truth for look and behavior; the spec wins if they disagree. Reuse existing components and tokens where they exist, don't add dependencies without asking, keep all auth API calls in one auth service module, and finish by going through the acceptance checklist in §10. Ask me before changing any backend route that already exists.

| File | What it is |
|---|---|
| `cartmandu-login-reference.html` | Standalone working prototype. Plain HTML/CSS/JS, open it in a browser. Demo stubs: OTP `123456`, any password of 8+ characters. |
| `cartmandu-login-spec.md` | This file: tokens, layout, components, behavior, API, accessibility, acceptance. |

---

## 1. Scope

**In:** buyer login at `/login`: mobile number + OTP (default), email + password, Google/Facebook entry buttons, English/नेपाली toggle, responsive layout, loading / error / success states.

**Out (link only):** sign-up `/signup`, forgot password `/forgot-password`, Seller Center login `/seller/login`, rider/admin logins, OAuth backend. Adjust paths to the real routes.

## 2. Design tokens

Port these to the project's token system (CSS variables, Tailwind theme, etc.). Names match the CSS variables in the reference (`--cm-*`).

| Token | Value | Use |
|---|---|---|
| `crimson-900` | `#9F1239` | Brand panel background, primary hover |
| `crimson-700` | `#BE123C` | Primary button, links, focus ring |
| `crimson-600` | `#B3234F` | Icon tiles on brand panel |
| `crimson-400` | `#D4587B` | Chip borders on brand panel |
| `crimson-100` | `#FCE7EC` | Success badge background |
| `blush` | `#F9D7DF` | Secondary text on brand panel |
| `focus-halo` | `#F6D5DD` | 3px halo around focused fields |
| `ink` / `ink-2` / `ink-3` | `#1C1917` / `#292524` / `#44403C` | Headings / labels / secondary controls |
| `muted` | `#57534E` | Body, hint text |
| `placeholder` | `#78716C` | Placeholders |
| `bg` | `#FAF7F2` | Page background |
| `surface` / `surface-2` | `#FFFFFF` / `#FBF8F4` | Inputs, active tab / `+977` prefix cell |
| `track` | `#EFE8DF` | Segmented control track |
| `hover` | `#F3EEE7` | Ghost button hover |
| `border-strong` | `#958C82` | Input + OTP borders (3:1 on white, don't lighten) |
| `border` / `border-soft` / `border-lang` | `#D6CCC0` / `#E3DBD0` / `#DDD5CB` | Ghost buttons / divider lines / language toggle |
| `error` | `#B91C1C` | Error text, invalid border |

**Fonts:** display = *Anek Devanagari* (600/700), UI = *Mukta* (400–700). Both cover Latin + Devanagari, which the नेपाली toggle needs. Body line-height 1.45.

| Role | Font | Size / weight / line-height |
|---|---|---|
| Wordmark | Anek Devanagari | 28 / 700 |
| Brand headline | Anek Devanagari | 40 / 600 / 1.08, letter-spacing -0.015em |
| Page title (h1) | Anek Devanagari | 36 / 600 / 1.1 (32 on phones) |
| Subtitle | Mukta | 17 / 400 |
| Labels, tabs | Mukta | 15 / 600 |
| Inputs | Mukta | 17 (OTP digits 22 / 600) |
| Buttons | Mukta | 17 / 600 (ghost 16) |
| Hints, errors | Mukta | 14 |
| Legal line | Mukta | 13 / 1.5 |

**Shape:** radius 10 (tabs), 12 (inputs, buttons, icon tiles), 14 (segmented track), pill (language toggle, chips). Fields and buttons are 52px tall, OTP boxes 56px, every touch target at least 44px. Active tab shadow `0 1px 3px rgba(28,25,23,.16)`. No gradients, no emoji, no shadowed card around the form.

## 3. Layout

```
BRAND PANEL (flex: 1 1 520px)               FORM COLUMN (fills the rest)
  [logo] Cartmandu                            < Back to store      [English | Nepali]  Seller Center >

  Namaste · Welcome back                             Log in to Cartmandu
  Shop sellers across Nepal.                         Track your orders and check out faster.
  Pay with peace of mind.                            [  Mobile number  |  Email  ]
  [] Escrow-protected payments                       Mobile number
  [] Track every step                                [+977 | 98XXXXXXXX              ]
  [] Easy returns & refunds                          [           Send OTP            ]
                                                     ------- or continue with -------
  Pay with (Cash on Delivery) (eSewa) (Khalti)       [   Google   ] [   Facebook   ]
  © 2026 Cartmandu · Kathmandu, Nepal                New to Cartmandu? Create an account
  <><><> Dhaka pattern band, 88px <><><>             (lock) By continuing, you agree to …
```

- **Desktop (≥ 1081px):** brand panel ≈ 520px wide at 1440, padding `48px 56px 140px`, content spread top / middle / bottom, pattern band pinned to the bottom. Form card max-width 420px, centered in the remaining space. Top bar padding `16px 28px`.
- **≤ 1080px:** brand panel becomes a full-width slim header (logo only, padding `16px 24px`); perks, pay-with, footer and pattern are hidden. The form comes right after.
- **≤ 560px:** top bar padding `12px 16px`, form area `16px 20px 40px`, h1 32px.
- No horizontal scroll at 320px and up.

## 4. Components (suggested split; map to the repo's structure)

| Component | Notes |
|---|---|
| `LoginPage` | Layout shell. Owns `method`, `step`, `lang`, `busy`. |
| `BrandPanel` | Static: logo, eyebrow, headline, 3 perks, pay-with chips, legal line, pattern SVG. |
| `LogoMark` | Inline SVG from the reference (pagoda roof over a basket). Also export as `logo-mark.svg` and use it for the favicon. |
| `TopBar` | Back-to-store link, `LanguageToggle`, Seller Center link. |
| `LanguageToggle` | Two buttons with `aria-pressed` inside a labelled group. |
| `MethodSwitch` | Segmented control **built from a native radio group** (`fieldset` + 2 radios, legend visually hidden). Arrow keys work for free. |
| `PhoneForm` | `+977` prefix cell + tel input, hint, error, submit. |
| `OtpForm` | Label, "Sent to +977 …" + Change, 6 `OtpInput`s, error, resend timer, submit. |
| `EmailForm` | Email, password with Show/Hide, Forgot link, Remember me, submit. |
| `FieldError` | Icon + text, `role="alert"`, linked with `aria-describedby`. |
| `SocialButtons` | Google, Facebook. **Swap in the official branded sign-in buttons** (their brand rules); the reference uses text placeholders on purpose. |
| `AuthFooter` | Sign-up line + legal line with Terms / Privacy links. |

## 5. Behavior

**State**

```
method: 'phone' | 'email'      default 'phone'
step:   'enter' | 'verify'     phone only
busy:   boolean                blocks double submits

phone/enter  --Send OTP (valid)-->          phone/verify   start resend timer, focus digit 1
phone/verify --Change-->                    phone/enter
phone/verify --6th digit or Verify (ok)-->  redirect
email        --Log in (ok)-->               redirect
```

**Phone number**
- Digits only, max 10; strip anything else as the user types. A pasted `+977 98…` drops the `977`.
- Valid = `^9\d{9}$` (Nepali mobiles; tighten to operator prefixes later if wanted).
- Invalid on submit: error "Enter a valid 10-digit mobile number starting with 9.", red border, focus the input. The error clears on the next keystroke.

**OTP**
- 6 single-digit inputs, `inputmode="numeric"`; the first has `autocomplete="one-time-code"` for SMS autofill. No `maxlength` (it breaks autofill); enforce one digit per box in JS.
- Typing a digit moves to the next box; Backspace on an empty box goes back and clears it; ← / → move; focusing a box selects its content.
- Pasting or autofilling the whole code fills all boxes from the current one.
- Auto-submits when the 6th digit is filled. Submitting with fewer shows "Enter all 6 digits."
- Wrong or expired code: "That code didn't match. Check the SMS and try again.", clear the boxes, focus box 1.
- Resend: for 30s (or `resend_after` from the API) show "Didn't get it? Resend in 0:29…", then a "Resend code" link that requests a new code and restarts the timer.

**Email + password**
- Email must look like `x@y.z`; password is required. Errors show under each field.
- Bad credentials: one **generic** message under the password, "Email or password is incorrect." Never reveal which part was wrong or whether the account exists.
- Show/Hide switches the input `type` and the button's `aria-label` ("Show password" / "Hide password"), then returns focus to the input.
- "Keep me logged in on this device" is sent as `remember`.

**Buttons while waiting:** disabled, `aria-busy="true"`, spinner + "Sending code…" / "Verifying…" / "Logging in…".

**Language:** English/नेपाली swaps every string (including aria-labels and placeholders), sets `<html lang>`, and persists in `localStorage` under `cm-lang`. All strings are in the `I18N` object in the reference; move them into the project's i18n setup. **The Nepali copy is a first draft and needs a review.**

**After login:** redirect to `?next=` only if it is a same-origin relative path (starts with `/`, not `//` or `/\`), else `/`. The success view in the reference is a demo stand-in for that redirect.

## 6. API contract (suggested; keep existing routes if the backend already has them)

| Action | Request | Success | Errors |
|---|---|---|---|
| Request OTP | `POST /api/auth/otp/request` `{ "phone": "98XXXXXXXX" }` | `202 { "resend_after": 30 }` | `422` invalid number, `429` rate-limited |
| Verify OTP | `POST /api/auth/otp/verify` `{ "phone", "code" }` | `200` + session cookie, `{ "user": {…}, "is_new": bool }` | `400` wrong or expired, `429` too many attempts |
| Email login | `POST /api/auth/login` `{ "email", "password", "remember" }` | `200` + session cookie | `401` generic, `429` |
| OAuth start | `GET /api/auth/oauth/{google,facebook}/start` | `302` to provider | — |

Backend rules: 6-digit OTP, 5-minute expiry, max 5 attempts per code, store OTPs hashed, rate-limit per phone **and** per IP, session in an `HttpOnly; Secure; SameSite=Lax` cookie (no tokens in `localStorage`), `remember` → long-lived session, otherwise short. This page logs in **buyers**; sellers, riders and admins use their own login routes (RBAC). Decide what happens when an unknown number verifies (auto-create a buyer account or send to sign-up) and report it with `is_new`.

## 7. Accessibility (must keep)

- Every input has a visible `<label>`; hints and errors are linked with `aria-describedby`; invalid fields get `aria-invalid="true"`.
- Errors are icon + text + red border (never color alone) and are announced via `role="alert"`.
- Focus is always visible: 3px `crimson-700` outline (white on the crimson panel); fields show their border + 3px halo.
- All text meets 4.5:1 with these tokens; input borders stay `#958C82` for 3:1.
- OTP boxes are labelled "Digit n of 6" inside a group labelled by "Enter the 6-digit code".
- Touch targets ≥ 44px. The spinner slows down under `prefers-reduced-motion`.
- `lang="ne"` on Nepali text shown in English mode (नमस्ते, नेपाली).

## 8. Assets

- Fonts: self-host if possible (e.g. the Fontsource packages for Mukta and Anek Devanagari), otherwise keep the Google Fonts `<link>` from the reference.
- Logo mark and Dhaka pattern: inline SVGs in the reference; copy them exactly.
- No photos. Payment names (eSewa, Khalti) are text chips, not logos.

## 9. Don't

- Don't redesign: keep the colors, spacing, copy and layout from the reference.
- Don't add gradients, emoji, or a shadowed card around the form.
- Don't use placeholder text as a label.
- Don't store auth tokens in `localStorage`.

## 10. Acceptance checklist

- [ ] Matches the reference at 1440×900, 1280×800, 768×1024 and 390×844; no horizontal scroll down to 320px.
- [ ] Phone: invalid number → error; valid → OTP step showing `+977 <number>`; timer counts down; resend works after 0:00; Change returns to step 1.
- [ ] OTP: typing, auto-advance, Backspace, arrows, paste and SMS autofill work; auto-submits; wrong code → error + cleared boxes.
- [ ] Email: validation messages, Show/Hide, generic credential error, `remember` reaches the API.
- [ ] No double submits while busy.
- [ ] English/नेपाली switches every string, survives a reload, and sets `<html lang>`.
- [ ] The whole flow works keyboard-only with visible focus; a screen reader announces errors.
- [ ] `/login?next=https://evil.example` redirects to `/`, not off-site.
- [ ] Tests added per AGENTS.md: unit tests for phone + OTP validation, one end-to-end OTP login happy path.
