# LoanShelf — Architecture

Status: **approved by Danial on 2026-12-01** (single Next.js app + PostgreSQL; defaults for host, auth, QR, photos, roles accepted). Versions are "current stable at build time"; the builder checks official docs before using an API (Next.js and Prisma both changed significantly in 2025–2026).

## Overview

One Next.js (App Router, TypeScript) application deployed on Vercel. Pages are React Server Components that read through a **service layer**; forms call **Server Actions** that call the same services. The services own every business rule and run every state change in a **Postgres transaction** through Prisma. Postgres itself enforces the two invariants that matter most (no overlapping reservations, one open loan per item) so that a bug or a race in application code cannot break them.

## Diagram

```mermaid
flowchart LR
  subgraph Browser
    UI[Pages + forms]
    Scan[QR scanner]
  end
  subgraph Vercel["Next.js on Vercel"]
    RSC[Server Components\nread pages]
    SA[Server Actions\nmutations]
    RH[Route Handlers\n/api/health, /api/v1, /api/cron]
    MW[Auth guard\nsession lookup]
    SVC[Services\nrules + transactions]
    DOM[Domain\npure functions]
    STO[Storage adapter]
  end
  DB[(Neon Postgres\nconstraints + triggers)]
  BLOB[(Vercel Blob\nuploaded photos)]

  UI --> RSC
  UI --> SA
  Scan --> SA
  RSC --> MW --> SVC
  SA --> MW
  RH --> SVC
  SVC --> DOM
  SVC -->|Prisma, transactions| DB
  SVC --> STO --> BLOB
```

## Layers and folders

```
src/
  app/                     routes only: pages, layouts, route handlers, server actions files
  components/              UI components (no data access)
  server/
    auth/                  password hashing, sessions, current-user guard, policies
    services/              reservations, loans, items, custody, desk, users (all writes live here)
    db/                    Prisma client singleton, error mapping (SQLSTATE → DomainError)
    storage/               PhotoStorage interface: VercelBlobStorage, LocalDiskStorage (dev/test)
    log.ts                 structured JSON logger with request id
  domain/                  pure TS: intervals, status derivation, reservation policy, condition grades
  lib/                     zod schemas, time-zone formatting, env parsing (fail fast at boot)
prisma/
  schema.prisma
  migrations/              includes hand-written SQL for constraints and triggers
  seed.ts
tests/
  unit/                    domain (no DB)
  integration/             services against a real Postgres (Docker locally, service container in CI)
e2e/                       Playwright journeys
```

**Dependency rule:** `app → server/services → domain`. `domain` imports nothing from the server or framework. UI components never import Prisma. Only `server/services` writes to the database.

## Components

| Component      | Responsibility                                                                                                                                                         | Technology                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Pages          | Catalogue, item, my loans, desk, labels, auth                                                                                                                          | Next.js App Router, React Server Components, Tailwind, Radix primitives |
| Server Actions | Validate input (zod), resolve the actor, call one service, map errors to form state, revalidate paths                                                                  | Next.js Server Actions                                                  |
| Route Handlers | `GET /api/health` (DB ping), `GET /api/v1/items`, `GET /api/v1/items/{tag}` (public read API with documented JSON), `POST /api/cron/reset-demo` (bearer `CRON_SECRET`) | Next.js Route Handlers                                                  |
| Services       | Business rules, authorization checks, transactions, custody events                                                                                                     | TypeScript + Prisma                                                     |
| Domain         | Interval maths, status derivation, policy limits                                                                                                                       | Pure TypeScript                                                         |
| Auth           | Passwords, DB-backed sessions, role policies                                                                                                                           | `@node-rs/argon2`, Web Crypto                                           |
| QR             | Generate label SVGs; scan in browser                                                                                                                                   | `qrcode`; `BarcodeDetector` with lazy-loaded `@zxing/browser` fallback  |
| Storage        | Upload and serve item and condition photos                                                                                                                             | Vercel Blob (prod), local disk (dev/test) behind one interface          |
| Database       | Data, constraints, triggers                                                                                                                                            | Postgres 16+ (Neon in prod, Docker locally)                             |

## Data model

