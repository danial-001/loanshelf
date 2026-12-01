import Link from 'next/link';
import { AuthLayout } from '@/components/auth-layout';
import { ActionForm, Field, SubmitButton } from '@/components/forms';
import { signupAction } from '@/app/actions';
import { env } from '@/lib/env';
export default function Signup() {
  return (
    <main id="main-content">
      <AuthLayout>
        <h1 className="display-l">Create an account</h1>
        <p className="muted">Borrower accounts can book gear from the Media &amp; Imaging Lab.</p>
        <ActionForm action={signupAction}>
          <Field name="name" label="Your name" required maxLength={100} autoComplete="name" />
          <Field
            name="email"
            label="Email address"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
          />
          <Field
            name="password"
            label="Password"
            type="password"
            required
            maxLength={128}
            autoComplete="new-password"
            hint="At least 10 characters. Choose a password you don’t use elsewhere."
          />
          <SubmitButton pendingText="Creating your account…">Create borrower account</SubmitButton>
        </ActionForm>
        <p className="muted">
          Already a member?{' '}
          <Link href="/login" className="text-link">
            Sign in
          </Link>
        </p>
        {env.DEMO_MODE && (
          <p className="muted" style={{ fontSize: 12, marginTop: 24 }}>
            This is a fictional demo. Accounts and lending data reset daily. Use a fictional name
            and email to explore.
          </p>
        )}
      </AuthLayout>
    </main>
  );
}
