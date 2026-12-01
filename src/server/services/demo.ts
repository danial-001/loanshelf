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
import { bookingServices } from './bookings';
import sources from '../../../public/catalogue/sources.json';

const HOUR = 3_600_000;
const categories = [
  ['Cameras', 'cameras'],
  ['Lenses', 'lenses'],
  ['Audio', 'audio'],
  ['Lighting', 'lighting'],
  ['Grip & Support', 'grip'],
  ['Microscopy', 'microscopy'],
] as const;
type CategorySlug = (typeof categories)[number][1];

/** 13 real models (photos are of that model), 35 fictional units. */
const definitions: {
  key: string;
  category: CategorySlug;
  name: string;
  brand: string;
  model: string;
  units: number;
  description: string;
  specs: { label: string; value: string }[];
  inTheBag: string;
}[] = [
  {
    key: 'canon-eos-5d-mk2',
    category: 'cameras',
    name: 'Canon EOS 5D Mark II + 50mm',
    brand: 'Canon',
    model: 'EOS 5D Mark II',
    units: 3,
    description: 'Full-frame stills and 1080p video. Comes as a kit with the 50mm f/1.4 fitted.',
    specs: [
      { label: 'Sensor', value: 'Full-frame DSLR' },
      { label: 'Mount', value: 'Canon EF' },
      { label: 'Video', value: '1080p' },
      { label: 'Weight', value: '810 g body' },
    ],
    inTheBag:
      'Body with strap, EF 50mm f/1.4 with caps, 2 × LP-E6 batteries, charger, 16 GB CF card.',
  },
  {
    key: 'canon-eos-7d',
    category: 'cameras',
    name: 'Canon EOS 7D',
    brand: 'Canon',
    model: 'EOS 7D',
    units: 2,
    description:
      'A fast APS-C body for sport and wildlife practice. Body only; pair it with a lens.',
    specs: [
      { label: 'Sensor', value: 'APS-C DSLR body' },
      { label: 'Mount', value: 'Canon EF / EF-S' },
      { label: 'Burst', value: '8 fps' },
      { label: 'Weight', value: '820 g' },
    ],
    inTheBag: 'Body with strap and cap, 2 × LP-E6 batteries, charger, 16 GB CF card.',
  },
  {
    key: 'nikon-d200',
    category: 'cameras',
    name: 'Nikon D200 + 18–70mm',
    brand: 'Nikon',
    model: 'D200',
    units: 2,
    description: 'A sturdy teaching kit for the Nikon mount, with the 18–70mm zoom.',
    specs: [
      { label: 'Sensor', value: 'APS-C DSLR kit' },
      { label: 'Mount', value: 'Nikon F' },
      { label: 'Lens', value: '18–70mm f/3.5–4.5' },
      { label: 'Weight', value: '1.2 kg with lens' },
    ],
    inTheBag:
      'Body with strap, 18–70mm with hood and caps, EN-EL3e battery, charger, 8 GB CF card.',
  },
  {
    key: 'sony-a700',
    category: 'cameras',
    name: 'Sony α700',
    brand: 'Sony',
    model: 'Alpha A700',
    units: 2,
    description: 'An APS-C body with in-body stabilisation, for the Sony A-mount lenses.',
    specs: [
      { label: 'Sensor', value: 'APS-C DSLR body' },
      { label: 'Mount', value: 'Sony A' },
      { label: 'Stabilisation', value: 'In-body' },
      { label: 'Weight', value: '690 g' },
    ],
    inTheBag: 'Body with strap and cap, NP-FM500H battery, charger, 8 GB CF card.',
  },
  {
    key: 'canon-ef-100-macro',
    category: 'lenses',
    name: 'Canon EF 100mm f/2.8L Macro',
    brand: 'Canon',
    model: 'EF 100mm f/2.8L Macro IS USM',
    units: 2,
    description: 'Life-size macro with stabilisation. Also a sharp portrait lens.',
    specs: [
      { label: 'Type', value: 'Macro lens · EF' },
      { label: 'Aperture', value: 'f/2.8' },
      { label: 'Magnification', value: '1:1' },
      { label: 'Weight', value: '625 g' },
    ],
    inTheBag: 'Lens with front and rear caps, ET-73 hood, padded pouch.',
  },
  {
    key: 'zoom-h1',
    category: 'audio',
    name: 'Zoom H1 recorder',
    brand: 'Zoom',
    model: 'H1',
    units: 4,
    description: 'A pocket stereo recorder for interviews, ambience and Foley practice.',
    specs: [
      { label: 'Type', value: 'Stereo · microSD' },
      { label: 'Mics', value: 'X/Y pair' },
      { label: 'Power', value: '1 × AA' },
      { label: 'Weight', value: '60 g' },
    ],
    inTheBag: 'Recorder, windscreen, 2 × AA batteries, 16 GB microSD card.',
  },
  {
    key: 'blue-yeti',
    category: 'audio',
    name: 'Blue Yeti microphone',
    brand: 'Blue',
    model: 'Yeti',
    units: 1,
    description: 'A USB studio microphone for voice-over and podcasts. Plug in and record.',
    specs: [
      { label: 'Type', value: 'USB · 3 capsules' },
      { label: 'Patterns', value: '4' },
      { label: 'Output', value: 'USB, 3.5 mm monitor' },
      { label: 'Weight', value: '1.5 kg with stand' },
    ],
    inTheBag: 'Microphone on desk stand, USB cable.',
  },
  {
    key: 'sony-mdr-cd580',
    category: 'audio',
    name: 'Sony MDR-CD580',
    brand: 'Sony',
    model: 'MDR-CD580',
    units: 5,
    description: 'Comfortable closed headphones for monitoring and editing.',
    specs: [
      { label: 'Type', value: 'Closed headphones' },
      { label: 'Plug', value: '3.5 mm + 6.3 mm adapter' },
      { label: 'Cable', value: '3 m' },
    ],
    inTheBag: 'Headphones, 6.3 mm adapter.',
  },
  {
    key: 'sony-ecm-ms907',
    category: 'audio',
    name: 'Sony ECM-MS907',
    brand: 'Sony',
    model: 'ECM-MS907',
    units: 2,
    description: 'A compact mid-side stereo microphone for recorders and cameras.',
    specs: [
      { label: 'Type', value: 'Stereo microphone' },
      { label: 'Pattern', value: 'M-S, 90°/120°' },
      { label: 'Power', value: '1 × AA' },
    ],
    inTheBag: 'Microphone, stand, windscreen, AA battery.',
  },
  {
    key: 'canon-speedlite-188a',
    category: 'lighting',
    name: 'Canon Speedlite 188A',
    brand: 'Canon',
    model: 'Speedlite 188A',
    units: 2,
    description: 'A simple hot-shoe flash for learning fill flash and bounce.',
    specs: [
      { label: 'Type', value: 'Hot-shoe flash' },
      { label: 'Guide number', value: '18' },
      { label: 'Power', value: '2 × AA' },
    ],
    inTheBag: 'Flash with stand, 2 × AA batteries, soft case.',
  },
  {
    key: 'gitzo-1541t',
    category: 'grip',
    name: 'Gitzo 1541T tripod',
    brand: 'Gitzo',
    model: '1541T Traveler',
    units: 3,
    description: 'A light carbon tripod that packs small. Holds a DSLR with a long lens.',
    specs: [
      { label: 'Type', value: 'Carbon · 4 sections' },
      { label: 'Max height', value: '1.35 m' },
      { label: 'Load', value: '8 kg' },
      { label: 'Weight', value: '1 kg' },
    ],
    inTheBag: 'Tripod with ball head and quick-release plate, carry bag.',
  },
  {
    key: 'joby-gorillapod',
    category: 'grip',
    name: 'Joby GorillaPod',
    brand: 'Joby',
    model: 'GorillaPod',
    units: 4,
    description: 'A flexible mini tripod that wraps around rails and branches.',
    specs: [
      { label: 'Type', value: 'Flexible mini tripod' },
      { label: 'Load', value: '325 g' },
    ],
    inTheBag: 'GorillaPod with quick-release clip.',
  },
  {
    key: 'olympus-ch2',
    category: 'microscopy',
    name: 'Olympus CH2 microscope',
    brand: 'Olympus',
    model: 'CH2',
    units: 3,
    description: 'A binocular teaching microscope. Carry upright and return with the dust cover.',
    specs: [
      { label: 'Type', value: '40–1000× · binocular' },
      { label: 'Light', value: 'Built-in' },
      { label: 'Objectives', value: '4×, 10×, 40×, 100× oil' },
    ],
    inTheBag: 'Microscope, dust cover, immersion oil, lens tissue.',
  },
];

