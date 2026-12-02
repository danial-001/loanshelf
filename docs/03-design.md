# LoanShelf design system (v3, clean light)

Status: **approved 2026-12-02** by Danial ("Clean light SaaS"). It replaces v2, the dark "camera store after hours" direction with yellow accents and Red Hat fonts, which he found too heavy and decorative for a working lab tool.

## Principles

- **Quiet tool, loud content.** White surfaces, thin grey borders, one blue accent. The product photos and the availability are what you look at.
- **Answer the question on the card.** Every equipment card says whether it is free for your dates ("2 of 3 free", "Free from Mon") and shows a three-day strip.
- **Plain words.** No slogans or eyebrows. Buttons say what they do: "Add", "Book both", "Hand over LS-0004".
- **Light by default.** A dark theme exists behind the header toggle and is remembered per browser. The system setting does not switch it on.

## Tokens (`src/app/globals.css`)

| Token                          | Light               | Dark          | Use                                         |
| ------------------------------ | ------------------- | ------------- | ------------------------------------------- |
| `--bg`                         | `#f7f8fa`           | `#0b0c0e`     | Page                                        |
| `--surface`                    | `#ffffff`           | `#141518`     | Cards, header, tables                       |
| `--line`                       | `#e5e7eb`           | `#26282c`     | Borders and dividers                        |
| `--text`                       | `#0b0d12`           | `#edeef0`     | Body text                                   |
| `--muted`                      | `#6b7280`           | `#9ca0a8`     | Secondary text                              |
| `--accent`                     | `#2f5bea`           | `#6e8bff`     | Primary buttons, selection, focus, links    |
| `--tile`                       | `#f1f2f4`           | `#e9eaed`     | Photo tiles (photos are multiplied onto it) |
| `--free` / `--busy` / `--late` | green / amber / red | lighter tints | Availability and status                     |

Type: **Geist** for text, **Geist Mono** only for asset tags and pass codes. Sizes: 26 px page titles, 15–16 px section titles, 14 px body, 12–13 px meta. Radius 8–12 px, shadows at most `0 1px 2px`.

## Components

- **Header:** wordmark, role-specific nav (Browse / My bookings, or Today / Inventory / QR labels / People), search (equipment for borrowers, tag or pass code for managers), theme toggle, account menu or Sign in / Sign up.
- **Page head:** title, one muted line of facts, actions on the right (date range, "Add equipment").
- **Filters:** category chips and an "Available only" switch.
- **Equipment card:** photo tile with a unit-count badge, name, spec, three-day strip, footer with status and an Add button.
- **Kit tray:** a bar at the bottom while you have items in your kit, with "Book it" / "Book both" / "Book all N".
- **Item page:** photo card, unit tags, a 14-day availability ribbon per unit, specs and "in the bag" disclosures, "Often booked with", and the unit's history as a timeline.
- **Pickup pass:** QR code, code, name, item count and times.
- **Desk:** four stat tiles, today's agenda, and a handover stepper per unit with condition grades.
- **People:** a table of accounts with role badges and a Make manager / Make borrower button.
- **Auth:** a centred card on the page background; sign-up explains when the account will become the lab manager.

## Accessibility

Axe (WCAG 2 A/AA) runs on sign-in, sign-up, browse, item, my bookings, desk and people in the e2e suite. Focus rings use the accent colour; every icon button has a label; status is never colour-only (always a word next to the dot).