```mermaid
erDiagram
  User ||--o{ Session : has
  User ||--o{ Reservation : books
  User ||--o{ Loan : borrows
  Category ||--o{ Model : groups
  Model ||--o{ Item : "has units"
  Booking ||--o{ Reservation : "is a kit of"
  User ||--o{ Booking : makes
  Location ||--o{ Item : stores
  Item ||--o{ Reservation : "is booked by"
  Item ||--o{ Loan : "is lent as"
  Reservation ||--o| Loan : "becomes"
  Loan ||--o{ ConditionReport : "records"
  Item ||--o{ ConditionReport : has
  Item ||--o{ CustodyEvent : "history of"
```

| Entity            | Key fields                                                                                                                                                                  | Notes                                                                                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `User`            | `id`, `email` (unique, lower-cased), `name`, `passwordHash`, `role` (BORROWER, MANAGER), `isDemo`                                                                           |                                                                                                                                                                    |
| `Session`         | `id`, `tokenHash` (unique), `userId`, `expiresAt`, `lastSeenAt`                                                                                                             | Only the SHA-256 of the cookie token is stored                                                                                                                     |
| `Category`        | `id`, `name`, `slug` (unique)                                                                                                                                               |                                                                                                                                                                    |
| `Location`        | `id`, `name` (e.g. "Cage A, shelf 2")                                                                                                                                       |                                                                                                                                                                    |
| `Model`           | `id`, `slug`, `name`, `brand`, `modelName`, `categoryId`, `description`, `specs` (JSON), `inTheBag`, `photoUrl`, `photoCredit`                                              | The catalogue entry people browse and book (ADR 008)                                                                                                               |
| `Item` (unit)     | `id`, `assetTag` (unique, `LS-0001`), `modelId`, `serialNumber?`, `locationId`, `state` (ACTIVE, MAINTENANCE, RETIRED), `currentCondition`                                  | One physical unit with its own QR label and history. "Checked out" and "Reserved" are **derived** from loans and reservations, never stored                        |
| `Booking` (kit)   | `id`, `code` (unique, `BK-7Q4MX`), `userId`, `startsAt`, `endsAt`, `status` (ACTIVE, CANCELLED, COMPLETED)                                                                  | Groups the reservations booked together; the pickup pass. `CHECK (endsAt > startsAt)`                                                                              |
| `Reservation`     | `id`, `itemId`, `userId`, `startsAt`, `endsAt`, `bookingId`, `status` (BOOKED, CHECKED_OUT, COMPLETED, CANCELLED), `period` (generated `tstzrange(startsAt, endsAt, '[)')`) | `CHECK (endsAt > startsAt)`                                                                                                                                        |
| `Loan`            | `id`, `itemId`, `reservationId` (unique), `borrowerId`, `checkedOutById`, `checkedOutAt`, `dueAt`, `returnedAt?`, `returnedById?`                                           |                                                                                                                                                                    |
| `ConditionReport` | `id`, `itemId`, `loanId?`, `kind` (CHECKOUT, RETURN, INSPECTION), `grade` (EXCELLENT, GOOD, FAIR, DAMAGED), `notes`, `photoUrl?`, `reportedById`, `createdAt`               |                                                                                                                                                                    |
| `CustodyEvent`    | `id`, `itemId`, `type`, `actorId`, `subjectUserId?`, `reservationId?`, `loanId?`, `data` (JSON), `occurredAt`                                                               | Append-only. Types: ITEM_CREATED, RESERVED, RESERVATION_CANCELLED, CHECKED_OUT, RETURNED, CONDITION_RECORDED, MAINTENANCE_STARTED, MAINTENANCE_ENDED, ITEM_UPDATED |

Indexes: `Reservation(itemId, startsAt)`, `Reservation(userId, status)`, `Loan(borrowerId)`, `Loan(dueAt) WHERE returnedAt IS NULL`, `CustodyEvent(itemId, occurredAt DESC)`, plus a trigram or `ILIKE`-friendly index for catalogue search if it measurably helps (keep it simple first).

## Invariants and where each is enforced

