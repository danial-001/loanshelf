import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireManager } from '@/server/auth/current-user';
import { items } from '@/server/services/items';
import { ItemEditor } from '@/components/item-editor';
import { tagSchema } from '@/lib/schemas';
import { DomainError } from '@/domain/errors';
export default async function EditItem({ params }: { params: Promise<{ tag: string }> }) {
  const actor = await requireManager();
  const tag = tagSchema.safeParse((await params).tag);
  if (!tag.success) notFound();
  const [item, options] = await Promise.all([
    items.getByTag(actor, tag.data).catch((error: unknown) => {
      if (error instanceof DomainError && error.code === 'NOT_FOUND') notFound();
      throw error;
    }),
    items.options(actor),
  ]);
  return (
    <main id="main-content">
      <div className="item-editor">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/desk">Desk</Link>
          <span>/</span>
          <Link href={`/items/${item.assetTag}`}>{item.assetTag}</Link>
          <span>/</span>
          <span>Edit</span>
        </nav>
        <div className="page-heading">
          <div>
            <p className="eyebrow">Keep the details in good order</p>
            <h1>Edit this item.</h1>
            <p className="muted">Changes are recorded in the custody history.</p>
          </div>
        </div>
        <ItemEditor item={item} categories={options.categories} locations={options.locations} />
      </div>
    </main>
  );
}
