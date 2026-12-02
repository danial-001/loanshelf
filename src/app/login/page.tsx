import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/current-user';
import Link from 'next/link';
import { z } from 'zod';
import { ActionForm, Field, SubmitButton } from '@/components/forms';
import { loginAction } from '@/app/actions';

export const metadata = { title: 'Sign in' };

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const signedIn = await getCurrentUser();
  if (signedIn) redirect(signedIn.role === 'MANAGER' ? '/desk' : '/');
  const input = z.object({ next: z.string().max(500).catch('/') }).parse(await searchParams);
  return (
    <main id="main-content" className="auth-page">
      <div className="auth-card">
        <div>
          <h1>Sign in to LoanShelf</h1>
          <p className="sub">Book equipment and track your pickups.</p>
        </div>
        <ActionForm action={loginAction}>
          <input type="hidden" name="next" value={input.next} />
          <Field
            name="email"
            label="Email"
            type="email"
            required
            autoComplete="email"
            maxLength={254}
          />
          <Field
            name="password"
            label="Password"
            type="password"
            required
            autoComplete="current-password"
            maxLength={128}
          />
          <SubmitButton pendingText="Signing in…">Sign in</SubmitButton>
        </ActionForm>
        <p className="muted">
          No account yet?{' '}
          <Link className="text-link" href="/signup">
            Create one
          </Link>
        </p>
      </div>
    </main>
  );
}