const people = [
  ['Omar Shaikh', 'omar.manager@demo.loanshelf', 'MANAGER'],
  ['Nadia Qureshi', 'nadia.manager@demo.loanshelf', 'MANAGER'],
  ['Ayesha Raza', 'ayesha.borrower@demo.loanshelf', 'BORROWER'],
  ['Bilal Ahmed', 'bilal.borrower@demo.loanshelf', 'BORROWER'],
  ['Hira Siddiqui', 'hira.borrower@demo.loanshelf', 'BORROWER'],
  ['Maya Chen', 'maya.borrower@demo.loanshelf', 'BORROWER'],
  ['Daniel Okafor', 'daniel.borrower@demo.loanshelf', 'BORROWER'],
  ['Zara Hussain', 'zara.borrower@demo.loanshelf', 'BORROWER'],
  ['Sana Mirza', 'sana.borrower@demo.loanshelf', 'BORROWER'],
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
        await tx.$executeRaw`TRUNCATE "CustodyEvent", "ConditionReport", "Loan", "Reservation", "Booking", "Item", "Model", "Category", "Location", "Session", "LoginAttempt", "User" CASCADE`;
      const now = new Date();
      let clock = new Date(+now - 29 * DAY);
      const context = { tx, now: () => clock };
      const itemApi = itemServices(context),
        reservationApi = reservationServices(context),
        loanApi = loanServices(context),
        bookingApi = bookingServices(context);

      const users: UserActor[] = [];
      for (const [name, email, role] of people) {
        const user = await tx.user.create({
          data: { name, email, role, passwordHash, isDemo: true, createdAt: clock },
        });
        users.push({ id: user.id, role: user.role });
      }
      const manager = users[0];
      const [ayesha, bilal, hira, maya, daniel, zara, sana] = users.slice(2);

      const locations = [];
      for (const name of ['Cage A · shelf 1', 'Cage A · shelf 2', 'Imaging room · cabinet B'])
        locations.push(await tx.location.create({ data: { name } }));
      const categoryIds = new Map<CategorySlug, string>();
      for (const [name, slug] of categories)
        categoryIds.set(slug, (await tx.category.create({ data: { name, slug } })).id);

      // Units are created through the item service, which creates each model once.
      const unitsByModel = new Map<string, { id: string; assetTag: string }[]>();
      let sequence = 0;
      for (const d of definitions) {
        const photo = sources.find((p) => p.key === d.key)!;
        const list: { id: string; assetTag: string }[] = [];
        for (let u = 0; u < d.units; u++) {
          sequence++;
          const unit = await itemApi.create(manager, {
            assetTag: `LS-${String(sequence).padStart(4, '0')}`,
            name: d.name,
            brand: d.brand,
            model: d.model,
            description: d.description,
            serialNumber: `DEMO-${String(sequence).padStart(4, '0')}`,
            categoryId: categoryIds.get(d.category)!,
            locationId: locations[d.category === 'microscopy' ? 2 : sequence % 2].id,
            photoUrl: `/catalogue/${photo.file}`,
            photoCredit: `${photo.author} · ${photo.licence} · ${photo.source} · Background trimmed and converted to WebP.`,
          });
          list.push({ id: unit.id, assetTag: unit.assetTag });
          if (u === 0)
            await tx.model.update({
              where: { id: unit.modelId },
              data: { slug: d.key, specs: d.specs, inTheBag: d.inTheBag },
            });
        }
        unitsByModel.set(d.key, list);
      }
      const modelId = async (key: string) =>
        (await tx.model.findUniqueOrThrow({ where: { slug: key } })).id;
      const modelIds = async (keys: string[]) => {
        const ids: string[] = [];
        for (const key of keys) ids.push(await modelId(key));
        return ids;
      };

      /** Book a kit, hand every unit over, and (optionally) return each one later. */
      async function kit(
        borrower: UserActor,
        keys: string[],
        startDaysAgo: number,
        hours: number,
        returnAs?: { grade: 'GOOD' | 'FAIR' | 'DAMAGED'; notes: string }[],
      ) {
        clock = new Date(+now - startDaysAgo * DAY - 2 * HOUR);
        const startsAt = new Date(+clock + HOUR);
        const booking = await bookingApi.createKit(borrower, {
          modelIds: await modelIds(keys),
          startsAt,
          endsAt: new Date(+startsAt + hours * HOUR),
        });
        clock = startsAt;
        const loanIds: string[] = [];
        for (const r of booking.reservations)
          loanIds.push(
            (
              await loanApi.checkOut(manager, {
                reservationId: r.id,
                dueAt: r.endsAt,
                condition: { grade: 'GOOD', notes: 'Checked together at the counter.' },
              })
            ).id,
          );
        if (returnAs) {
          clock = new Date(+startsAt + (hours - 1) * HOUR);
          for (const [i, id] of loanIds.entries())
            await loanApi.return(manager, { loanId: id, ...(returnAs[i] ?? returnAs[0]) });
        }
        return booking;
      }
      const good = [{ grade: 'GOOD' as const, notes: 'All accessories back, clean.' }];

      // Four weeks of completed kits (the history and "Often booked with" data).
      await kit(bilal, ['canon-eos-5d-mk2', 'gitzo-1541t'], 27, 30, good);
      await kit(hira, ['olympus-ch2'], 25, 6, good);
      await kit(maya, ['zoom-h1', 'sony-mdr-cd580'], 24, 28, good);
      await kit(ayesha, ['canon-eos-5d-mk2'], 21, 52, [
        { grade: 'FAIR', notes: 'Sensor needs a clean.' },
      ]);
      await kit(daniel, ['blue-yeti', 'sony-mdr-cd580'], 19, 30, good);
      await kit(zara, ['canon-eos-7d', 'canon-ef-100-macro', 'gitzo-1541t'], 17, 50, good);
      await kit(sana, ['nikon-d200', 'joby-gorillapod'], 15, 28, good);
      await kit(bilal, ['canon-eos-5d-mk2', 'canon-ef-100-macro', 'gitzo-1541t'], 13, 50, good);
      await kit(hira, ['olympus-ch2'], 11, 6, good);
      await kit(maya, ['zoom-h1', 'sony-ecm-ms907'], 9, 28, good);
      await kit(daniel, ['sony-a700', 'joby-gorillapod'], 7, 30, good);
      await kit(zara, ['canon-eos-5d-mk2', 'gitzo-1541t'], 5, 30, good);

      // Both Speedlites came back damaged: they are being repaired.
      await kit(sana, ['canon-speedlite-188a'], 4, 6, [
        { grade: 'DAMAGED', notes: 'Hot-shoe foot cracked.' },
      ]);
      await kit(bilal, ['canon-speedlite-188a'], 3, 6, [
        { grade: 'DAMAGED', notes: 'Flash tube does not fire.' },
      ]);

      // Out now: the 7D with Bilal (due in two days), headphones with Sana (due later today),
      // and a Zoom H1 with Maya that was due last night (late).
      await kit(bilal, ['canon-eos-7d'], 1, 24 * 3);
      const today = labDayBounds(now, env.LAB_TIMEZONE);
      clock = new Date(+now - 3 * HOUR);
      const headphones = await reservationApi.create(sana, {
        itemId: unitsByModel.get('sony-mdr-cd580')![4].id,
        startsAt: new Date(+clock + 60_000),
        endsAt: new Date(Math.max(+today.endsAt - HOUR, +now + 2 * HOUR)),
      });
      clock = new Date(+clock + 2 * 60_000);
      await loanApi.checkOut(manager, {
        reservationId: headphones.id,
        dueAt: headphones.endsAt,
        condition: { grade: 'GOOD', notes: 'Checked together at the counter.' },
      });
      await kit(maya, ['zoom-h1'], 2, 30);

      // Bookings still to collect: today's pickups and Ayesha's macro lens tomorrow.
      clock = new Date(+now - DAY);
      const pickupsToday: [UserActor, string[], number][] = [
        [hira, ['olympus-ch2'], 14],
        [daniel, ['blue-yeti'], 16],
        [zara, ['nikon-d200', 'joby-gorillapod'], 17],
      ];
      for (const [who, keys, hour] of pickupsToday) {
        const startsAt = new Date(Math.max(+today.startsAt + hour * HOUR, +now + HOUR));
        await bookingApi.createKit(who, {
          modelIds: await modelIds(keys),
          startsAt,
          endsAt: new Date(+startsAt + 26 * HOUR),
        });
      }
      const tomorrow = new Date(+today.endsAt + 14 * HOUR);
      await bookingApi.createKit(ayesha, {
        modelIds: [await modelId('canon-ef-100-macro')],
        startsAt: tomorrow,
        endsAt: new Date(+tomorrow + 28 * HOUR),
      });
      clock = now;
      const units = [...unitsByModel.values()].reduce((n, l) => n + l.length, 0);
      return { seeded: true, items: units, models: definitions.length, people: users.length };
    },
    { timeout: 180000, maxWait: 15000 },
  );
}
