# LoanShelf — Product

Project #03 of the 50 Projects Challenge (build order 2). Status: **approved by Danial on 2026-12-01**.

## One line

A photographic equipment catalogue for a shared lab: people reserve an item, a lab manager checks it out by scanning its QR label, its condition is recorded on the way out and on the way back, and every item keeps a custody history that cannot be edited.

## The problem

University labs, film societies and small production teams share expensive equipment (cameras, lenses, microscopes, audio recorders, lights). They usually track it on a spreadsheet or a paper sign-out sheet. That leads to three recurring failures:

1. **Double booking:** two people are promised the same camera for the same weekend.
2. **Unknown custody:** nobody can say who has the item now or who had it last.
3. **Disputed condition:** a lens comes back scratched and there is no record of how it left.

## Users

| User                                            | Goal                                                 | What they do in LoanShelf                                                                                                          |
| ----------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Borrower** (student, crew member)             | Get the right equipment for a shoot or an experiment | Browses the catalogue, checks availability, reserves, cancels, sees their own loans and due dates                                  |
| **Lab manager** (technician, equipment officer) | Hand equipment out and get it back intact            | Runs the desk: scans QR labels, checks items out and in, records condition, puts items into maintenance, adds items, prints labels |

The primary workflow is **reserve → check out at the desk → return with a condition report**. Everything in v1 serves that loop.

## v1 features

| #   | Feature                     | User     | Notes                                                                                                                                                                                    |
| --- | --------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | Photographic catalogue      | Both     | One card per **model** on its category spotlight, with units, free units for your dates, and a Fri/Sat/Sun strip. Search, category filter, and an only-free toggle                       |
| F2  | Date-first browsing         | Both     | The yellow date chip comes first (default: the coming weekend). Every card answers for those dates                                                                                       |
| F3  | Item page                   | Both     | Spotlight photo, unit key tags, a per-unit 14-day ribbon, specs, what is in the bag, and "Often booked with"                                                                             |
| F4  | Kit booking                 | Borrower | Add 1–5 models to a kit and book them together, all or nothing. A free unit of each model is assigned automatically. A refusal opens a dialog with the next free window and alternatives |
| F5  | My bookings and pickup pass | Borrower | Bookings grouped as with you now, coming up and past. Each has a QR pickup pass, an .ics download, and cancel before pickup                                                              |
| F6  | Desk                        | Manager  | Stats (out now, pickups today, late, being repaired) and today's agenda grouped by booking, late first                                                                                   |
| F7  | QR-assisted lookup          | Manager  | Scan a label or a pickup pass with the camera, or type a tag or pass code. It opens the unit or the booking's handover                                                                   |
| F8  | Hand over                   | Manager  | Per unit: condition going out, what is in the bag, due time. Early pickup is allowed if the unit is free; walk-ups are supported                                                         |
| F9  | Return                      | Manager  | Records the incoming condition (grade, notes, optional photo). A **Damaged** grade moves the item into maintenance                                                                       |
| F10 | Custody history             | Both     | An append-only timeline of every event on an item. Managers see names. Borrowers see their own name and "another borrower" for anyone else                                               |
| F11 | Maintenance                 | Manager  | Put an item into maintenance or bring it back. Items in maintenance cannot be reserved or checked out                                                                                    |
| F12 | Manage items                | Manager  | Add and edit items, including photo, category, location and serial number                                                                                                                |
| F13 | QR labels                   | Manager  | A printable A4 sheet of labels, each with a QR code, the asset tag and the item name                                                                                                     |
| F14 | Accounts                    | Both     | Email and password sign-in, borrower sign-up, and one-click demo sign-in as a seeded borrower or manager                                                                                 |
| F15 | Demo reset                  | —        | The public demo restores its seed data once a day. The UI says so                                                                                                                        |
| F16 | Light and dark themes       | Both     | Follows the system setting, with a manual toggle                                                                                                                                         |
| F17 | Demo tour                   | —        | In demo mode, a guide through the loop (book → hand over → take back → read the history) with a one-click switch between the seeded borrower and manager                                 |

## Business rules

- A reservation is a half-open interval `[startsAt, endsAt)`. One item can never hold two active reservations whose intervals overlap. The database enforces this.
- An item has at most one open loan at a time. The database enforces this too.
- Every loan comes from a reservation, and every reservation belongs to a booking. A walk-up checkout creates both in the same transaction.
- Catalogue entries are **models**; each physical **unit** has its own asset tag, QR label, condition and history (ADR 008).
- Reservations cannot start in the past. They last at most 14 days and can start at most 60 days ahead.
- A borrower can hold at most 3 active bookings at once, and a kit holds 1–5 models.
- Items that are in maintenance or retired cannot be reserved or checked out.
- A return ends the loan and frees the rest of its reservation window.
- An overdue loan blocks the next reservation's checkout. The desk shows the clash and does not hide it.
- Custody events are never edited or deleted.
- Times are stored in UTC and shown in the lab's time zone (`LAB_TIMEZONE`).

## Non-goals (v1)

- Multiple organisations or labs (multi-tenancy). The app serves one lab.
- An approval step for reservations. Reservations are confirmed immediately.
- Email, SMS or push notifications and reminders.
- Fines, deposits or payments.
- Kits, bundles or quantity-tracked consumables. Each record is one physical unit.
- SSO, OAuth or university directory integration.
- Calendar sync (iCal or Google).
- Offline mode or a native mobile app.
- Analytics dashboards.

## Demo data

The seed includes one lab ("Media & Imaging Lab"), 6 categories, about 24 items with real photographs (each licensed for reuse, with credits in the repo), 2 managers, 6 borrowers, and a few weeks of past loans, so that timelines, overdue items and maintenance all have something to show. All people are fictional, and the README and the login page say so.

## Done means

- The main journey (reserve → check out by tag or QR → return as damaged → maintenance → timeline) works on the live site at desktop and mobile widths, in light and dark mode, using only the keyboard.
- An automated test shows that concurrent overlapping reservations produce exactly one success.
- CI runs lint, typecheck, unit tests, integration tests on a real Postgres, and Playwright.
- The README, architecture doc and ADRs describe what was built, including its limits.
