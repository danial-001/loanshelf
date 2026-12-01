import Link from 'next/link';
import { requireManager } from '@/server/auth/current-user';
import { items } from '@/server/services/items';
import { ItemEditor } from '@/components/item-editor';
export default async function NewItem() {
  const actor = await requireManager();
  const options = await items.options(actor);
  return (
    <main id="main-content">
      <div className="item-editor">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/desk">Desk</Link>
          <span>/</span>
          <span>Add an item</span>
        </nav>
        <div className="page-heading">
          <div>
            <p className="eyebrow">Make room for something useful</p>
            <h1>Add to the shelf.</h1>
            <p className="muted">One record for one physical piece of equipment.</p>
          </div>
        </div>
        <ItemEditor categories={options.categories} locations={options.locations} />
      </div>
    </main>
  );
}
