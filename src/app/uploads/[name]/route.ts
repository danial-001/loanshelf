import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
export const runtime = 'nodejs';
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const parsed = z
    .string()
    .regex(/^[a-f0-9-]{36}\.webp$/)
    .safeParse((await params).name);
  if (!parsed.success) return new Response('Not found', { status: 404 });
  try {
    const bytes = await readFile(join(process.cwd(), 'public', 'uploads', parsed.data));
    return new Response(bytes, {
      headers: {
        'Content-Type': 'image/webp',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
