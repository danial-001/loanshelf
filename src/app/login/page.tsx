import Link from 'next/link';
import { z } from 'zod';
import { env } from '@/lib/env';
import { ActionForm, Field, SubmitButton } from '@/components/forms';
import { AuthLayout } from '@/components/auth-layout';
import { demoAction, loginAction } from '@/app/actions';
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const input = z.object({ next: z.string().max(500).catch('/') }).parse(await searchParams);
  return (
    <main id="main-content">
      <AuthLayout>
        <p className="eyebrow">Welcome back to the lab</p>
        <h1>
          Pick up where
          <br />
          you left off.
        </h1>
        <p className="muted">Sign in to reserve equipment and keep track of your loans.</p>
        <ActionForm action={loginAction}>
          <input type="hidden" name="next" value={input.next} />
          <Field
            name="email"
            label="Email address"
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
          <SubmitButton pendingText="Signing in…">Sign in →</SubmitButton>
        </ActionForm>
        <p className="auth-switch">
          New to the lab?{' '}
          <Link className="text-link" href="/signup">
            Create an account
          </Link>
        </p>
        {env.DEMO_MODE && (
          <div className="demo-login">
            <p className="eyebrow">Take a look around</p>
            <ActionForm action={demoAction}>
              <input type="hidden" name="role" value="BORROWER" />
              <SubmitButton variant="secondary" pendingText="Opening the shelf…">
                Explore as a borrower
              </SubmitButton>
            </ActionForm>
            <ActionForm action={demoAction}>
              <input type="hidden" name="role" value="MANAGER" />
              <SubmitButton variant="secondary" pendingText="Opening the desk…">
                Run the desk as a manager
              </SubmitButton>
            </ActionForm>
            <p>
              All accounts and lending activity are fictional demo data. Demo data resets daily.
            </p>
          </div>
        )}
      </AuthLayout>
    </main>
  );
}
