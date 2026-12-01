# ADR 001: Booking invariants are enforced by Postgres, not by application checks

Date: 2026-12-01 · Status: Accepted

## Context

LoanShelf's core promise is "if the app says you have the camera on Saturday, you have it." The naive implementation reads existing reservations, checks for overlap in JavaScript, then inserts. Two requests that arrive together both pass the check and both insert: a classic check-then-act race. Serverless functions make this more likely, not less, because there is no single process to hold a lock.

## Options considered

1. **Application check only.** Simple, but wrong under concurrency. Rejected.
2. **Application check plus SERIALIZABLE isolation and retry.** Correct, but the guarantee lives in every code path that remembers to use it, and retry loops add complexity.
3. **Lock the item row (SELECT ... FOR UPDATE) and then check.** Correct if every writer locks first, but again a convention rather than a guarantee.
4. **A Postgres exclusion constraint** on (itemId WITH =, period WITH &&) for active reservations, plus a partial unique index for "one open loan per item." The database rejects the bad row no matter which code path wrote it.

## Decision

Option 4, keeping option 3's row lock for the rules a constraint cannot express (item state, borrower limits). Implementation:

- `CREATE EXTENSION IF NOT EXISTS btree_gist;`
- A generated column `period tstzrange GENERATED ALWAYS AS (tstzrange("startsAt", "endsAt", '[)')) STORED`.
- `EXCLUDE USING gist ("itemId" WITH =, period WITH &&) WHERE (status IN ('BOOKED','CHECKED_OUT'))`.
- `CREATE UNIQUE INDEX loan_one_open_per_item ON "Loan"("itemId") WHERE "returnedAt" IS NULL;`
- Walk-up checkouts create a reservation too, so the same constraint guards them.
- The services map SQLSTATE 23P01 (exclusion) and 23505 (unique, on that index) to typed DomainErrors. These map to user-facing messages.

## Consequences

- The guarantee holds even for future code, scripts, or a manual SQL fix.
- Prisma cannot declare these constraints. They live in a hand-written migration, and `schema.prisma` points to it in a comment. `prisma db push` must not be used, because it would drop them.
- Half-open intervals mean back-to-back bookings (one ends at 14:00 and the next starts at 14:00) are allowed, which is what people expect.
- The evidence is a concurrency integration test against a real Postgres (10 parallel requests, exactly 1 success), plus a short clip in the demo video.
