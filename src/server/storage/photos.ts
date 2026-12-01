import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { put } from '@vercel/blob';
import { env } from '@/lib/env';
export interface PhotoStorage {
  put(bytes: Uint8Array): Promise<string>;
}
export class LocalDiskStorage implements PhotoStorage {
  async put(bytes: Uint8Array) {
    const name = `${randomUUID()}.webp`;
    const directory = join(process.cwd(), 'public', 'uploads');
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, name), bytes, { flag: 'wx' });
    return `/uploads/${name}`;
  }
}
export class VercelBlobStorage implements PhotoStorage {
  async put(bytes: Uint8Array) {
    const blob = await put(`photos/${randomUUID()}.webp`, Buffer.from(bytes), {
      access: 'public',
      contentType: 'image/webp',
      addRandomSuffix: true,
      token: env.BLOB_READ_WRITE_TOKEN,
    });
    return blob.url;
  }
}
export function photoStorage(): PhotoStorage {
  return env.BLOB_READ_WRITE_TOKEN ? new VercelBlobStorage() : new LocalDiskStorage();
}
