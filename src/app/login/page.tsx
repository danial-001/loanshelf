import Link from 'next/link';
import { z } from 'zod';
import { env } from '@/lib/env';
import { ActionForm, Field, SubmitButton } from '@/components/forms';
import { AuthLayout } from '@/components/auth-layout';
import { demoAction, loginAction } from '@/app/actions';

export const metadata = { title: 'Sign in' };

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const input = z.object({ next: z.string().max(500).catch('/') }).parse(await searchParams);
  return (
    <main id="main-content">
      <AuthLayout>
        <h1 className="display-l">Sign in</h1>
        {env.DEMO_MODE && (
          <section
            className="panel signal stack"
            aria-labelledby="demo-h"
            style={{ ['--gap' as string]: '10px' }}
          >
            <h2 id="demo-h" className="title-s">
              Try the demo in one click
            </h2>
            <p className="muted" style={{ fontSize: 14 }}>
              Everyone here is fictional and the data resets every day. A short tour guides you
              through booking, handing over and returning gear.
            </p>
            <div className="row">
              <ActionForm action={demoAction}>
                <input type="hidden" name="role" value="BORROWER" />
                <SubmitButton pendingText="Opening…">Book gear as Ayesha</SubmitButton>
              </ActionForm>
              <ActionForm action={demoAction}>
                <input type="hidden" name="role" value="MANAGER" />
                <SubmitButton variant="secondary" pendingText="Opening…">
                  Run the desk as Omar
                </SubmitButton>
              </ActionForm>
            </div>
          </section>
        )}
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
          <SubmitButton variant="secondary" pendingText="Signing in…">
            Sign in with email
          </SubmitButton>
        </ActionForm>
        <p className="muted">
          New here?{' '}
          <Link className="text-link" href="/signup">
            Create a borrower account
          </Link>
        </p>
      </AuthLayout>
    </main>
  );
}
