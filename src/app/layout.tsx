import type { Metadata } from 'next';
import Link from 'next/link';
import { Bricolage_Grotesque, Geist, Geist_Mono } from 'next/font/google';
import { headers } from 'next/headers';
import './globals.css';
import { env } from '@/lib/env';
import { getCurrentUser } from '@/server/auth/current-user';
import { Notifications } from '@/components/notifications';
import { ThemeToggle } from '@/components/theme';
import { NavLinks } from '@/components/nav-links';
import { AccountMenu } from '@/components/account-menu';
import { Icon } from '@/components/icons';
const display = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});
const ui = Geist({ subsets: ['latin'], variable: '--font-ui', display: 'swap' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-data', display: 'swap' });
export const metadata: Metadata = {
  title: 'LoanShelf',
  description: 'Equipment for your next idea.',
};
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html
      lang="en"
      className={`${display.variable} ${ui.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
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
            <div className="header-inner">
              <Link className="wordmark" href="/" aria-label="LoanShelf home">
                <span className="logo-icon">
                  <Icon name="shelf" size={22} />
                </span>
                LoanShelf
              </Link>
              <NavLinks manager={user?.role === 'MANAGER'} />
              <div className="header-actions">
                <ThemeToggle />
                {user ? (
                  <AccountMenu name={user.name} role={user.role} />
                ) : (
                  <Link className="button secondary" href="/login">
                    Sign in <Icon name="arrow" size={15} />
                  </Link>
                )}
              </div>
            </div>
          </header>
          {children}
          <footer className="site-footer">
            <p>
              Media &amp; Imaging Lab <span aria-hidden="true">/</span> Shared tools. Clear custody.
            </p>
            {env.DEMO_MODE ? (
              <p className="demo-notice">
                <span className="demo-dot" />
                Fictional demo data · Resets daily
              </p>
            ) : (
              <p>All times in {env.LAB_TIMEZONE}</p>
            )}
          </footer>
        </Notifications>
      </body>
    </html>
  );
}
