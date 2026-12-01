import { items } from '@/server/services/items';
import { apiError } from '@/server/api';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, { params }: { params: Promise<{ tag: string }> }) {
  try {
    const item = await items.getByTag(null, (await params).tag);
    return Response.json(
      {
        item: {
          assetTag: item.assetTag,
          name: item.name,
          brand: item.brand,
          model: item.model,
          description: item.description,
          category: item.category.slug,
          location: item.location.name,
          photoUrl: item.photoUrl,
          photoCredit: item.photoCredit,
          state: item.state,
          status: item.status,
          currentCondition: item.currentCondition,
          bookings: item.bookings,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return apiError(error, request.headers.get('x-request-id'));
  }
}
