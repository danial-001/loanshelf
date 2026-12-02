# AGENTS.md — LoanShelf

Project #03 of the 50 Projects Challenge (build order 2). Shared rules: `../00-hub/conventions.md`. Coding agents (Codex, Claude Code) read this file first.

## What this is

Equipment lending for a shared lab: a photographic catalogue, reservations that can never overlap, QR-assisted checkout at a desk, condition reports, and an append-only custody history. Scope is fixed by `docs/01-product.md`. Do not add features outside its v1 table without asking.

Headline engineering decision: **the database enforces the booking invariants** (ADR 001). Protect it.

## Commands

```bash
npm install
npm run db:up            # docker compose up -d postgres (port 5433)
npm run db:migrate       # prisma migrate dev
npm run db:seed
npm run dev              # http://localhost:3000
npm test                 # Vitest unit tests (no DB)
npm run test:int         # Vitest integration tests against Postgres (TEST_DATABASE_URL)
npm run test:e2e         # Playwright (Chromium + WebKit locally; Firefox in CI only); BASE_URL=<url> for a deployment
npm run lint
npm run typecheck
npm run build
```

## Rules

- Layering: `app -> server/services -> domain`. Only `src/server/services` writes to the database. Components never import Prisma.
- Every state change happens in one transaction **and** writes its CustodyEvent in that same transaction.
- Never use `prisma db push`. Constraints and triggers live in hand-written migration SQL (exclusion constraint, partial unique index, immutable-ledger trigger, generated `period` column).
- Never weaken or remove the constraints. If a test fails because of them, the code is wrong, not the constraint.
- Every service function takes `actor` and checks a policy. Hiding a button is not authorization.
- Validate all external input with zod. Parse env vars in `src/lib/env.ts` and fail fast.
- Store times as UTC `timestamptz` and display them in `LAB_TIMEZONE`. Intervals are half-open `[start, end)`.
- Integration tests use a real Postgres. Do not mock Prisma to test invariants.
- Never log passwords, sign-in tokens (JWTs) or emails.
- UI: follow `docs/03-design.md` (tokens, fonts, states). Both themes, keyboard path, reduced motion.
- No fictional people or demo accounts. Seed equipment only; the first sign-up becomes the lab manager.
- Record significant technical choices as ADRs in `docs/adr/`. Keep `docs/build-log.md` current.
- On this PC: set `NODE_OPTIONS=--use-system-ca` for Node and npm network calls; run local e2e with 2 workers; Playwright Firefox crashes locally, so run it in CI only.
- Commits: conventional prefixes (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `refactor:`), one logical change each, main always builds.