| #   | Invariant                                                         | Enforced by                                                                                                                   | Proven by                                                                                                |
| --- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| I1  | No two active reservations on one item overlap                    | Postgres `EXCLUDE USING gist (itemId WITH =, period WITH &&) WHERE (status IN ('BOOKED','CHECKED_OUT'))` (needs `btree_gist`) | Integration test: 10 concurrent overlapping requests → exactly 1 succeeds, 9 get `RESERVATION_CONFLICT`  |
| I2  | At most one open loan per item                                    | Partial unique index `Loan(itemId) WHERE returnedAt IS NULL`                                                                  | Integration test: two concurrent checkouts → one succeeds                                                |
| I3  | Every loan has exactly one reservation                            | `Loan.reservationId` NOT NULL UNIQUE + FK                                                                                     | Schema + test of walk-up checkout                                                                        |
| I4  | Custody events are immutable                                      | Trigger raising an exception on UPDATE or DELETE of `CustodyEvent`                                                            | Integration test                                                                                         |
| I5  | Every state change writes its custody event atomically            | Services write the change and the event in one `$transaction`                                                                 | Integration tests check the event exists after each operation, and nothing exists after a forced failure |
| I6  | Items in maintenance or retired cannot be reserved or checked out | Service check inside the transaction (row locked with `SELECT … FOR UPDATE` on the item)                                      | Integration test                                                                                         |
| I7  | Borrowers cannot perform manager actions                          | Policy check in every service function (`assertCan(actor, action)`), not just hidden buttons                                  | Integration tests per action; e2e direct-URL check                                                       |
| I8  | `endsAt > startsAt`                                               | `CHECK` constraint + zod                                                                                                      | Unit + integration                                                                                       |

Prisma cannot express I1, I2 (partial), I4 or the generated `period` column in `schema.prisma`; they live in a hand-written migration (`prisma migrate dev --create-only`, then edit the SQL). The schema file carries a comment pointing to that migration.

## Key flows

### Reserve (borrower)

1. The form submits a Server Action. zod validates the fields, and the action converts lab-local times to UTC.
2. `reservations.create(actor, input)` checks the policy (lead time, maximum length, active-reservation limit, item state) inside a transaction.
3. It inserts the `Reservation` and a `RESERVED` custody event.
4. If the insert hits SQLSTATE `23P01` (exclusion violation), the service throws `DomainError('RESERVATION_CONFLICT')`. The action returns the error to the form, which shows "Someone just booked an overlapping slot. Here is the next free window."
5. The action revalidates the item page and the user's "My loans" page.

### Check out (manager at the desk)

1. The manager scans the item's QR code (or types its tag). This resolves `/s/LS-0042` to the item's desk panel, which shows today's matching reservation or offers a walk-up checkout.
2. `loans.checkOut(actor, {reservationId | walkUp, dueAt, condition})` runs in one transaction. It locks the item, checks its state, and, for a walk-up, creates a reservation for `[now, dueAt)` (so I1 still guards it). It then creates the `Loan`, sets the reservation to CHECKED_OUT, and writes the outgoing `ConditionReport` and the custody events.
3. If the item has an open loan (I2) or the walk-up window overlaps a reservation (I1), the manager sees a clear conflict message.

### Return

1. Scan the item, then choose **Return**.
2. `loans.return(actor, {loanId, grade, notes, photo?})` runs in one transaction. It sets `returnedAt`, sets the reservation to COMPLETED with `endsAt = min(endsAt, now)` (which frees the rest of the window), writes the RETURN condition report, sets `Item.currentCondition`, and, if the grade is DAMAGED, sets `state = MAINTENANCE` and writes MAINTENANCE_STARTED. Custody events are written for each change.
3. Photo upload happens before the transaction. A failed upload leaves no partial data. An orphaned blob is acceptable and documented.

### Demo reset

Vercel Cron calls `POST /api/cron/reset-demo` once a day with `Authorization: Bearer $CRON_SECRET`. The route truncates and reseeds in one transaction. It is disabled unless `DEMO_MODE=true`.

## Security

