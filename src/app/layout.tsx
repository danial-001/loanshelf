import type { Metadata } from 'next';
import './globals.css';
import { env } from '@/lib/env';
export const metadata: Metadata = {
  title: 'LoanShelf',
  description: 'Equipment for your next idea.',
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        {env.DEMO_MODE && <footer>Fictional demo data · Resets daily</footer>}
      </body>
    </html>
  );
}
