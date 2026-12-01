'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
export function NavLinks({ manager }: { manager: boolean }) {
  const path = usePathname();
  return (
    <nav className="primary-nav" aria-label="Primary">
      {[['/', 'Catalogue'], ['/me', 'My loans'], ...(manager ? [['/desk', 'Desk']] : [])].map(
        ([href, label]) => (
          <Link
            key={href}
            href={href}
            aria-current={
              href === '/'
                ? path === '/' || path.startsWith('/items/')
                  ? 'page'
                  : undefined
                : path.startsWith(href)
                  ? 'page'
                  : undefined
            }
          >
            {label}
          </Link>
        ),
      )}
    </nav>
  );
}
