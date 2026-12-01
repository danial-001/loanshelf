-- Models + units + kit bookings (ADR 008).
-- Hand-written. It does not touch the reservation exclusion constraint, the generated
-- "period" column, loan_one_open_per_item, or the immutable custody trigger from the
-- initial migration.

CREATE TYPE "BookingStatus" AS ENUM ('ACTIVE', 'CANCELLED', 'COMPLETED');

-- A catalogue entry: what people browse and book. Physical units ("Item") point at it.
CREATE TABLE "Model" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "brand" VARCHAR(80) NOT NULL,
    "modelName" VARCHAR(80) NOT NULL,
    "categoryId" UUID NOT NULL,
    "description" VARCHAR(3000) NOT NULL,
    "specs" JSONB NOT NULL DEFAULT '[]',
    "inTheBag" VARCHAR(1000) NOT NULL DEFAULT '',
    "photoUrl" VARCHAR(2048) NOT NULL,
    "photoCredit" VARCHAR(2000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Model_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Model_slug_key" ON "Model"("slug");
CREATE INDEX "Model_categoryId_idx" ON "Model"("categoryId");
ALTER TABLE "Model" ADD CONSTRAINT "Model_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill one model per distinct (name, brand, model) of the existing units.
INSERT INTO "Model" ("id", "slug", "name", "brand", "modelName", "categoryId", "description", "photoUrl", "photoCredit")
SELECT gen_random_uuid(),
       left(trim(both '-' from lower(regexp_replace(d."brand" || '-' || d."name", '[^a-zA-Z0-9]+', '-', 'g'))), 70)
         || '-' || row_number() OVER (ORDER BY d."name"),
       d."name", d."brand", d."model", d."categoryId", d."description", d."photoUrl", d."photoCredit"
FROM (
    SELECT DISTINCT ON ("name", "brand", "model") "name", "brand", "model", "categoryId", "description", "photoUrl", "photoCredit"
    FROM "Item" ORDER BY "name", "brand", "model", "assetTag"
) d;

ALTER TABLE "Item" ADD COLUMN "modelId" UUID;
UPDATE "Item" i SET "modelId" = m."id"
FROM "Model" m
WHERE m."name" = i."name" AND m."brand" = i."brand" AND m."modelName" = i."model";
ALTER TABLE "Item" ALTER COLUMN "modelId" SET NOT NULL;
ALTER TABLE "Item" ADD CONSTRAINT "Item_modelId_fkey"
    FOREIGN KEY ("modelId") REFERENCES "Model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Item_modelId_state_idx" ON "Item"("modelId", "state");

-- These now live on the model.
ALTER TABLE "Item" DROP CONSTRAINT "Item_categoryId_fkey";
DROP INDEX IF EXISTS "Item_categoryId_state_idx";
ALTER TABLE "Item"
    DROP COLUMN "name",
    DROP COLUMN "brand",
    DROP COLUMN "model",
    DROP COLUMN "description",
    DROP COLUMN "photoUrl",
    DROP COLUMN "photoCredit",
    DROP COLUMN "categoryId";

-- A kit: one or more unit reservations made together, all or nothing.
CREATE TABLE "Booking" (
    "id" UUID NOT NULL,
    "code" VARCHAR(12) NOT NULL,
    "userId" UUID NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Booking_window_check" CHECK ("endsAt" > "startsAt")
);
CREATE UNIQUE INDEX "Booking_code_key" ON "Booking"("code");
CREATE INDEX "Booking_userId_status_idx" ON "Booking"("userId", "status");
CREATE INDEX "Booking_startsAt_idx" ON "Booking"("startsAt");
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Reservation" ADD COLUMN "bookingId" UUID;
CREATE INDEX "Reservation_bookingId_idx" ON "Reservation"("bookingId");
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_bookingId_fkey"
    FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
