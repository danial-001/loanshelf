# ADR 002: Custody history is an append-only event table

Date: 2026-12-01 · Status: Accepted

## Context

The custody history must be trustworthy: if a lens comes back damaged, the record of who had it cannot be rewritten afterwards. Current state (which loan is open, the item's condition) is also needed for fast queries.

## Options considered

1. **Derive history from the Loan and ConditionReport tables.** No duplication, but edits to those rows silently rewrite history, and events like "maintenance started" have no natural home.
2. **Full event sourcing** (state rebuilt from events). This is far more than a 2/5 project needs.
3. **State tables plus an append-only CustodyEvent ledger**, both written in one transaction.

## Decision

Option 3. Every service that changes state writes the matching CustodyEvent inside the same transaction. A trigger rejects UPDATE and DELETE on CustodyEvent (the demo-reset job uses TRUNCATE, which the trigger does not cover; this is documented). Events carry actorId, an optional subjectUserId, and a small JSON payload (for example `{ "grade": "DAMAGED", "notes": "..." }`).

## Consequences

- The timeline is one indexed query (itemId, occurredAt DESC).
- Privacy is applied when the timeline is read: borrowers see "another borrower" for anyone else.
- There are two sources of truth to keep consistent. Integration tests check that each operation leaves exactly the expected events, and none after a rolled-back failure.
