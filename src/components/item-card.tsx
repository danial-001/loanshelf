import Link from 'next/link';
import Image from 'next/image';
import type { CatalogueStatus } from '@/domain/booking';
import { Icon } from './icons';
export function StatusChip({ status }: { status: CatalogueStatus }) {
  const kind =
    status === 'Available'
      ? 'available'
      : status === 'Reserved soon'
        ? 'reserved'
        : status === 'Checked out'
          ? 'out'
          : 'maintenance';
  return (
    <span className={`status-chip ${kind}`}>
      <Icon
        name={
          kind === 'available'
            ? 'check'
            : kind === 'reserved'
              ? 'clock'
              : kind === 'out'
                ? 'arrow'
                : 'tool'
        }
        size={14}
      />
      {status}
    </span>
  );
}
export function ItemCard({
  item,
}: {
  item: {
    assetTag: string;
    name: string;
    brand: string;
    model: string;
    photoUrl: string;
    status: CatalogueStatus;
    category: { name: string };
  };
}) {
  return (
    <article className="item-card">
      <Link href={`/items/${item.assetTag}`} aria-labelledby={`item-${item.assetTag}`}>
        <div className="card-photo">
          <Image
            src={item.photoUrl}
            alt={`${item.name} — representative demo photograph`}
            fill
            sizes="(max-width: 639px) 100vw, (max-width: 899px) 50vw, (max-width: 1279px) 33vw, 25vw"
          />
          <span className="asset-tag">{item.assetTag}</span>
          <span className="card-arrow">
            <Icon name="arrow" />
          </span>
        </div>
        <div className="card-copy">
          <p className="eyebrow">{item.category.name}</p>
          <h2 id={`item-${item.assetTag}`}>{item.name}</h2>
          <p className="item-model">
            {item.brand} · {item.model}
          </p>
          <StatusChip status={item.status} />
        </div>
      </Link>
    </article>
  );
}
