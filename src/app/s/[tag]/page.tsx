import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/current-user';
import { items } from '@/server/services/items';
import { tagSchema } from '@/lib/schemas';
import { DomainError } from '@/domain/errors';
export default async function ScanLink({ params }: { params: Promise<{ tag: string }> }) {
  const tag = tagSchema.safeParse((await params).tag);
  if (!tag.success) notFound();
  const actor = await getCurrentUser();
  await items.getByTag(actor, tag.data).catch((error: unknown) => {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') notFound();
    throw error;
  });
  redirect(actor?.role === 'MANAGER' ? `/desk?tag=${tag.data}` : `/items/${tag.data}`);
}
