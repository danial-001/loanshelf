import { items } from '@/server/services/items';
import { itemFiltersSchema } from '@/lib/schemas';
import { apiError } from '@/server/api';
import { z } from 'zod';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const raw = Object.fromEntries(new URL(request.url).searchParams);
    const query = itemFiltersSchema
      .strict()
      .parse({
        ...raw,
        startsAt:
          raw.startsAt === undefined
            ? undefined
            : z.iso.datetime({ offset: true }).parse(raw.startsAt),
        endsAt:
          raw.endsAt === undefined ? undefined : z.iso.datetime({ offset: true }).parse(raw.endsAt),
      });
    const rows = await items.list(null, query);
    return Response.json(
      {
        items: rows.map((item) => ({
          assetTag: item.assetTag,
          name: item.name,
          brand: item.brand,
          model: item.model,
          photoUrl: item.photoUrl,
          category: item.category.slug,
          state: item.state,
          status: item.status,
          href: `/items/${item.assetTag}`,
        })),
        total: rows.length,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return apiError(error, request.headers.get('x-request-id'));
  }
}
