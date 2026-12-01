# LoanShelf — Design (v2, as built)

Status: **approved 2026-12-02** on the Claude Design canvas (https://claude.ai/artifact/UoLjL5DSYjwcSLqeLiZYfY). This replaces the first direction: the first build's generic dark-SaaS look (slogans, mono eyebrows, numbered steps), and a second draft whose ink-and-orange palette was too close to CoverLab.

## Direction: a camera store after hours

A graphite page where the products are the brightest thing on screen. Each product photo sits in a **spotlight** tinted by its category. One signal colour, **highlighter yellow**, marks your dates and the one next action. There are no slogans: every page opens with the thing you came to do, such as a date question, a pickup or a scan field.

How it differs from CoverLab (project 50): CoverLab is a precise instrument (ink, signal orange, IBM Plex with monospace readings, sharp corners). LoanShelf is soft and photographic (Red Hat Display/Text, no monospace, 24 px photo tiles, dark-first).

## Practices applied

- **Calm, spotlight UX:** one primary action per screen (Book, Hand over, Check in), and everything else is secondary.
- **Role-based home:** borrowers land on Browse; managers land on the desk (Today).
- **Progressive disclosure:** specs and "in the bag" sit behind disclosures, and walk-up checkout behind a disclosure on the desk.
- **Show the way:** a demo tour (book → hand over → take back → read the history) with a one-click switch between Ayesha and Omar.
- **Errors as choices:** a refused booking opens a dialog with the next free window and free alternatives.

## Tokens (`src/app/globals.css`)

| Token                          | Dark (default)                    | Light                             | Use                                                                     |
| ------------------------------ | --------------------------------- | --------------------------------- | ----------------------------------------------------------------------- |
| `--bg`                         | `#0D0F12`                         | `#F3F4F6`                         | Page                                                                    |
| `--surface` / `--raised`       | `#171A20` / `#1F232A`             | `#FFFFFF` / `#ECEEF2`             | Panels, cards / menus, tour                                             |
| `--line`                       | `#2A2F37`                         | `#D9DDE4`                         | Borders                                                                 |
| `--text` / `--muted`           | `#EEF0F3` / `#9AA3AF`             | `#111318` / `#5B6370`             | Text                                                                    |
| `--signal`                     | `#FFE15A`                         | `#FFE15A`                         | Date chip, primary buttons, your range, current step (always as a fill) |
| `--signal-text`                | `#FFE15A`                         | `#111318`                         | Text that would be yellow on dark (yellow text on white fails contrast) |
| `--free` / `--busy` / `--late` | `#5BD394` / `#F2B45A` / `#FF8A7A` | `#157A44` / `#8A5A00` / `#B3261E` | Status, always with a word                                              |

Category spotlights (`[data-cat]`): radial gradient from a light centre through a tint to a deep edge (dark) or a soft edge (light). Product photos are cut-outs on white, blended with `multiply`, so they sit on the tint.

| Category       | Tint             | Key-tag chip |
| -------------- | ---------------- | ------------ |
| Cameras        | clay `#E7B9A6`   | `#5A3328`    |
| Lenses         | sky `#A9BEE6`    | `#2A3C63`    |
| Audio          | mint `#A6D9BC`   | `#24533F`    |
| Lighting       | butter `#F1D777` | `#5A4A14`    |
| Grip & Support | sand `#D6C9AE`   | `#4F4636`    |
| Microscopy     | lilac `#C9B5EC`  | `#463566`    |

**Type:** Red Hat Display 700/900 for headings (tight tracking), Red Hat Text 400–700 for everything else, tabular figures for times. **Shape:** 24 px photo tiles, 14 px buttons, 7/14 px key tags (a keyring tag with a hole). **Motion:** button press, tray and dialog; `prefers-reduced-motion` turns it off.

## Components

| Component          | File                        | Notes                                                                           |
| ------------------ | --------------------------- | ------------------------------------------------------------------------------- |
| Spot (photo tile)  | `components/spot.tsx`       | Spotlight + cut-out photo; `dim` for items in repair; thumb sizes for lists     |
| KeyTag, GradeBadge | `components/spot.tsx`       | Asset tag as a keyring tag; condition badge                                     |
| DateRange          | `components/date-range.tsx` | Yellow chip + popover; writes `?from&to` so pages answer for the dates          |
| KitTray, BookForm  | `components/kit-tray.tsx`   | Floating kit bar; booking form + conflict dialog (`role="alertdialog"`)         |
| Tour               | `components/tour.tsx`       | Demo only; cookie-driven steps; switch role in one click                        |
| Condition picker   | `components/forms.tsx`      | Radix radio cards with hints (like new, light wear, works marked, needs repair) |
| Scanner            | `components/scanner.tsx`    | BarcodeDetector or ZXing; opens tags and pickup passes                          |

## Screens

Browse (`/`), Item (`/models/[slug]`), Booking and pickup pass (`/bookings/[code]`), My bookings (`/me`), Desk (`/desk`: stats, agenda, handover and check-in), QR labels (`/desk/labels`), Sign in. Mockups of each are on the canvas; screenshots of the build are in `docs/qa/screens/`.

## Accessibility

A keyboard path covers the whole loop (an e2e test books with Tab and Enter only). Focus shows a 2 px yellow ring. Status is never shown by colour alone. Icon buttons have labels. Live regions announce the kit and toasts. Text contrast is AA in both themes (yellow is used only as a fill behind dark text, or as `--signal-text`). axe runs in e2e on the main screens.
