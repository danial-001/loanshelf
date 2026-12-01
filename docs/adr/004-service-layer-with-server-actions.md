# ADR 004: A service layer shared by Server Actions and Route Handlers

Date: 2026-12-01 · Status: Proposed

## Context

Next.js lets you write database calls directly inside components and actions. That is quick, but business rules end up scattered and hard to test without a browser.

## Decision

- `src/domain/`: pure functions (intervals, policies, status derivation). They are unit-tested with no database.
- `src/server/services/`: the only code that writes to the database. Each function has the shape `(actor, input) -> result`. It checks the policy, runs one transaction, writes custody events, and throws a typed DomainError.
- Server Actions and Route Handlers are thin adapters: parse with zod, resolve the actor, call one service, map the result or error to the response, and revalidate.
- Services are integration-tested against a real Postgres. Mocking Prisma is not allowed for tests of invariants.

## Consequences

- Rules are tested once and reused by the UI, the public API and the seed and reset scripts.
- There is a little more boilerplate than calling Prisma inline. That is accepted.
