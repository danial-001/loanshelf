# LoanShelf

Book lab equipment by the date, collect it with a QR pickup pass, and see every handover in a history nobody can rewrite. Two people can never book the same camera for the same time: **the database guarantees it, not the UI.**

**Live demo:** https://loanshelf.vercel.app (sign in with one click as Ayesha or Omar) · **Part of:** the 50 Projects Challenge (#03, build 2 of 50)
All people, bookings and history in the demo are **fictional**. Product photos are real, licensed images of each model (see [credits](public/catalogue/CREDITS.md)).

![Browse: gear free this weekend](docs/qa/screens/browse-dark.png)

## What it does

- **Date-first browsing.** Pick when you need gear and every card answers for those dates: "3 of 4 free", a Fri/Sat/Sun strip, or "Free from Mon".
- **Kits, all or nothing.** Add a camera, lens and tripod to your kit and book them together. A free unit of each model is assigned for you. If one is taken, nothing is booked.
- **A refusal you can act on.** If someone books the last unit first, a dialog offers the next window when your whole kit is free and other free models in the same category.
- **QR pickup pass.** Each booking has a pass (`BK-7Q4MX`) with a QR code and a calendar file. Scanning it at the desk opens the handover.
- **The desk.** Stats (out now, pickups today, late, being repaired), today's agenda grouped by kit with late returns first, and a handover per unit: condition, what is in the bag, due time. Check-ins with a Damaged grade send the unit for repair.
- **History you can trust.** Every booking, handover, return and repair is written to an append-only ledger. Borrowers see their own name and "another borrower" for everyone else.
- **Demo tour.** Book as Ayesha, switch to Omar at the counter in one click, hand over, take back, and read the history.

| Item page                              | Desk                                   |
| -------------------------------------- | -------------------------------------- |
| ![Item](docs/qa/screens/item-dark.png) | ![Desk](docs/qa/screens/desk-dark.png) |

## The decision: Postgres refuses overlapping bookings

A naive booking flow checks "is it free?" and then inserts. Two requests that arrive together both pass the check, and both are confirmed. Serverless hosting makes this more likely, because many copies of the app run at once. LoanShelf puts the rule in the database ([ADR 001](docs/adr/001-database-enforced-booking-invariants.md)):

```sql
ALTER TABLE "Reservation"
  ADD COLUMN period tstzrange GENERATED ALWAYS AS (tstzrange("startsAt", "endsAt", '[)')) STORED,
  ADD CONSTRAINT reservation_no_overlap
    EXCLUDE USING gist ("itemId" WITH =, period WITH &&)
    WHERE (status IN ('BOOKED', 'CHECKED_OUT'));
CREATE UNIQUE INDEX loan_one_open_per_item ON "Loan"("itemId") WHERE "returnedAt" IS NULL;
```

Kits build on it ([ADR 008](docs/adr/008-models-units-and-kit-bookings.md)): one transaction picks the best free unit of each model and inserts its reservation. If another request takes that unit first, Postgres raises `23P01`, the whole kit rolls back, and the service tries again with a fresh pick. Only when a model has no free unit left does the borrower see the conflict, together with the next window when every item in the kit is free.

**Evidence (integration tests against a real Postgres, `tests/integration`):**

- 10 simultaneous single bookings of one unit: exactly 1 succeeds and 9 get `RESERVATION_CONFLICT`.
- 10 borrowers race for the last unit of a model with kits: exactly 1 booking exists afterwards.
- 3 simultaneous kits for a model with 3 units: each gets a different unit.
- A kit where one model is taken books nothing: no booking, reservation or history row.
- An early pickup that would overlap someone else is refused by the constraint.
- Updating or deleting a custody event raises an error, from the trigger ([ADR 002](docs/adr/002-append-only-custody-ledger.md)).

## Tech stack

| Layer | Choice                                                                                                                                     |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| App   | Next.js 16 (App Router, Server Components, Server Actions, Route Handlers), React 19, TypeScript                                           |
| Data  | PostgreSQL 17, Prisma 7 with the `pg` driver adapter, hand-written SQL for the constraints and trigger                                     |
| Auth  | Own database sessions: argon2id passwords, hashed session tokens, login throttling ([ADR 003](docs/adr/003-database-sessions.md))          |
| UI    | Tailwind CSS 4 + a small CSS design system, Radix UI (Dialog, Popover, RadioGroup, Toast, DropdownMenu), Red Hat Display/Text              |
| QR    | `qrcode` for labels and passes; `BarcodeDetector` or ZXing for the in-app scanner ([ADR 005](docs/adr/005-qr-links-and-in-app-scanner.md)) |
| Tests | Vitest (unit + integration on Postgres), Playwright (Chromium, WebKit, Firefox in CI), axe-core                                            |

## Architecture

```
app (pages, Server Actions, Route Handlers)
  -> server/services   business rules, one transaction per action, custody events, typed DomainErrors
     -> domain          pure functions: intervals, kit policy, next free window, availability
     -> Prisma          -> PostgreSQL (exclusion constraint, partial unique index, immutable-ledger trigger)
```

Only the services write to the database, and every service function checks a policy for the actor ([ADR 004](docs/adr/004-service-layer-with-server-actions.md)). Full details: [docs/02-architecture.md](docs/02-architecture.md). Design system: [docs/03-design.md](docs/03-design.md). QA: [docs/04-qa.md](docs/04-qa.md).

**Data model:** `Category` → `Model` (what you browse) → `Item` (a physical unit with an asset tag, QR label, condition and history). `Booking` (the kit and its pass) → `Reservation` (one unit, one window) → `Loan` (handover and return) → `ConditionReport`. `CustodyEvent` is the append-only ledger.

## Run it locally

Needs Node 24, Docker and npm. On Windows, set `$env:NODE_OPTIONS='--use-system-ca'` if your network inspects TLS.

```powershell
Copy-Item .env.example .env   # then set CRON_SECRET (32+ chars) and DEMO_PASSWORD
npm install
npm run db:up                 # Postgres 17 on localhost:5433
npm run db:migrate
npm run db:seed               # 13 models, 35 units, 4 weeks of fictional history
npm run dev                   # http://localhost:3000, then "Book gear as Ayesha"
```

| Command            | What it runs                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------ |
| `npm test`         | Unit tests (no database)                                                                   |
| `npm run test:int` | Integration tests on a disposable `*_test` database                                        |
| `npm run test:e2e` | Playwright against a production build on port 3100 (`BASE_URL=<url>` to test a deployment) |
| `npm run db:reset` | Restore the local demo data (keeps the schema and constraints)                             |

Every environment variable is described in [.env.example](.env.example). Times are stored in UTC and shown in `LAB_TIMEZONE` (default `Asia/Karachi`).

## Limits

- **Hosting:** Vercel (Hobby, functions in Singapore) + Neon Postgres (free tier, Singapore) + Vercel Blob for uploaded photos. Neon pauses when idle, so the first request after a pause is slower. The demo data resets every day at 01:00 UTC.
- One lab per deployment (no multi-tenancy), no approval step, no email or SMS reminders, no fines, no SSO, 2FA or password reset by email.
- Borrowers book models, not specific units. Managers see and act on units.
- The camera scanner needs HTTPS and camera permission; typing a tag or pass code always works. It has not yet been tested on a physical phone.
- A photo uploaded during a failed transaction can be left orphaned in storage.

## Credits

Product photographs come from Wikimedia Commons under public domain, CC BY or CC BY-SA licences, credited per file in [public/catalogue/CREDITS.md](public/catalogue/CREDITS.md) and on each item page.
