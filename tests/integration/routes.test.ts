import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { fixture, sql } from './fixtures';
import { db } from '../../src/server/db/client';
import { GET as getHealth } from '../../src/app/api/health/route';
import { GET as getItems } from '../../src/app/api/v1/items/route';
import { GET as getItem } from '../../src/app/api/v1/items/[tag]/route';
import { POST as resetInventory } from '../../src/app/api/admin/reset/route';
import { proxy } from '../../src/proxy';
import { env } from '../../src/lib/env';
beforeEach(async () => {
  await fixture();
});
afterAll(async () => {
  await sql.end();
  await db.$disconnect();
});
describe('JSON and security boundaries', () => {
  it('health pings real Postgres and reports version without caching', async () => {
    const result = await getHealth(new Request('http://localhost:3000/api/health'));
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({
      status: 'ok',
      database: 'reachable',
      version: env.APP_VERSION,
    });
    expect(result.headers.get('Cache-Control')).toBe('no-store');
  });
  it('items returns the documented public shape and validates every query', async () => {
    const response = await getItems(
      new Request('http://localhost:3000/api/v1/items?search=fixture'),
    );
    expect(await response.json()).toMatchObject({
      total: 1,
      items: [
        {
          assetTag: 'LS-0001',
          category: 'cameras',
          state: 'ACTIVE',
          status: 'Available',
          href: '/items/LS-0001',
        },
      ],
    });
    const invalid = await getItems(new Request('http://localhost:3000/api/v1/items?unknown=yes'));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toHaveProperty('error.code', 'INVALID_INPUT');
    const reversed = await getItems(
      new Request('http://localhost:3000/api/v1/items?startsAt=2026-12-02&endsAt=2026-12-01'),
    );
    expect(reversed.status).toBe(400);
  });
  it('item JSON excludes identities and uses consistent not-found errors', async () => {
    const response = await getItem(new Request('http://localhost:3000/api/v1/items/LS-0001'), {
      params: Promise.resolve({ tag: 'LS-0001' }),
    });
    const body = await response.json();
    expect(body.item.assetTag).toBe('LS-0001');
    expect(body.item).not.toHaveProperty('user');
    expect(body.item).not.toHaveProperty('loans');
    const missing = await getItem(new Request('http://localhost:3000/api/v1/items/LS-9999'), {
      params: Promise.resolve({ tag: 'LS-9999' }),
    });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toHaveProperty('error.code', 'NOT_FOUND');
  });
  it('admin reset refuses missing or wrong secrets and is hidden when unset', async () => {
    const url = 'http://localhost:3000/api/admin/reset';
    const previous = env.RESET_SECRET;
    env.RESET_SECRET = 'x'.repeat(40);
    try {
      expect((await resetInventory(new Request(url, { method: 'POST' }))).status).toBe(401);
      const wrong = new Request(url, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + 'y'.repeat(40) },
      });
      expect((await resetInventory(wrong)).status).toBe(401);
      env.RESET_SECRET = undefined;
      expect((await resetInventory(new Request(url, { method: 'POST' }))).status).toBe(404);
    } finally {
      env.RESET_SECRET = previous;
    }
    expect(await db.item.count()).toBe(1);
  });
  it('Proxy generates a nonce/request ID and restricts the camera to the desk', async () => {
    const response = await proxy(new NextRequest('http://localhost:3000/desk'));
    expect(response.headers.get('x-request-id')).toMatch(/^[a-f0-9-]{36}$/);
    expect(response.headers.get('Content-Security-Policy')).toContain("'nonce-");
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Permissions-Policy')).toContain('camera=(self)');
    expect(
      (await proxy(new NextRequest('http://localhost:3000/'))).headers.get('Permissions-Policy'),
    ).toContain('camera=()');
  });
});
