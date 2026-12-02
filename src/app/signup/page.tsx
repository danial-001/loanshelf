import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/current-user';
import Link from 'next/link';
import { ActionForm, Field, SubmitButton } from '@/components/forms';
import { signupAction } from '@/app/actions';
import { users } from '@/server/services/users';

export const metadata = { title: 'Create an account' };
export const dynamic = 'force-dynamic';

export default async function Signup() {
  const signedIn = await getCurrentUser();
  if (signedIn) redirect(signedIn.role === 'MANAGER' ? '/desk' : '/');
  const firstAccount = !(await users.hasManager(null));
  return (
    <main id="main-content" className="auth-page">
      <div className="auth-card">
        <div>
          <h1>Create your account</h1>
          <p className="sub">
            {firstAccount
              ? 'You’re the first person here, so this account will manage the lab: hand gear over, check it back in, and add equipment.'
              : 'Borrowers book equipment by date and collect it at the lab counter.'}
          </p>
        </div>
        <ActionForm action={signupAction}>
          <Field name="name" label="Full name" required maxLength={100} autoComplete="name" />
          <Field
            name="email"
            label="Email"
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
            hint="At least 10 characters."
          />
          <SubmitButton pendingText="Creating your account…">Create account</SubmitButton>
        </ActionForm>
        <p className="muted">
          Already have an account?{' '}
          <Link href="/login" className="text-link">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
