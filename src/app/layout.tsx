import type { Metadata } from 'next';
import Link from 'next/link';
import { Geist, Geist_Mono } from 'next/font/google';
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

const text = Geist({ subsets: ['latin'], variable: '--font-text', display: 'swap' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });
export const metadata: Metadata = {
  title: { default: 'LoanShelf', template: '%s · LoanShelf' },
  description:
    'Equipment booking for labs: reserve by date, pick up with a QR code, and keep a full history of every handover.',
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const active = user?.role === 'BORROWER' ? await bookings.activeCount(user) : 0;
  return (
    <html lang="en" className={`${text.variable} ${mono.variable}`} suppressHydrationWarning>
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
                    ? 'Scan or type an asset tag or pickup code'
                    : 'Search equipment'}
                </label>
                <input
                  id="site-search"
                  name={user?.role === 'MANAGER' ? 'tag' : 'search'}
                  type="search"
                  autoComplete="off"
                  placeholder={
                    user?.role === 'MANAGER' ? 'Asset tag or pickup code' : 'Search equipment'
                  }
                />
              </form>
              <div className="header-actions">
                <ThemeToggle />
                {user ? (
                  <AccountMenu name={user.name} role={user.role} />
                ) : (
                  <>
                    <Link className="button quiet small" href="/login">
                      Sign in
                    </Link>
                    <Link className="button primary small" href="/signup">
                      Sign up
                    </Link>
                  </>
                )}
              </div>
            </div>
          </header>
          {children}
          <footer className="site-footer">
            <div className="wrap">
              <p>LoanShelf · Times are {env.LAB_TIMEZONE.replace('_', ' ')} time.</p>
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
