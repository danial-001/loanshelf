# LoanShelf — Design direction

Status: **approved 2026-12-01**. LoanShelf must look nothing like CoverLab (a dark, tool-dense canvas editor set in IBM Plex). LoanShelf is a **catalogue**: photography first, calm, editorial, closer to a museum collection or a camera-rental shop than to a dashboard.

## Personality

"The equipment cage, beautifully labelled." It feels cool, precise and tactile, like a well-run lab store room. It deliberately avoids the warm-cream-and-serif look common in generated designs. Asset tags look like real luggage tags or Dymo labels. Photos carry the page, and the chrome stays quiet.

## Typography

| Role | Font | Use |
|---|---|---|
| Display | **Bricolage Grotesque** (variable, opsz/width) | Page titles, item names on the item page, empty-state headlines |
| UI / body | **Geist Sans** (or Inter Tight if Geist is unavailable) | Everything else |
| Tags and data | **Geist Mono** | Asset tags (`LS-0042`), serial numbers, times in the timeline |

Self-host the fonts through `next/font`. No CDN.

## Colour

Define every colour as a CSS custom property, with Tailwind theme tokens mapped onto those variables. Provide both themes.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#EEF1EE` cool grey-green | `#101614` green-black | Page background |
| `--card` | `#FAFBF9` | `#18201D` | Cards, panels |
| `--ink` | `#14201C` | `#E6ECE8` | Primary text |
| `--ink-muted` | `#5A6762` | `#9AA8A2` | Secondary text |
| `--line` | `#D6DDD9` | `#26312D` | Borders |
| `--accent` | `#1F5E4E` deep "lab green" | `#79C2AA` | Primary buttons, focus ring, links |
| `--tag` | `#F4C430` label yellow | `#E2B42A` | Asset-tag chips, QR label sheet |
| status: available | `#2E7D4F` | `#6FCF97` | |
| status: reserved | `#B7791F` | `#F2B866` | |
| status: out | `#2B6CB0` | `#7DB3F0` | |
| status: maintenance | `#B4372F` | `#F08A80` | |

Every text and background pair must reach WCAG AA (4.5:1 for body text). Status is never conveyed by colour alone: each chip has an icon and a word.

## Layout and key screens

- **Catalogue (`/`):** sticky filter bar (search, category pills, "Available between" date-range popover). Responsive photo grid: 1 column under 640 px, then 2, 3, and 4 columns from 1280 px. Cards use 4:3 photos on a soft neutral background, the name, brand and model, an asset-tag chip, and a status chip.
- **Item (`/items/[tag]`):** large photo on the left (stacked on mobile). On the right: name (display face), specs list, asset tag, a **14-day availability strip** (one cell per day, hatched where booked), and the reserve form. Below: the **custody timeline**, a vertical line with an icon, actor, time and condition grade for each event, newest first.
- **My loans (`/me`):** three sections (Now, Upcoming, Past). Each row has a small photo, the dates, and a cancel action where allowed.
- **Desk (`/desk`, manager):** a scanner card at the top (camera button and tag field). Below it, four columns that stack on mobile: Pickups today, Returns today, Overdue, In maintenance. Scanning opens a **side sheet** for the item with the Check out or Return form. Condition grades are four large radio cards (Excellent, Good, Fair, Damaged).
- **Labels (`/desk/labels`):** print stylesheet. An A4 grid of 3 × 8 labels, each with a QR code, the asset tag in mono on a yellow band, and a truncated item name.
- **Login:** split screen with a collage of catalogue photos on one side. On the other: the form and two demo buttons, "Explore as a borrower" and "Run the desk as a manager". A small "Demo data resets daily" note sits below.

## States

Every list has a designed **empty** state (an illustration-free headline in Fraunces and one sentence), a **loading** state (skeleton cards with the photo ratio kept), and an **error** state (plain explanation and a retry). Form errors appear inline under the field and in a summary at the top. A reservation conflict gets its own message that names the next free window.

## Motion

Keep motion subtle: 150–200 ms opacity and transform transitions, the side sheet sliding in, and a status-chip crossfade after an action. Everything respects `prefers-reduced-motion`.

## Accessibility

- Keyboard path for the whole journey. The tag field replaces the camera.
- Visible focus ring (2 px `--accent`, offset).
- `aria-live="polite"` announcements for "Checked out to …", "Returned", and conflicts.
- Tap targets of at least 44 px. Labels on every input. Photos have alt text from item data.
