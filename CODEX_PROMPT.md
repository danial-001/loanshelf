# Codex build prompt — LoanShelf (project 03)

Paste everything below the line into Codex (model: GPT 6.1, reasoning: high), with the working directory set to `D:\LinkedIn Projects\03-loanshelf`.

---

You are the lead engineer building **LoanShelf**, project 03 of Danial Wajahat's "50 Projects Challenge" portfolio series. The product, architecture and design have already been decided. Your job is to build the product exactly as specified, with production-quality code, honest documentation and real tests. Do not redesign it.

## 0. Read first (in this order)

1. `AGENTS.md`: rules and commands. Follow them at all times.
2. `docs/01-product.md`: scope, users, v1 feature table F1–F16, business rules, non-goals.
3. `docs/02-architecture.md`: layers, data model, invariants I1–I8, flows, security, deployment.
4. `docs/adr/001` to `005`: the decisions and why they were made. ADR 001 is the project's headline decision.
5. `docs/03-design.md`: visual identity, tokens, screens, states, accessibility.
6. `../00-hub/conventions.md`: repo layout, commit style, honesty rules.
7. `../50-coverlab/`: the previous project. Use it **only** as a reference for repo hygiene: README structure, `docs/04-qa.md` with a coverage matrix, the CI workflow, and the Playwright setup. LoanShelf must not look like CoverLab or reuse its UI.

If any of these documents contradict each other, the order above decides, and you record the conflict in `docs/build-log.md`. If something is truly ambiguous and blocks you, choose the simplest option that satisfies the docs, record it as an assumption in the build log, and continue.

## 1. Fixed decisions (do not change)

| Area               | Decision                                                                                                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework          | Next.js App Router, TypeScript strict, current stable versions                                                                                                                                                         |
| Database           | Postgres. Docker locally (`postgres:17`, host port 5433). Neon free tier in production (pooled `DATABASE_URL`, direct `DIRECT_URL` for migrations)                                                                     |
| ORM                | Prisma, current stable. Prisma's config and driver-adapter setup changed in recent major versions, so read the current official docs before setting it up and record the version you used                              |
| Booking invariants | Postgres exclusion constraint + generated `tstzrange` column, a partial unique index for open loans, and a trigger making `CustodyEvent` immutable. All in hand-written migration SQL (ADR 001, 002)                   |
| Auth               | Own DB-backed sessions, argon2id (`@node-rs/argon2`), roles BORROWER and MANAGER, demo sign-in buttons when `DEMO_MODE=true` (ADR 003)                                                                                 |
| Layering           | `app → server/services → domain`, with services as the only database writers (ADR 004)                                                                                                                                 |
| QR                 | `qrcode` for label SVGs. QRs encode `${APP_URL}/s/${assetTag}`. In-app scanner uses `BarcodeDetector`, falling back to a lazy-loaded `@zxing/browser`. Typed tag entry is always available (ADR 005)                   |
| Photos             | Licensed seed photos in `public/catalogue/` and manager uploads to Vercel Blob, behind a `PhotoStorage` interface (local disk in dev and tests)                                                                        |
| UI                 | Tailwind CSS mapped to the CSS variables in `docs/03-design.md`, Radix primitives for dialogs, popovers, radio groups and toasts, and `next/font` for Bricolage Grotesque, Geist and Geist Mono. Light and dark themes |
| Validation         | zod at every boundary. Env is parsed in `src/lib/env.ts`                                                                                                                                                               |
| Tests              | Vitest unit tests (no DB), Vitest integration tests (real Postgres), Playwright e2e                                                                                                                                    |
| Hosting            | Vercel Hobby + Neon + Vercel Blob, and one daily Vercel Cron for the demo reset                                                                                                                                        |

## 2. Environment notes (this Windows PC)

- The shell is Windows. Set `NODE_OPTIONS=--use-system-ca` for any Node or npm command that touches the network (corporate CA). Node 24 and Docker 29 are installed. `psql` is not installed, so use `docker exec` for SQL.
- Run Playwright locally with 2 workers, Chromium and WebKit only. Firefox crashes on this PC and runs in CI only.
- ffmpeg is at `C:\Tools\ffmpeg\bin` (not needed for the build).
- GitHub CLI is at `"C:\Program Files\GitHub CLI\gh.exe"` (not on PATH). Account: `danial-001`.
- Do not create accounts on any service. Do not deploy, push or publish anything unless a phase below says to.

