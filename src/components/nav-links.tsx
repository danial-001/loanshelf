'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function NavLinks({ manager, bookings }: { manager: boolean; bookings: number }) {
  const path = usePathname();
  const links: { href: string; label: string; match: (p: string) => boolean; count?: number }[] =
    manager
      ? [
          { href: '/desk', label: 'Today', match: (p) => p === '/desk' },
          { href: '/', label: 'Inventory', match: (p) => p === '/' || p.startsWith('/models') },
          { href: '/desk/labels', label: 'QR labels', match: (p) => p.startsWith('/desk/labels') },
          { href: '/desk/people', label: 'People', match: (p) => p.startsWith('/desk/people') },
        ]
      : [
          { href: '/', label: 'Browse', match: (p) => p === '/' || p.startsWith('/models') },
          {
            href: '/me',
            label: 'My bookings',
            match: (p) => p.startsWith('/me') || p.startsWith('/bookings'),
            count: bookings,
          },
        ];
  return (
    <nav className="primary-nav" aria-label="Main">
      {links.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.match(path) ? 'page' : undefined}>
          {l.label}
          {l.count ? (
            <span className="nav-count" aria-label={`${l.count} active`}>
              {l.count}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
