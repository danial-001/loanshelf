import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
export const sql = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 15 });
export async function fixture() {
  await sql.query(
    'TRUNCATE "User", "Category", "Location", "Item", "Reservation", "Loan", "ConditionReport", "CustodyEvent", "Session", "LoginAttempt" CASCADE',
  );
  const managerId = randomUUID(),
    borrowerId = randomUUID(),
    categoryId = randomUUID(),
    locationId = randomUUID(),
    itemId = randomUUID();
  await sql.query(
    'INSERT INTO "User" (id,email,name,"passwordHash",role) VALUES ($1,$2,$3,$4,\'MANAGER\'),($5,$6,$7,$4,\'BORROWER\')',
    [
      managerId,
      'manager@fixture.invalid',
      'Fixture Manager',
      'not-a-login-hash',
      borrowerId,
      'borrower@fixture.invalid',
      'Fixture Borrower',
    ],
  );
  await sql.query("INSERT INTO \"Category\" (id,name,slug) VALUES ($1,'Cameras','cameras')", [
    categoryId,
  ]);
  await sql.query('INSERT INTO "Location" (id,name) VALUES ($1,\'Shelf A\')', [locationId]);
  await sql.query(
    'INSERT INTO "Item" (id,"assetTag",name,brand,model,description,"categoryId","locationId","photoUrl","updatedAt") VALUES ($1,\'LS-0001\',\'Fixture camera\',\'Lab\',\'Camera\',\'A test item\',$2,$3,\'/catalogue/camera.webp\',now())',
    [itemId, categoryId, locationId],
  );
  return { managerId, borrowerId, categoryId, locationId, itemId };
}
export async function rawReservation(
  itemId: string,
  userId: string,
  startsAt: Date,
  endsAt: Date,
  status = 'BOOKED',
) {
  const id = randomUUID();
  await sql.query(
    'INSERT INTO "Reservation" (id,"itemId","userId","startsAt","endsAt",status) VALUES ($1,$2,$3,$4,$5,$6::"ReservationStatus")',
    [id, itemId, userId, startsAt, endsAt, status],
  );
  return id;
}
