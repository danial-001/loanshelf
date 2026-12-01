import { z } from 'zod';
import { db } from '@/server/db/client';
import { env } from '@/lib/env';
import { assertCan, type Actor, type UserActor } from '@/server/auth/policy';
import { hashPassword } from '@/server/auth/password';
import { DomainError } from '@/domain/errors';
import { DAY } from '@/domain/booking';
import { labDayBounds } from '@/lib/time';
import { itemServices } from './items';
import { reservationServices } from './reservations';
import { loanServices } from './loans';
import sources from '../../../public/catalogue/sources.json';
const definitions = [
  {
    category: 'Cameras',
    slug: 'cameras',
    photo: 'camera',
    name: 'EOS 300D DSLR',
    brand: 'Canon',
    model: 'EOS 300D',
    description:
      'A teaching camera for photography sessions. Includes a strap and charged battery. Representative photo; fictional demo inventory.',
  },
  {
    category: 'Lenses',
    slug: 'lenses',
    photo: 'lens',
    name: 'Standard camera lens',
    brand: 'Imaging Lab',
    model: 'Teaching lens',
    description:
      'A lens for supervised photography exercises. Check the mount with the desk before borrowing. Representative photo; fictional demo inventory.',
  },
  {
    category: 'Audio',
    slug: 'audio',
    photo: 'audio',
    name: 'H4n field recorder',
    brand: 'Zoom',
    model: 'H4n',
    description:
      'A portable recorder for interviews, location sound and field exercises. Includes a protective case. Representative photo; fictional demo inventory.',
  },
  {
    category: 'Lighting',
    slug: 'lighting',
    photo: 'lighting',
    name: 'Studio softbox',
    brand: 'Media Lab',
    model: 'Square softbox',
    description:
      'A soft light modifier for studio portraits and product work. Collect the matching stand at the desk. Representative photo; fictional demo inventory.',
  },
  {
    category: 'Microscopy',
    slug: 'microscopy',
    photo: 'microscope',
    name: 'Teaching microscope',
    brand: 'Imaging Lab',
    model: 'Compound microscope',
    description:
      'A microscope for shared imaging sessions. Carry upright and return with the dust cover. Representative photo; fictional demo inventory.',
  },
  {
    category: 'Grip & Support',
    slug: 'grip-support',
    photo: 'tripod',
    name: 'Camera tripod',
    brand: 'Manfrotto',
    model: 'Teaching tripod',
    description:
      'A camera support for lab and location exercises. Check the quick-release plate at collection. Representative photo; fictional demo inventory.',
  },
] as const;
const people = [
  ['Omar Farooq', 'omar.manager@demo.loanshelf', 'MANAGER'],
  ['Sana Malik', 'sana.manager@demo.loanshelf', 'MANAGER'],
  ['Ayesha Khan', 'ayesha.borrower@demo.loanshelf', 'BORROWER'],
  ['Bilal Ahmed', 'bilal.borrower@demo.loanshelf', 'BORROWER'],
  ['Hira Siddiqui', 'hira.borrower@demo.loanshelf', 'BORROWER'],
  ['Faisal Raza', 'faisal.borrower@demo.loanshelf', 'BORROWER'],
  ['Maya Chen', 'maya.borrower@demo.loanshelf', 'BORROWER'],
  ['Alex Rivera', 'alex.borrower@demo.loanshelf', 'BORROWER'],
] as const;
export async function seedDemo(actor: Actor, input: unknown = {}) {
  assertCan(actor, 'seed');
  const { reset } = z.object({ reset: z.boolean().default(false) }).parse(input);
  if (!env.DEMO_MODE) throw new DomainError('FORBIDDEN', 'Demo seeding/reset is disabled.');
  const passwordHash = await hashPassword(env.DEMO_PASSWORD);
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(7320301)::text`;
      if (
        !reset &&
        (await tx.user.count({ where: { email: 'omar.manager@demo.loanshelf', isDemo: true } }))
      )
        return { seeded: false };
      if (!reset && ((await tx.user.count()) || (await tx.item.count())))
        throw new DomainError(
          'INVALID_STATE',
          'Seed requires an empty database. Use the explicit demo reset for disposable demo data.',
        );
      if (reset)
        await tx.$executeRaw`TRUNCATE "CustodyEvent", "ConditionReport", "Loan", "Reservation", "Item", "Category", "Location", "Session", "LoginAttempt", "User" CASCADE`;
      const now = new Date();
      let clock = new Date(+now - 29 * DAY);
      const context = { tx, now: () => clock };
      const itemApi = itemServices(context),
        reservationApi = reservationServices(context),
        loanApi = loanServices(context);
      const users: UserActor[] = [];
      for (const [name, email, role] of people) {
        const user = await tx.user.create({
          data: { name, email, role, passwordHash, isDemo: true, createdAt: clock },
        });
        users.push({ id: user.id, role: user.role });
      }
      const manager = users[0],
        borrowers = users.slice(2);
      const locations = await Promise.all(
        ['Cage A · shelf 1', 'Cage A · shelf 2', 'Imaging room · cabinet B'].map((name) =>
          tx.location.create({ data: { name } }),
        ),
      );
      const inventory: Awaited<ReturnType<typeof itemApi.create>>[] = [];
      for (const definition of definitions) {
        const category = await tx.category.create({
          data: { name: definition.category, slug: definition.slug },
        });
        const photo = sources.find((p) => p.key === definition.photo)!;
        for (let unit = 0; unit < 4; unit++) {
          const sequence = inventory.length + 1;
          inventory.push(
            await itemApi.create(manager, {
              assetTag: `LS-${String(sequence).padStart(4, '0')}`,
              name: definition.name,
              brand: definition.brand,
              model: definition.model,
              description: definition.description,
              serialNumber: `DEMO-${String(sequence).padStart(4, '0')}`,
              categoryId: category.id,
              locationId: locations[(sequence - 1) % locations.length].id,
              photoUrl: `/catalogue/${photo.file}`,
              photoCredit: `${photo.author} · ${photo.licence} · ${photo.licenceUrl} · ${photo.source} · Resized and converted to WebP. Representative demo photograph.`,
            }),
          );
        }
      }
      // Four weeks of completed loans, using exactly the production mutation services.
      for (let day = 27; day >= 2; day -= 2) {
        clock = new Date(+now - day * DAY);
        const item = inventory[(27 - day) % inventory.length];
        const borrower = borrowers[((27 - day) / 2) % borrowers.length];
        const reservation = await reservationApi.create(borrower, {
          itemId: item.id,
          startsAt: clock,
          endsAt: new Date(+clock + 6 * 3600000),
        });
        const loan = await loanApi.checkOut(manager, {
          reservationId: reservation.id,
          dueAt: reservation.endsAt,
          condition: { grade: 'GOOD', notes: 'Demo: inspected together at the desk.' },
        });
        clock = new Date(+clock + 4 * 3600000);
        await loanApi.return(manager, {
          loanId: loan.id,
          grade: 'GOOD',
          notes: 'Demo: returned clean, all accessories present.',
        });
      }
      // One damaged return, three currently open loans (one overdue).
      clock = new Date(+now - DAY);
      const damaged = await loanApi.checkOut(manager, {
        walkUp: { itemId: inventory[12].id, borrowerId: borrowers[3].id },
        dueAt: new Date(+clock + 6 * 3600000),
        condition: { grade: 'FAIR', notes: 'Demo: scuffed case.' },
      });
      clock = new Date(+clock + 2 * 3600000);
      await loanApi.return(manager, {
        loanId: damaged.id,
        grade: 'DAMAGED',
        notes: 'Demo: damaged mounting bracket. Awaiting inspection.',
      });
      for (const [index, borrower, age, duration] of [
        [0, 1, 2, 4],
        [4, 2, 1, 3],
        [8, 4, 3, 2],
      ] as const) {
        clock = new Date(+now - age * DAY);
        const dueAt =
          index === 4
            ? new Date(+now + (+labDayBounds(now, env.LAB_TIMEZONE).endsAt - +now) / 2)
            : new Date(+clock + duration * DAY);
        await loanApi.checkOut(manager, {
          walkUp: { itemId: inventory[index].id, borrowerId: borrowers[borrower].id },
          dueAt,
          condition: { grade: 'GOOD', notes: 'Demo: checked and ready for use.' },
        });
      }
      // Today's pickup remains inside its window at any reset time; plus future bookings.
      const today = labDayBounds(now, env.LAB_TIMEZONE);
      clock = new Date(+today.startsAt - DAY);
      await reservationApi.create(borrowers[5], {
        itemId: inventory[2].id,
        startsAt: new Date(+today.startsAt + 9 * 3600000),
        endsAt: new Date(+today.endsAt + 9 * 3600000),
      });
      clock = now;
      for (const [index, borrower, offset] of [
        [1, 1, 2],
        [5, 2, 3],
        [9, 5, 4],
        [16, 3, 5],
      ] as const)
        await reservationApi.create(borrowers[borrower], {
          itemId: inventory[index].id,
          startsAt: new Date(+now + offset * DAY),
          endsAt: new Date(+now + offset * DAY + 4 * 3600000),
        });
      return { seeded: true, items: inventory.length, people: users.length };
    },
    { timeout: 120000, maxWait: 15000 },
  );
}