- **Passwords:** argon2id, at least 10 characters, checked against a short list of common passwords. Errors are generic ("email or password is incorrect").
- **Sessions:** a 32-byte random token in an `HttpOnly; Secure; SameSite=Lax; Path=/` cookie. The database stores only its SHA-256. Sessions expire after 30 days, sliding (refreshed at most once a day). Logout deletes the row.
- **Authorization:** every service function receives `actor` and calls a policy. Pages also redirect, but the service check is the authority. A borrower sees only their own reservations, loans and names.
- **CSRF:** Server Actions carry Next.js's origin check. The only mutating route handler (cron) needs a bearer secret.
- **Input:** zod at every boundary, with length limits on all strings. Uploads are limited to 5 MB and to JPEG, PNG or WebP, checked by magic bytes and not just the extension.
- **Secrets:** only in environment variables, parsed and validated at boot (`lib/env.ts`). `.env.example` is committed and `.env` is ignored.
- **Headers:** a CSP that allows the camera only on `/desk` (`Permissions-Policy: camera=(self)`), plus `X-Content-Type-Options` and `Referrer-Policy`.
- **Login throttling:** after 5 failed attempts for an email within 15 minutes, further attempts are refused for 15 minutes. Failed attempts are counted in a small `LoginAttempt` table.
- **Out of scope:** SSO, 2FA, email verification and password reset by email. The README lists all of these.

## Failure handling

| Situation                                    | Behaviour                                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Overlapping reservation (race or stale page) | 409-style `RESERVATION_CONFLICT`. The form keeps its values and suggests the next free window           |
| Database unavailable                         | The page shows a friendly error boundary, `/api/health` returns 503, and the log carries the request id |
| Camera denied or unsupported                 | The scanner explains why and focuses the manual tag field                                               |
| Unknown QR or asset tag                      | "No item with tag LS-9999" with the search field kept                                                   |
| Photo upload fails                           | The form shows the error and nothing is written                                                         |
| Overdue loan blocks the next pickup          | The desk shows both loans and offers "contact borrower" text (no messaging in v1)                       |
| Session expired mid-form                     | The app redirects to login with `?next=` and the form must be submitted again                           |

## Observability

- A structured JSON log line per mutation: `{level, msg, requestId, actorId, action, itemId, durationMs, outcome}`. No passwords, tokens or emails in logs.
- `x-request-id` is generated in middleware and passed to the services.
- `/api/health` reports the app version (git SHA) and database reachability.

## Deployment

| Piece                                     | Host                           | Notes                                                                                                                                         |
| ----------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| App, Server Actions, Route Handlers, Cron | Vercel (Hobby)                 | One daily cron is within the Hobby limits                                                                                                     |
| Postgres                                  | Neon (free tier)               | Pooled URL at runtime, direct URL for migrations. The database can sleep when idle, so the first request after a pause is slower (documented) |
| Photos                                    | Vercel Blob (free tier)        | Seed photos ship in `public/catalogue/` and uploads go to Blob                                                                                |
| Local                                     | Docker Compose (`postgres:17`) | `npm run db:up`, then `db:migrate`, then `db:seed`                                                                                            |

Environment variables: `DATABASE_URL`, `DIRECT_URL`, `SESSION_SECRET` (only if signing is used), `BLOB_READ_WRITE_TOKEN`, `CRON_SECRET`, `DEMO_MODE`, `LAB_TIMEZONE`, `APP_URL`. Details are in the README.

## Decisions

See `docs/adr/`:

- [001](adr/001-database-enforced-booking-invariants.md) Booking invariants are enforced by Postgres constraints, not application checks. **This is the project's headline decision.**
- [002](adr/002-append-only-custody-ledger.md) Custody history is an append-only event table written in the same transaction as each change.
- [003](adr/003-database-sessions.md) Own database-backed sessions instead of JWTs or a hosted auth provider.
- [004](adr/004-service-layer-with-server-actions.md) A service layer shared by Server Actions and Route Handlers.
- [005](adr/005-qr-links-and-in-app-scanner.md) QR codes encode plain HTTPS links, and the in-app scanner is a progressive enhancement.
- [006](adr/006-atomic-demo-reset.md) Atomic demo reset. [007](adr/007-photo-normalization-and-payload-budget.md) Photo normalisation and upload budget.
- [008](adr/008-models-units-and-kit-bookings.md) Models, units and all-or-nothing kit bookings with unit auto-assignment and retry.
