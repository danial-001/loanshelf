import Link from 'next/link';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { catalogue, categoryRank } from '@/server/services/catalogue';
import { items } from '@/server/services/items';
import { bookings } from '@/server/services/bookings';
import { getCurrentUser } from '@/server/auth/current-user';
import { env } from '@/lib/env';
import { KIT_COOKIE, parseKit } from '@/lib/kit';
import { formatDuration, formatShort, labLocalToUtc, localInput } from '@/lib/time';
import { toggleKitAction } from '@/app/actions';
import { Spot } from '@/components/spot';
import { DateRange } from '@/components/date-range';
import { KitTray } from '@/components/kit-tray';
import { Tour } from '@/components/tour';
import { Icon } from '@/components/icons';

const query = z.object({
  search: z.string().max(120).default(''),
  category: z.string().max(80).default(''),
  from: z.string().max(30).default(''),
  to: z.string().max(30).default(''),
  free: z.enum(['1', '']).default(''),
  notice: z.string().max(40).optional(),
});

export default async function Browse({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = query.safeParse(await searchParams);
  const q = parsed.success ? parsed.data : query.parse({});
  const user = await getCurrentUser();
  const tz = env.LAB_TIMEZONE;
  let window = catalogue.defaultWindow();
  let custom = false,
    dateError = '';
  if (q.from && q.to) {
    try {
      const startsAt = labLocalToUtc(q.from, tz),
        endsAt = labLocalToUtc(q.to, tz);
      if (+endsAt <= +startsAt) throw new Error();
      window = { startsAt, endsAt };
      custom = true;
    } catch {
      dateError = 'Those dates don’t work. Showing the coming weekend instead.';
    }
  }
  const [{ cards, totals }, options, next] = await Promise.all([
    catalogue.listModels(user, {
      search: q.search,
      category: q.category,
      ...window,
      onlyFree: q.free === '1',
    }),
    items.options(user),
    user?.role === 'BORROWER' ? bookings.nextPickup(user) : Promise.resolve(null),
  ]);
  const kitIds = user?.role === 'MANAGER' ? [] : parseKit((await cookies()).get(KIT_COOKIE)?.value);
  const kitCards = (await catalogue.listModels(user, { ...window })).cards.filter((c) =>
    kitIds.includes(c.id),
  );
  const from = localInput(window.startsAt, tz),
    to = localInput(window.endsAt, tz);
  const rangeLabel = `${formatShort(window.startsAt, tz)} → ${formatShort(window.endsAt, tz)}`;
  const shortRange = `${formatShort(window.startsAt, tz).split(',')[0]} → ${formatShort(window.endsAt, tz).split(',')[0]}`;
  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams();
    const merged = {
      search: q.search,
      category: q.category,
      from: custom ? from : '',
      to: custom ? to : '',
      free: q.free,
      ...patch,
    };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return p.size ? `/?${p}` : '/';
  };
  const days = Math.round((+window.endsAt - +window.startsAt) / 86400000);
  const manager = user?.role === 'MANAGER';
  const nextUnit = next?.reservations[0];
  return (
    <>
      {next && nextUnit && (
        <div className="wrap" style={{ paddingTop: 18 }}>
          <Link className="next-pickup" href={`/bookings/${next.code}`}>
            <Spot
              cat={nextUnit.item.model.category.slug}
              src={nextUnit.item.model.photoUrl}
              size={52}
            />
            <span className="grow">
              <span className="label-caps">Your next pickup</span>
              <strong style={{ display: 'block' }}>
                {next.reservations.map((r) => r.item.model.name).join(' + ')} ·{' '}
                {formatShort(next.startsAt, tz)} at the Cage A counter
              </strong>
            </span>
            <span
              className="button small secondary"
              style={{ background: 'var(--chip)', borderColor: 'transparent' }}
            >
              Show pickup pass <Icon name="chevron" size={16} />
            </span>
          </Link>
        </div>
      )}
      <main
        id="main-content"
        className="wrap stack"
        style={{ ['--gap' as string]: '22px', paddingTop: 30, paddingBottom: 150 }}
      >
        {q.notice === 'manager-only' && (
          <p className="feedback error" role="status">
            The desk is for lab managers. Your bookings are under My bookings.
          </p>
        )}
        {dateError && (
          <p className="feedback error" role="status">
            {dateError}
          </p>
        )}
        <div className="browse-head">
          <div className="stack" style={{ ['--gap' as string]: '14px' }}>
            <h1 className="display-xl">
              {manager ? (
                'Inventory'
              ) : custom ? (
                <>
                  Gear free
                  <br />
                  for your dates
                </>
              ) : (
                <>
                  Gear free
                  <br />
                  this weekend
                </>
              )}
            </h1>
            <div className="row">
              <DateRange from={from} to={to} label={rangeLabel} timeZone={tz} />
              <span className="pill-note">
                {formatDuration(+window.endsAt - +window.startsAt)} ·{' '}
                {days <= 14 ? 'within the 14-day limit' : 'longer than the 14-day limit'}
              </span>
            </div>
          </div>
          {manager && (
            <Link className="button secondary" href="/desk/items/new">
              Add a unit
            </Link>
          )}
          <p className="muted" style={{ maxWidth: '34ch', textAlign: 'right' }}>
            {cards.length} of {totals.models} models shown, {totals.units} units in the Media &amp;
            Imaging Lab.
          </p>
        </div>

        <div className="filters">
          <nav className="row" aria-label="Category" style={{ ['--gap' as string]: '8px' }}>
            <Link
              className="chip"
              href={href({ category: '' })}
              aria-current={!q.category ? 'page' : undefined}
            >
              Everything
            </Link>
            {[...options.categories]
              .sort((a, b) => categoryRank(a.slug) - categoryRank(b.slug))
              .map((c) => (
                <Link
                  key={c.id}
                  className="chip"
                  data-cat={c.slug}
                  href={href({ category: c.slug })}
                  aria-current={q.category === c.slug ? 'page' : undefined}
                >
                  <span className="swatch" aria-hidden="true" />
                  {c.name}
                </Link>
              ))}
          </nav>
          <Link
            className="toggle-free"
            href={href({ free: q.free === '1' ? '' : '1' })}
            role="switch"
            aria-checked={q.free === '1'}
          >
            <span
              aria-hidden="true"
              className="chip"
              style={{
                padding: '2px 8px',
                background: q.free === '1' ? 'var(--signal)' : 'var(--surface)',
                color: q.free === '1' ? 'var(--on-signal)' : 'var(--muted)',
                borderColor: 'transparent',
              }}
            >
              {q.free === '1' ? 'On' : 'Off'}
            </span>
            Only show what’s free
          </Link>
        </div>

        {cards.length === 0 ? (
          <div className="empty-state">
            <h2>Nothing here is free for your dates</h2>
            <p>
              Try other dates, another category, or turn off “Only show what’s free” to see when
              things free up.
            </p>
            <Link className="button secondary" href="/">
              Reset filters
            </Link>
          </div>
        ) : (
          <ul className="model-grid" aria-label="Equipment">
            {cards.map((c, index) => {
              const inKit = kitIds.includes(c.id);
              const free = c.freeUnits > 0;
              const repair = c.inRepair === c.units;
              const status = free
                ? {
                    cls: 'free',
                    text:
                      c.freeUnits === c.units
                        ? `${c.freeUnits} of ${c.units} free`
                        : `${c.freeUnits} of ${c.units} free`,
                  }
                : repair
                  ? { cls: 'out', text: c.units === 1 ? 'Being repaired' : 'All being repaired' }
                  : {
                      cls: 'busy',
                      text: c.nextFreeAt
                        ? `Free from ${formatShort(c.nextFreeAt, tz).split(',')[0]}`
                        : 'Booked',
                    };
              return (
                <li key={c.id} className={`model-card ${inKit ? 'in-kit' : ''}`}>
                  <Spot
                    cat={c.category.slug}
                    src={c.photoUrl}
                    alt={c.name}
                    className="square"
                    priority={index < 4}
                    dim={repair}
                  >
                    <span className="spot-badge">
                      {c.units} {c.units === 1 ? 'unit' : 'units'}
                    </span>
                    {!manager && (
                      <form action={toggleKitAction}>
                        <input type="hidden" name="modelId" value={c.id} />
                        <button
                          type="submit"
                          className="kit-button"
                          aria-pressed={inKit}
                          disabled={!free && !inKit}
                          aria-label={
                            inKit
                              ? `Remove ${c.name} from your kit`
                              : free
                                ? `Add ${c.name} to your kit`
                                : `${c.name} is not free for your dates`
                          }
                        >
                          {inKit ? '✓ In kit' : free ? '+ Add' : 'Not free'}
                        </button>
                      </form>
                    )}
                  </Spot>
                  <h3>
                    <Link
                      href={`/models/${c.slug}${custom ? `?${new URLSearchParams({ from, to })}` : ''}`}
                    >
                      {c.name}
                    </Link>
                  </h3>
                  <div className="card-meta">
                    <span className={`status ${status.cls}`}>{status.text}</span>
                    <span>{c.spec}</span>
                  </div>
                  <div
                    className="strip"
                    aria-label={c.days.map((d) => `${d.label} ${d.status}`).join(', ')}
                  >
                    {c.days.map((d) => (
                      <span key={d.label} className={d.status}>
                        {d.label}
                      </span>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>
      {!manager && (
        <KitTray
          items={kitCards.map((c) => ({
            id: c.id,
            name: c.name,
            photoUrl: c.photoUrl,
            cat: c.category.slug,
          }))}
          from={from}
          to={to}
          rangeLabel={shortRange}
          signedIn={!!user}
        />
      )}
      <Tour viewer={user ? { role: user.role, name: user.name } : null} />
    </>
  );
}
