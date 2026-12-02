# ADR 003: Own database-backed sessions

Date: 2026-12-01 · Status: Superseded by [ADR 010](010-jwt-auth-and-real-accounts.md)

## Context

The roadmap asks projects 01-10 to use local authentication with seeded accounts and no third-party dependencies. The demo needs one-click sign-in as a borrower or a manager. Sessions must be revocable.

## Options considered

1. **Hosted auth (Clerk, Auth0).** Fast to set up, but adds an external dependency and hides the part worth showing.
2. **Auth.js credentials provider.** It discourages credentials and pushes JWT sessions, and it moves often between major versions.
3. **Stateless JWT in a cookie.** No database lookup, but it cannot be revoked before expiry, and role changes go stale.
4. **Own sessions:** a random token in an HttpOnly cookie and its SHA-256 in a Session table.

## Decision

Option 4. argon2id password hashes, 30-day sliding expiry, logout deletes the row, and a `getCurrentUser()` helper is cached for each request. Demo sign-in buttons create a normal session for the seeded demo users, and only when DEMO_MODE=true.

## Consequences

- One indexed lookup per request (acceptable at this scale).
- We own the security details, so they are listed and tested (cookie flags, hashing, throttling, revocation).
- Password reset by email and 2FA are out of scope and listed as limitations.
