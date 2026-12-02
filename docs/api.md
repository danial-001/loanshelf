# LoanShelf JSON API

Status: implemented in Phase 5; exercised against local Postgres through route-handler integration tests. Browser/deployment verification is pending.

Read endpoints are public, return JSON, and use `Cache-Control: no-store` because availability changes immediately. No borrower identities or loan records are returned. Dates are UTC ISO 8601 strings. Error responses use `{ "error": { "code": "...", "message": "..." } }`.

## GET /api/health

Success, HTTP 200:

```json
{ "status": "ok", "database": "reachable", "version": "development" }
```

`version` comes from APP_VERSION (set it to the deployment git SHA). An unreachable database returns HTTP 503 with `error.code` DATABASE_UNAVAILABLE and the version. It does not expose connection details.

## GET /api/v1/items

Optional query parameters: `search` (maximum 120 characters), `category` (category slug, maximum 80 characters), `startsAt` and `endsAt` (both together, ISO timestamps including Z or an explicit offset; return after pickup). Unknown parameters are rejected. The availability range is half-open. Items in maintenance, retired items and open loans are excluded when filtering for a free window. Retired items are always excluded from the list.

Example: `/api/v1/items?category=cameras&startsAt=2026-12-02T05%3A00%3A00Z&endsAt=2026-12-02T09%3A00%3A00Z`

Response shape (representative item):

```json
{
  "items": [
    {
      "assetTag": "LS-0001",
      "name": "EOS 300D DSLR",
      "brand": "Canon",
      "model": "EOS 300D",
      "photoUrl": "/catalogue/camera.webp",
      "category": "cameras",
      "state": "ACTIVE",
      "status": "Available",
      "href": "/items/LS-0001"
    }
  ],
  "total": 1
}
```

`state`: ACTIVE, MAINTENANCE or RETIRED. Derived `status`: Available, Reserved soon, Checked out, In maintenance or Retired. This example is a schema illustration, not a claim about current availability. A bad query returns HTTP 400 / INVALID_INPUT.

## GET /api/v1/items/{tag}

Tags use `LS-` and four digits. Returns `{ "item": { ... } }` with assetTag, name, brand, model, description, category (slug), location (name), photoUrl, photoCredit, state, status, currentCondition and bookings. Each booking contains only startsAt and endsAt. An unknown tag returns HTTP 404 / NOT_FOUND; an invalid tag format returns HTTP 400 / INVALID_INPUT. Retired records retain a detail endpoint so printed labels and history links remain meaningful.

## POST /api/admin/reset

Requires `RESET_SECRET` to be set and `Authorization: Bearer <RESET_SECRET>`. Unset returns 404; a missing or incorrect secret returns 401. A successful reset returns `{ "seeded": true, "items": 35, "models": 13 }`.

It deletes every account, booking, loan and history entry and reloads the equipment, in one transaction that rolls back completely on failure. It is for tests and fresh starts, not a public API; ordinary changes use authenticated Server Actions.
