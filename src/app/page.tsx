import Link from 'next/link';
import { z } from 'zod';
import { items } from '@/server/services/items';
import { env } from '@/lib/env';
import { labLocalToUtc } from '@/lib/time';
import { ItemCard } from '@/components/item-card';
import { Empty } from '@/components/empty';
import { DateFilter } from '@/components/date-filter';
import { Icon } from '@/components/icons';
export default async function Catalogue({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const query = z
    .object({
      search: z.string().max(120).default(''),
      category: z.string().max(80).default(''),
      from: z.string().max(30).default(''),
      to: z.string().max(30).default(''),
    })
    .safeParse(raw);
  const filters = query.success ? query.data : { search: '', category: '', from: '', to: '' };
  let validation = query.success ? '' : 'Check your filters and try again.';
  let dates: { startsAt?: Date; endsAt?: Date } = {};
  if (filters.from || filters.to) {
    try {
      const startsAt = labLocalToUtc(filters.from, env.LAB_TIMEZONE),
        endsAt = labLocalToUtc(filters.to, env.LAB_TIMEZONE);
      if (+endsAt <= +startsAt) throw new Error();
      dates = { startsAt, endsAt };
    } catch {
      validation = 'Choose a pickup and a later return time.';
    }
  }
  const [catalogue, options] = await Promise.all([
    items.list(null, { search: filters.search, category: filters.category, ...dates }),
    items.options(null),
  ]);
  function href(category: string, clearDates = false) {
    const params = new URLSearchParams();
    if (filters.search) params.set('search', filters.search);
    if (category) params.set('category', category);
    if (!clearDates && filters.from) params.set('from', filters.from);
    if (!clearDates && filters.to) params.set('to', filters.to);
    return params.size ? `/?${params}` : '/';
  }
  return (
    <main id="main-content">
      <section className="hero">
        <div>
          <p className="eyebrow">Media &amp; Imaging Lab / The catalogue</p>
          <h1>
            Equipment for
            <br />
            your next idea.
          </h1>
          <p className="hero-description">
            A shared shelf for curious minds. Find your tools, book a window, and make something.
          </p>
        </div>
        <div className="hero-aside" aria-label="How borrowing works">
          <p>
            <span>01</span> Reserve your window
          </p>
          <p>
            <span>02</span> Collect at the desk
          </p>
          <p>
            <span>03</span> Return with care
          </p>
        </div>
      </section>
      {raw.notice === 'manager-only' && (
        <p className="feedback error" role="status">
          The desk is available to lab managers. Your loans are on the My loans page.
        </p>
      )}
      <section className="catalogue-toolbar" aria-label="Catalogue filters">
        <form id="catalogue-filters" action="/" className="filter-row">
          <label className="search-box">
            <Icon name="search" />
            <span className="sr-only">Search equipment</span>
            <input
              name="search"
              type="search"
              defaultValue={filters.search}
              placeholder="Search by name, brand or asset tag…"
              maxLength={120}
            />
          </label>
          <input type="hidden" name="category" value={filters.category} />
          <button className="button primary" type="submit">
            Search
          </button>
          <DateFilter
            from={filters.from}
            to={filters.to}
            timeZone={env.LAB_TIMEZONE}
            clearHref={href(filters.category, true)}
          />
        </form>
        <nav className="category-pills" aria-label="Equipment categories">
          <Link href={href('')} aria-current={!filters.category ? 'true' : undefined}>
            All equipment
          </Link>
          {options.categories.map((category) => (
            <Link
              key={category.id}
              href={href(category.slug)}
              aria-current={filters.category === category.slug ? 'true' : undefined}
            >
              {category.name}
            </Link>
          ))}
        </nav>
      </section>
      {validation && (
        <p className="feedback error" role="alert" style={{ marginBottom: 24 }}>
          {validation}{' '}
          <Link className="text-link" href="/">
            Reset filters
          </Link>
        </p>
      )}
      <div className="results-meta">
        <p>
          <strong>{catalogue.length}</strong> {catalogue.length === 1 ? 'item' : 'items'} on the
          shelf{filters.from && filters.to && !validation ? ' · Free for your whole window' : ''}
        </p>
        <p>One physical item. One booking.</p>
      </div>
      <section className="catalogue-grid" aria-label="Equipment">
        {catalogue.length ? (
          catalogue.map((item) => <ItemCard item={item} key={item.id} />)
        ) : (
          <Empty title="Nothing on this shelf just yet." href="/" link="Clear the filters">
            Try a different category, search term or borrowing window.
          </Empty>
        )}
      </section>
    </main>
  );
}
