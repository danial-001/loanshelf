# LoanShelf

Photographic equipment lending for a shared lab, with Postgres enforcing non-overlapping reservations and an append-only custody history.

This is project 03 of the 50 Projects Challenge. All inventory, people and lending history are **fictional demo data**. The configured hosted demo will reset daily; no deployment has been created.

Current build checkpoint: phases 1–4 are verified and committed. Phase 5 screens, actions, APIs and photo storage are implemented, but its required manual browser check is **blocked** by unavailable browser access. End-to-end tests, CI, final QA documentation and the private GitHub repository (phases 6–8) remain unfinished. See [the build log](docs/build-log.md) for evidence and the handover.

## Local setup

Windows, Node 24, Docker Desktop and npm:

```powershell
$env:NODE_OPTIONS='--use-system-ca'
Copy-Item .env.example .env
# Set local secrets/password in .env. Never commit .env.
npm install
npm run db:up
npm run db:migrate
npm run db:seed
npm run dev
```

Open http://localhost:3000. The login page has fictional borrower and manager demo buttons when `DEMO_MODE=true`. Postgres 17 uses local port 5433.

Every environment variable is described in [.env.example](.env.example). Runtime uses `DATABASE_URL`; migrations use the direct `DIRECT_URL`. `TEST_DATABASE_URL` must name a separate disposable database ending in `_test`. Times are stored as UTC and shown in `LAB_TIMEZONE` (Asia/Karachi by default). Passwords for seeded accounts come only from `DEMO_PASSWORD`.

```powershell
npm run db:reset   # local demo rows only; preserves schema, migrations and constraints
npm run lint
npm run typecheck
npm test
npm run test:int   # recreates the explicitly named test database, using real Postgres
npm run build
```

The `test:e2e` and `test:all` scripts are reserved for the next phase; the Playwright suite is not implemented yet. Local browser tests must use two workers, Chromium and WebKit; Firefox is CI-only on this PC.

## The decision

The database refuses overlapping active bookings even if application code races. A generated half-open `tstzrange` and a GiST exclusion constraint allow adjacent bookings while rejecting overlaps. A partial unique index permits only one open loan per item. An immutable-ledger trigger rejects custody-event updates and deletions.

The committed [SQL migration](prisma/migrations/202612010001_initial/migration.sql) owns these guarantees. Never use `prisma db push`. [ADR 001](docs/adr/001-database-enforced-booking-invariants.md) explains the choice, and [integration tests](tests/integration/invariants.test.ts) prove ten concurrent SQL inserts yield exactly one success. [Service tests](tests/integration/services.test.ts) also prove ten simultaneous reservation calls yield one success and nine typed conflicts.

## Architecture and current limits

Next.js App Router → authorized services → pure domain functions, with Prisma 7.10.1 and the Postgres driver adapter. Only services write application data. Every lending mutation writes its custody events in the same transaction. See [the architecture](docs/02-architecture.md).

Authentication uses argon2id and revocable, hashed DB sessions. Email verification, email password reset, SSO and 2FA are outside v1. Cookies are Secure on HTTPS; loopback HTTP is supported for local testing. Services authorize each operation independently of page redirects.

Local uploads use disk storage; hosted production requires a Vercel Blob token. Uploads accept JPEG/PNG/WebP up to 5 MB, validate magic bytes, decode and normalize the image, and strip metadata. The browser resizes files over 3 MB before submission to stay below the hosted function payload limit. An upload followed by a failed database transaction can leave an orphaned file/blob. Physical-phone camera operation and hosted Neon/Blob/cron behavior have not been tested.

The proposed daily reset replaces demo accounts, sessions, bookings, uploads' database references and custody history atomically. It retains the immutable-ledger trigger; TRUNCATE is the explicit demo-only exception. Uploaded files/blobs are not garbage-collected by reset. [ADR 006](docs/adr/006-atomic-demo-reset.md) describes coordination and rollback.

Seed photographs are representative images reused across physical demo units. Their authors, source links, licences and changes are recorded in [photo credits](public/catalogue/CREDITS.md); the lighting derivative is CC BY-SA 4.0. No images are hot-linked. No usage, performance or deployment claims are made.
