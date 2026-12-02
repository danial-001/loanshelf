-- JWT sign-in replaces database sessions (ADR 010). The login throttle table stays.
DROP TABLE "Session";

-- The seeded "Lab inventory" account that owns imported equipment is a system account:
-- it cannot sign in and never counts as the lab's first manager.
ALTER TABLE "User" RENAME COLUMN "isDemo" TO "isSystem";
