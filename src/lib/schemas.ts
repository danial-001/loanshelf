import { z } from 'zod';
import { assetTagPattern, grades } from '@/domain/booking';
export const idSchema = z.uuid();
export const tagSchema = z.string().regex(assetTagPattern, 'Use an asset tag such as LS-0001.');
export const windowSchema = z
  .object({ startsAt: z.coerce.date(), endsAt: z.coerce.date() })
  .refine((v) => +v.endsAt > +v.startsAt, {
    message: 'Return must be after pickup.',
    path: ['endsAt'],
  });
export const reservationSchema = z
  .object({ itemId: idSchema, startsAt: z.coerce.date(), endsAt: z.coerce.date() })
  .refine((v) => +v.endsAt > +v.startsAt, {
    message: 'Return must be after pickup.',
    path: ['endsAt'],
  });
export const photoUrlSchema = z
  .string()
  .min(1)
  .max(2048)
  .refine(
    (v) =>
      /^\/(catalogue|uploads)\/[a-zA-Z0-9_-]+\.(webp|jpg|jpeg|png)$/.test(v) ||
      /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/[a-zA-Z0-9/_.-]+$/.test(v),
    'Use a catalogue photo or an uploaded photo.',
  );
export const conditionSchema = z.object({
  grade: z.enum(grades),
  notes: z.string().trim().max(2000).default(''),
  photoUrl: photoUrlSchema.optional(),
});
export const itemSchema = z.object({
  assetTag: tagSchema,
  name: z.string().trim().min(1).max(120),
  brand: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(80),
  serialNumber: z.string().trim().max(100).nullable().optional(),
  description: z.string().trim().min(1).max(3000),
  categoryId: idSchema,
  locationId: idSchema,
  photoUrl: photoUrlSchema,
  photoCredit: z.string().trim().max(2000).nullable().optional(),
  currentCondition: z.enum(grades).default('GOOD'),
});
export const itemFiltersSchema = z
  .object({
    search: z.string().trim().max(120).default(''),
    category: z.string().max(80).default(''),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().optional(),
  })
  .superRefine((v, ctx) => {
    if (
      (v.startsAt && !v.endsAt) ||
      (!v.startsAt && v.endsAt) ||
      (v.startsAt && v.endsAt && +v.endsAt <= +v.startsAt)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'Choose a valid pickup and return range.',
      });
  });