## 3. Build plan: phases and checkpoints

Work through the phases in order. At the end of **each** phase:

1. Run `npm run lint`, `npm run typecheck`, and every test suite that exists so far. All must pass.
2. Make one or more conventional commits (`feat:`, `test:`, `docs:`…). The working tree must be clean.
3. Append an entry to `docs/build-log.md` using the format in section 6.

Do not start a phase while the previous one is red.

### Phase 1: Scaffold and tooling

- `git init` (branch `main`) and a `.gitignore` covering `.env*` (except `.env.example`), `node_modules`, `.next`, `test-results`, `playwright-report`, and `public/uploads`.
- Create the Next.js app (TypeScript, App Router, `src/` directory, ESLint, Tailwind). Add Prettier.
- Add `docker-compose.yml` (Postgres 17 on port 5433 with a health check and a named volume) and `.env.example` with every variable from the architecture doc, each with a comment.
- Write `src/lib/env.ts` (zod, fail fast, with separate server and public variables).
- Add npm scripts exactly as listed in `AGENTS.md`, plus `db:reset` and `test:all`.
- Add the folder skeleton from the architecture doc and a minimal `src/server/log.ts` (structured JSON logs with `requestId`).
- **Checkpoint:** `npm run dev` serves a placeholder page and `npm run db:up` starts Postgres.

### Phase 2: Data model and invariants

- Write `prisma/schema.prisma` for all entities in `docs/02-architecture.md`: User, Session, LoginAttempt, Category, Location, Item, Reservation, Loan, ConditionReport, CustodyEvent. Include the enums, indexes and relations.
- Create the initial migration, then hand-edit it, or add a second migration created with `--create-only`, to add:
  - `CREATE EXTENSION IF NOT EXISTS btree_gist;`
  - the generated `period tstzrange` column, the `CHECK ("endsAt" > "startsAt")`, and the `EXCLUDE USING gist` constraint (only while `status` is BOOKED or CHECKED_OUT)
  - the partial unique index `Loan("itemId") WHERE "returnedAt" IS NULL`
  - a trigger function that raises on `UPDATE` or `DELETE` of `CustodyEvent`
- Comment in `schema.prisma` where these live. Make sure Prisma does not try to drop them on the next migration (check with `prisma migrate diff` and document how you checked).
- Write `src/server/db/errors.ts`, which maps Postgres errors (SQLSTATE `23P01`, `23505` on the open-loan index, `23514`) to typed `DomainError`s. Find out how the Prisma version you installed exposes the SQLSTATE and test the mapping. Do not guess.
- Write the domain layer (`src/domain/`): half-open interval helpers, the reservation policy (lead time, 14-day maximum, 60-day horizon, 3 active reservations per borrower), status derivation for catalogue chips, condition grades, and asset-tag format.
- Write unit tests for all domain functions.
- **Checkpoint:** an integration test run (`npm run test:int`) migrates a fresh test database and proves I1, I2, I4 and I8 **directly at the SQL level**. This includes a test where 10 concurrent overlapping inserts produce exactly 1 success.

### Phase 3: Auth and services

- Auth: password hashing, session create/validate/refresh/delete, `getCurrentUser()` (cached per request), `requireUser()` and `requireManager()`, login throttling (5 failures in 15 minutes), cookie flags per the architecture doc, and demo sign-in (only when `DEMO_MODE=true`).
- Policies: `assertCan(actor, action, resource?)` in one file, as a table of actions to rules.
- Services. Each takes `(actor, input)`, validates, checks the policy, runs **one** `prisma.$transaction`, writes custody events, and returns plain data:
  - `reservations`: create, cancel, listForItem (respecting privacy), listMine, nextFreeWindow
  - `loans`: checkOut (from a reservation, or walk-up, which creates a reservation first), return (condition report; DAMAGED → MAINTENANCE), listOverdue
  - `items`: list with filters (search, category, available between), getByTag, create, update, setMaintenance, retire
  - `custody`: timelineForItem (borrowers see "Another borrower" for other people)
  - `desk`: today's pickups, returns, overdue and in maintenance (in `LAB_TIMEZONE`)
