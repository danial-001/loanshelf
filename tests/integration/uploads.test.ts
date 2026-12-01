import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { fixture, sql } from './fixtures';
import { db } from '../../src/server/db/client';
import { uploadPhoto } from '../../src/server/services/photos';
import { GET as uploadedPhoto } from '../../src/app/uploads/[name]/route';
import type { UserActor } from '../../src/server/auth/policy';
let manager: UserActor, borrower: UserActor;
beforeEach(async () => {
  const f = await fixture();
  manager = { id: f.managerId, role: 'MANAGER' };
  borrower = { id: f.borrowerId, role: 'BORROWER' };
});
afterAll(async () => {
  await sql.end();
  await db.$disconnect();
});
describe('manager photo upload boundary', () => {
  it('stores a local upload and serves it with a fixed safe content type', async () => {
    const bytes = await readFile('public/catalogue/canon-eos-7d.webp');
    const url = await uploadPhoto(
      manager,
      new File([bytes], 'camera.webp', { type: 'image/webp' }),
    );
    expect(url).toMatch(/^\/uploads\/[a-f0-9-]{36}\.webp$/);
    try {
      const response = await uploadedPhoto(new Request(`http://localhost:3000${url}`), {
        params: Promise.resolve({ name: url.split('/').at(-1)! }),
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('image/webp');
      expect((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format).toBe(
        'webp',
      );
    } finally {
      await unlink(join('public', url.slice(1)));
    }
    expect(
      (
        await uploadedPhoto(new Request('http://localhost:3000/uploads/invalid'), {
          params: Promise.resolve({ name: '../.env' }),
        })
      ).status,
    ).toBe(404);
  });
  it('authorizes before reading a file', async () => {
    await expect(uploadPhoto(borrower, {})).rejects.toHaveProperty('code', 'FORBIDDEN');
  });
  it('rejects oversized, spoofed and undecodable files before storage', async () => {
    let calls = 0;
    const storage = {
      put: async () => {
        calls++;
        return '/uploads/test.webp';
      },
    };
    await expect(
      uploadPhoto(
        manager,
        new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.jpg', { type: 'image/jpeg' }),
        storage,
      ),
    ).rejects.toThrow();
    await expect(
      uploadPhoto(manager, new File(['<svg/>'], 'fake.jpg', { type: 'image/jpeg' }), storage),
    ).rejects.toHaveProperty('code', 'INVALID_INPUT');
    await expect(
      uploadPhoto(
        manager,
        new File([Uint8Array.from([255, 216, 255])], 'broken.jpg', { type: 'image/jpeg' }),
        storage,
      ),
    ).rejects.toHaveProperty('code', 'UPLOAD_FAILED');
    expect(calls).toBe(0);
  });
  it('normalizes a real image and handles storage failure without database writes', async () => {
    const data = await readFile('public/catalogue/canon-eos-7d.webp');
    const file = new File([data], 'camera.webp', { type: 'image/webp' });
    const url = await uploadPhoto(manager, file, {
      put: async (bytes) => {
        expect((await sharp(bytes).metadata()).format).toBe('webp');
        return '/uploads/test.webp';
      },
    });
    expect(url).toBe('/uploads/test.webp');
    await expect(
      uploadPhoto(manager, file, {
        put: async () => {
          throw new Error('Fixture storage failure');
        },
      }),
    ).rejects.toHaveProperty('code', 'UPLOAD_FAILED');
    expect(await db.custodyEvent.count()).toBe(0);
  });
});
