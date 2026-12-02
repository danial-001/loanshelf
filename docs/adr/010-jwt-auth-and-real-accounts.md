# ADR 010: JWT sign-in, real accounts, no demo people

Date: 2026-12-02 · Status: Accepted · Supersedes ADR 003 (database sessions) and ADR 006 (daily demo reset)

## Context

The first release shipped with fictional people (one-click "sign in as" buttons, seeded bookings and history) and a daily reset. Danial rejected that: a lab tool should start empty of people, and anyone trying it should create a real account. He asked for email and password sign-up and sign-in with JWT.

## Decision

- **Tokens.** On sign-up or sign-in the server issues an HS256 JWT (`jose`) with `sub` (user id) and `role`, issuer `loanshelf`, audience `loanshelf-web`, 7-day expiry. It lives only in the `loanshelf_token` cookie: HttpOnly, SameSite=Lax, Secure on HTTPS, path `/`. Verification pins the algorithm, issuer and audience; `none`, tampered, expired and foreign-key tokens are treated as no token.
- **The database stays the authority.** Every request reloads the user by `sub`. A deleted account or a changed role takes effect at once, so the role claim is a hint, never trusted on its own.
- **First account is the manager.** Sign-up takes a Postgres advisory lock and counts non-system managers; if there are none, the new account becomes MANAGER. Concurrent first sign-ups produce exactly one manager (integration test). Managers promote or demote others on `/desk/people`; the last manager cannot step down.
- **Equipment only.** The seed creates 13 models and 35 units, owned by a non-login system account (`isSystem`, password hash `!`) that the custody ledger needs as the actor. No people, bookings or history are seeded. The `Session` table is dropped.
- **Reset.** The daily cron is gone. `POST /api/admin/reset` with `Authorization: Bearer $RESET_SECRET` wipes accounts and bookings and reloads the equipment; without `RESET_SECRET` the route returns 404. Tests and screenshots use it.

## Consequences

- Sign-out deletes the cookie, but a stolen token stays valid until it expires (no server-side revocation list). Changing `JWT_SECRET` signs everyone out. Accepted for a single-lab tool; role changes and deleted accounts are still enforced immediately through the database lookup.
- Login throttling (5 failures in 15 minutes) and argon2id hashing are unchanged.
- Whoever signs up first on a fresh deployment controls the lab, so the owner should sign up right after deploying or resetting.