- Lock the item row (`SELECT … FOR UPDATE` through `$queryRaw` inside the transaction) before rules that a constraint cannot express.
- **Integration tests (real Postgres) for every service.** At minimum:
  - 10 concurrent overlapping `reservations.create` calls → exactly 1 succeeds and 9 get `RESERVATION_CONFLICT`
  - back-to-back bookings (`[10,14)` and `[14,18)`) both succeed
  - 2 concurrent checkouts of one item → exactly 1 succeeds
  - a walk-up checkout cannot overlap an existing booking
  - return frees the rest of the window, and DAMAGED sets maintenance and writes the events
  - every mutation writes exactly the expected custody events, and a forced failure mid-transaction leaves none
  - a borrower calling any manager service gets `FORBIDDEN`
  - a borrower's timeline view hides other borrowers' names
  - maintenance or retired items cannot be reserved or checked out
  - updating or deleting a CustodyEvent raises an error
  - session expiry, logout revocation, and throttling all work
- **Checkpoint:** all services are covered and green. No UI yet beyond placeholders.

### Phase 4: Seed data and photos

- Write `prisma/seed.ts`, which must be idempotent and is also used by the demo reset. It creates 1 lab, 6 categories (Cameras, Lenses, Audio, Lighting, Microscopy, Grip & Support), about 24 items, 2 managers, 6 borrowers (fictional names that suit a Pakistani university and an international crew), and around 4 weeks of history: completed loans with condition reports, 2 active loans, 1 overdue loan, 1 item in maintenance after a DAMAGED return, and several upcoming reservations. Generate all history **through the services**, so that custody events are realistic and consistent.
- Demo accounts: `ayesha.borrower@demo.loanshelf` and `omar.manager@demo.loanshelf` (`isDemo = true`). Their passwords come from an env variable in the seed. Never commit real passwords.
- Photos: find openly licensed photos of each item type. Use Wikimedia Commons (public domain, CC0, CC BY, CC BY-SA) or sites with a free-to-use licence (Unsplash, Pexels). Download them, resize to about 1200 px on the long edge as WebP, and save them to `public/catalogue/`. Record each source URL, author and licence in `public/catalogue/CREDITS.md` and in `Item.photoCredit`. If you cannot confirm a licence, do not use that photo. Use a neutral generated placeholder instead and list it in the build log. Never hot-link images.
- **Checkpoint:** `npm run db:reset` produces the full demo dataset, and an integration test confirms the seed's counts and invariants.

### Phase 5: UI

Build every screen in `docs/03-design.md` with every state (empty, loading, error, conflict):

- Global: header (logo wordmark, Catalogue, My loans, Desk for managers, theme toggle, account menu), skip link, a toaster that announces through `aria-live`, and a "Demo data resets daily" notice when `DEMO_MODE=true`.
- `/login` and `/signup`, with the demo buttons.
- `/` catalogue (F1, F2), with filters in the URL search params so they can be shared.
- `/items/[tag]` (F3, F4, F10), with the 14-day availability strip, the reserve form (lab-timezone pickers), the conflict message with the next free window, and the custody timeline.
- `/me` (F5).
- `/desk` (F6, F7, F8, F9): scanner card and tag field, four columns, and the side sheet with the Check out and Return forms and the condition-grade radio cards with an optional photo.
- `/desk/items/new` and `/desk/items/[tag]/edit` (F11, F12), including photo upload through `PhotoStorage` (5 MB, JPEG/PNG/WebP checked by magic bytes).
- `/desk/labels` (F13), with an A4 print stylesheet (3 × 8 labels).
- `/s/[tag]`: role-aware redirect.
- Route handlers: `/api/health`, `/api/v1/items`, `/api/v1/items/[tag]` (documented JSON, zod-validated query, consistent error shape `{ error: { code, message } }`), and `/api/cron/reset-demo` (bearer `CRON_SECRET`, only when `DEMO_MODE=true`), plus `vercel.json` with the daily cron.
- Middleware: `x-request-id`, security headers, and `Permissions-Policy: camera=(self)`.
- Server Actions are thin. They parse, get the actor, call one service, map `DomainError` to form state, and call `revalidatePath`.
- Responsive from 360 px to 1440 px. Keyboard path for the whole loop, with the tag field instead of the camera. Visible focus. `prefers-reduced-motion` respected. Both themes reach AA contrast.
- **Checkpoint:** you have completed the full loop manually in the browser at desktop and mobile widths, in light and dark mode. Save screenshots to `docs/qa/screens/`.

### Phase 6: End-to-end tests and CI

