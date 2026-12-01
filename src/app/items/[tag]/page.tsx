import { notFound, redirect } from 'next/navigation';
import { items } from '@/server/services/items';
import { tagSchema } from '@/lib/schemas';
import { DomainError } from '@/domain/errors';

/** A unit's page is its model's page, focused on that unit's history. */
export default async function UnitPage({ params }: { params: Promise<{ tag: string }> }) {
  const tag = tagSchema.safeParse((await params).tag);
  if (!tag.success) notFound();
  const unit = await items.getByTag(null, tag.data).catch((error: unknown) => {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') notFound();
    throw error;
  });
  redirect(`/models/${unit.modelSlug}?unit=${unit.assetTag}#history`);
}
