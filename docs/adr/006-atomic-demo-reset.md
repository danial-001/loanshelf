# ADR 006: Reset demo rows atomically without dropping the schema

Date: 2026-12-01 · Status: Superseded by [ADR 010](010-jwt-auth-and-real-accounts.md)

## Context

The demo reset must rebuild history through the same services as ordinary lending, preserve the database invariants, and either replace all demo data or leave the old dataset intact. Prisma's schema-destructive reset command has an additional interactive AI consent gate. The requested daily operation only needs to replace fictional rows, not destroy the schema or migration history.

## Decision

`db:reset` applies committed migrations and calls a demo-only reset service. The CLI additionally checks for a loopback `loanshelf` or `loanshelf_test` database and refuses production mode. The scheduled HTTP adapter must authenticate the cron bearer secret and require DEMO_MODE.

The service holds an exclusive transaction advisory lock, truncates the specified application tables (the documented ledger reset exception), and reconstructs data through item/reservation/loan services in that same transaction. Ordinary service transactions take the shared form of the same advisory lock before row locks. They remain concurrent with each other, while reset waits for them and prevents conflicting table-lock order. Seed alone is idempotent; an explicit reset restores a changed demo dataset.

Only trusted internal code supplies a transaction and clock to service factories so seed history can use real rules at past dates. HTTP inputs never accept these capabilities. Mutation logs are suppressed inside the reset's outer transaction to avoid reporting uncommitted historical operations as successful requests.

## Consequences

An integration test injects a failing item-insert trigger midway through reset and proves that every previous event ID and all 24 items are restored. No constraints or immutable-ledger trigger are disabled. Sessions and user-created demo records are deliberately replaced; the UI and README disclose the daily reset.
