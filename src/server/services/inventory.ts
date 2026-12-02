import { z } from 'zod';
import { db } from '@/server/db/client';
import { assertCan, type Actor, type UserActor } from '@/server/auth/policy';
import { DomainError } from '@/domain/errors';
import { itemServices } from './items';
import sources from '../../../public/catalogue/sources.json';

/** The lab's equipment: 13 real models (each photo shows that model), 35 units. */
const categories = [
  ['Cameras', 'cameras'],
  ['Lenses', 'lenses'],
  ['Audio', 'audio'],
  ['Lighting', 'lighting'],
  ['Grip & Support', 'grip'],
  ['Microscopy', 'microscopy'],
] as const;
type CategorySlug = (typeof categories)[number][1];

/** 13 real models (photos are of that model), 35 units. */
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

/** Owns the imported equipment records. It cannot sign in and is never the lab's first manager. */
export const INVENTORY_ACCOUNT = { email: 'inventory@loanshelf.system', name: 'Lab inventory' };

/**
 * Load the equipment catalogue. Without {reset} it only runs on an empty database.
 * With {reset: true} it wipes everything (people, bookings, history) and reloads the
 * equipment, in one transaction: used by tests and by the protected admin reset endpoint.
 */
export async function seedInventory(actor: Actor, input: unknown = {}) {
  assertCan(actor, 'seed');
  const { reset } = z.object({ reset: z.boolean().default(false) }).parse(input);
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(7320301)::text`;
      if (!reset && (await tx.item.count())) return { seeded: false };
      if (!reset && (await tx.user.count({ where: { isSystem: false } })))
        throw new DomainError(
          'INVALID_STATE',
          'The database already has accounts. Use the admin reset to start again.',
        );
      if (reset)
        await tx.$executeRaw`TRUNCATE "CustodyEvent", "ConditionReport", "Loan", "Reservation", "Booking", "Item", "Model", "Category", "Location", "LoginAttempt", "User" CASCADE`;
      const now = new Date();
      const system = await tx.user.create({
        data: {
          ...INVENTORY_ACCOUNT,
          // Not an argon2 hash, so no password can ever match it.
          passwordHash: '!',
          role: 'MANAGER',
          isSystem: true,
          createdAt: now,
        },
      });
      const owner: UserActor = { id: system.id, role: 'MANAGER' };
      const itemApi = itemServices({ tx, now: () => now });
      const locations = [];
      for (const name of ['Cage A · shelf 1', 'Cage A · shelf 2', 'Imaging room · cabinet B'])
        locations.push(await tx.location.create({ data: { name } }));
      const categoryIds = new Map<CategorySlug, string>();
      for (const [name, slug] of categories)
        categoryIds.set(slug, (await tx.category.create({ data: { name, slug } })).id);
      let sequence = 0;
      for (const d of definitions) {
        const photo = sources.find((p) => p.key === d.key)!;
        for (let u = 0; u < d.units; u++) {
          sequence++;
          const unit = await itemApi.create(owner, {
            assetTag: `LS-${String(sequence).padStart(4, '0')}`,
            name: d.name,
            brand: d.brand,
            model: d.model,
            description: d.description,
            serialNumber: null,
            categoryId: categoryIds.get(d.category)!,
            locationId: locations[d.category === 'microscopy' ? 2 : sequence % 2].id,
            photoUrl: `/catalogue/${photo.file}`,
            photoCredit: `${photo.author} · ${photo.licence} · ${photo.source} · Background trimmed and converted to WebP.`,
          });
          if (u === 0)
            await tx.model.update({
              where: { id: unit.modelId },
              data: { slug: d.key, specs: d.specs, inTheBag: d.inTheBag },
            });
        }
      }
      return { seeded: true, items: sequence, models: definitions.length };
    },
    { timeout: 120000, maxWait: 15000 },
  );
}