- Playwright tests (local: Chromium + WebKit, 2 workers; CI adds Firefox):
  1. A borrower signs in with the demo button, filters the catalogue, opens an item, reserves it, and sees it in My loans.
  2. Conflict: two browser contexts try to reserve the same window. One gets a confirmation and the other sees the conflict message.
  3. A manager signs in, opens the desk, types an asset tag, checks the item out with a condition, returns it as DAMAGED, and sees it in maintenance and on the timeline.
  4. A borrower who opens `/desk` directly is redirected and gets no data.
  5. Keyboard-only run of journey 1.
  6. Labels page renders QR codes, and `/s/[tag]` redirects correctly for each role.
  7. API: `/api/health` returns 200, and `/api/v1/items` returns the documented shape.
- The e2e suite runs against a seeded database, with `BASE_URL` support so it can test a deployment.
- `.github/workflows/ci.yml`. **check** job: lint, typecheck, unit tests, then integration tests using a `postgres:17` service container, then build. **e2e** job: Postgres service, migrate, seed, build, start, and Playwright on all three browsers. Upload the report when it fails.
- **Checkpoint:** everything passes locally. CI cannot run until phase 8.

### Phase 7: QA and documentation

- `docs/04-qa.md`, modelled on CoverLab's: a coverage matrix that maps each feature F1–F16 and each invariant I1–I8 to the tests that prove it, plus manual checks (widths, themes, keyboard, screen reader spot-check, camera on a real phone marked as **not yet done** unless it was done). Report results truthfully, including failures and limitations.
- `README.md`: a one-line pitch, a "the decision" section (ADR 001 in plain words with the SQL and the concurrency test), screenshots, the feature list, architecture summary and diagram, the data model, local setup step by step, environment variables, the test commands, deployment notes (Neon pause, Blob, cron), a **Limitations** section, photo credits, and a note that the demo data is fictional.
- Update `docs/02-architecture.md` and the ADRs if the implementation differed from them, and mark the ADRs `Accepted`.
- Run a self-review pass over the whole diff: security (authorization on every action, no secrets in logs, cookie flags), the invariants, error handling, and dead code. Fix what you find and log it.

### Phase 8: GitHub (private), then stop

- Create a **private** repo `danial-001/loanshelf` with `"C:\Program Files\GitHub CLI\gh.exe" repo create danial-001/loanshelf --private --source . --push`.
- Watch the CI run with `gh run watch`. If it fails, fix it, commit and push until CI is green. Record each fix in the build log.
- **Stop here.** Do not create a Neon project, deploy to Vercel, make the repo public, or post anything. Danial and Claude handle deployment, the launch pack and LinkedIn. Finish by writing the handover section of the build log (section 6).

## 4. Quality bar

- TypeScript strict, with no `any` unless a comment explains it. No `@ts-ignore`.
- Small, named functions. No business rules in components or actions.
- No mocked Prisma in tests that claim to prove an invariant.
- No feature outside the v1 table. If you think something is missing, write it under "Suggestions" in the build log instead of building it.
- No invented metrics, users or claims in any document. Label demo data as demo data.
- Accessibility and both themes are part of "done", not polish for later.
- Keep dependencies minimal. Justify each runtime dependency in the build log.

## 5. Things to verify, not assume

Look these up in the current official docs and note what you found in the build log:

- How the installed Prisma version is configured (config file, generator, driver adapter for Neon/pg), and how it reports raw Postgres SQLSTATE codes.
- How the installed Next.js version handles Server Actions, middleware (or its replacement), `cookies()`, caching, and `revalidatePath`.
- The current Vercel Hobby cron limits and the Vercel Blob API.
- `BarcodeDetector` support in Chromium and WebKit at the time of building.

## 6. `docs/build-log.md` format

Claude will read this log (and your session history) afterwards to review the build and prepare the launch. Keep it factual.

```markdown
## Phase N — <name> — <date>

- Done: <what was built>
- Commits: <short SHAs + messages>
- Tests: <suites run, counts, pass/fail>
- Decisions/assumptions: <anything not in the docs>
- Problems: <what broke, how it was fixed>
- Versions verified: <libs + doc pages consulted>
```

End with:

```markdown
## Handover

- Repo: <url>, CI: <status + run url>
- How to run locally: <exact commands>
- Known limitations and unfinished items: <honest list>
- Not tested: <e.g. camera on a physical phone>
- Suggestions for v1.1: <list>
```

Start with Phase 1 now. Work autonomously through all eight phases, and stop only at the end of Phase 8 or when something truly blocks you, such as a missing permission or a decision that only Danial can make.
