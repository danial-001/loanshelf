import { z } from 'zod';
import sharp from 'sharp';
import { assertCan, type Actor } from '@/server/auth/policy';
import { photoStorage, type PhotoStorage } from '@/server/storage/photos';
import { photoMime, MAX_PHOTO_BYTES } from '@/domain/photos';
import { DomainError } from '@/domain/errors';
export const photoFileSchema = z
  .instanceof(File)
  .refine((f) => f.size > 0 && f.size <= MAX_PHOTO_BYTES, 'Use a photo of up to 5 MB.');
export async function uploadPhoto(
  actor: Actor,
  input: unknown,
  storage: PhotoStorage = photoStorage(),
) {
  assertCan(actor, 'items.manage');
  const file = photoFileSchema.parse(input);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = photoMime(bytes);
  if (!mime || (file.type && file.type !== mime))
    throw new DomainError('INVALID_INPUT', 'Choose a JPEG, PNG or WebP photo.');
  try {
    const normalized = await sharp(bytes, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
    return await storage.put(normalized);
  } catch {
    throw new DomainError('UPLOAD_FAILED');
  }
}
