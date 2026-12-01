# ADR 008: Models, units and all-or-nothing kit bookings

Date: 2026-12-02 · Status: Accepted

## Context

The first build had one `Item` row per physical unit, each carrying its own name and photo. The catalogue therefore showed four identical cameras in a row, and booking was one unit at a time. In practice people borrow a *kit* (camera + lens + tripod) and do not care which of three identical cameras they get. The approved redesign (docs/03-design.md) shows one card per model ("3 of 4 free") and a kit tray.

## Options considered

1. **Keep one row per unit and group in the UI.** No schema change, but the catalogue fields stay duplicated on every unit and editing a model means editing N rows.
2. **Quantity on the item** ("4 cameras"). Simple, but it loses per-unit identity: asset tags, QR labels, condition and custody history are per physical unit.
3. **`Model` above `Item` (unit), and a `Booking` that groups reservations.** Catalogue fields live once on the model; each unit keeps its tag, label, condition and history; a booking is the kit and its pickup pass.

## Decision

Option 3.

- `Model` holds name, brand, category, description, specs, "in the bag" and the photo. `Item` is a unit (`modelId`, asset tag, location, state, condition).
- `Booking` has a short pass code (`BK-7Q4MX`) and a window. Every `Reservation` belongs to a booking; a one-item booking and a walk-up checkout create a one-item booking. The limit of 3 counts active bookings, not reservations, and a kit holds 1–5 models.
- `bookings.createKit` runs in one transaction: lock the borrower, check the policy, create the booking, and for each model pick the best free unit (condition first, then tag), lock it and insert its reservation. The exclusion constraint from ADR 001 still guards every row.
- **Unit auto-assignment retries.** If two people pick the same unit at once, the second insert fails with 23P01, the whole kit rolls back, and the service retries (up to 3 times) with a fresh pick, because another unit of the same model may still be free. Only when a model has no free unit does the borrower see a conflict.
- **A conflict explains itself.** The error carries the model that was taken, up to three free models in the same category, and the next window in which *every* model of the kit has a free unit (`nextWindowForKit`, a pure function that checks only booking end times, so it is exact).
- Early pickup: a manager may hand over a booking before its start; the reservation's start moves to now, and the exclusion constraint refuses this if someone else holds the unit in between.

## Consequences

- One migration (`202612020001_models_kits`) backfilled models from the old rows; the constraints from the initial migration are untouched and `prisma migrate diff` is empty.
- Kits make the headline decision visible in the product: an all-or-nothing transaction, a race test where 10 borrowers try to book the last unit and exactly one succeeds, and a conflict screen built from the database's refusal.
- More code in the service layer (assignment, retry, explanation). It is covered by integration tests against a real Postgres (`tests/integration/bookings.test.ts`).
- A borrower cannot choose a specific unit. That is intended; managers still see and act on units.
