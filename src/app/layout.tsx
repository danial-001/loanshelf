import type { Metadata } from 'next';
import Link from 'next/link';
import { Red_Hat_Display, Red_Hat_Text } from 'next/font/google';
import { headers } from 'next/headers';
import './globals.css';
import { env } from '@/lib/env';
import { getCurrentUser } from '@/server/auth/current-user';
import { bookings } from '@/server/services/bookings';
import { Notifications } from '@/components/notifications';
import { ThemeToggle } from '@/components/theme';
import { NavLinks } from '@/components/nav-links';
import { AccountMenu } from '@/components/account-menu';
import { Icon } from '@/components/icons';

const display = Red_Hat_Display({
  subsets: ['latin'],
  weight: ['500', '700', '900'],
  variable: '--font-display',
  display: 'swap',
});
const text = Red_Hat_Text({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-text',
  display: 'swap',
});
export const metadata: Metadata = {
  title: { default: 'LoanShelf', template: '%s · LoanShelf' },
  description:
    'Book lab equipment by the date, collect it with a QR pass, and see every handover in a history nobody can rewrite.',
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const active = user?.role === 'BORROWER' ? await bookings.activeCount(user) : 0;
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`} suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html:
              "try{const t=localStorage.getItem('loanshelf-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}",
          }}
        />
      </head>
      <body>
        <Notifications>
          <a className="skip-link" href="#main-content">
            Skip to content
          </a>
          <header className="site-header">
            <div className="wrap">
              <Link className="wordmark" href={user?.role === 'MANAGER' ? '/desk' : '/'}>
                <span className="logo-mark" aria-hidden="true" />
                LoanShelf
              </Link>
              <NavLinks manager={user?.role === 'MANAGER'} bookings={active} />
              <form
                className="header-search"
                action={user?.role === 'MANAGER' ? '/desk' : '/'}
                role="search"
              >
                <Icon name={user?.role === 'MANAGER' ? 'scan' : 'search'} />
                <label htmlFor="site-search" className="sr-only">
                  {user?.role === 'MANAGER'
                    ? 'Scan or type a tag or pass code'
                    : 'Search gear or tags'}
                </label>
                <input
                  id="site-search"
                  name={user?.role === 'MANAGER' ? 'tag' : 'search'}
                  type="search"
                  autoComplete="off"
                  placeholder={
                    user?.role === 'MANAGER'
                      ? 'Scan or type a tag or pass code'
                      : 'Search gear or tags'
                  }
                />
                <span className="kbd" aria-hidden="true">
                  /
                </span>
              </form>
              <div className="header-actions">
                <ThemeToggle />
                {user ? (
                  <AccountMenu name={user.name} role={user.role} />
                ) : (
                  <Link className="button secondary small" href="/login">
                    Sign in
                  </Link>
                )}
              </div>
            </div>
          </header>
          {children}
          <footer className="site-footer">
            <div className="wrap">
              <p>Media &amp; Imaging Lab · Times are {env.LAB_TIMEZONE.replace('_', ' ')} time.</p>
              {env.DEMO_MODE && (
                <p>
                  <span className="demo-dot" aria-hidden="true" />
                  Demo with fictional people and bookings. It resets every day.
                </p>
              )}
              <p>
                <a href="/catalogue/CREDITS.md">Photo credits</a>
              </p>
            </div>
          </footer>
        </Notifications>
      </body>
    </html>
  );
}
