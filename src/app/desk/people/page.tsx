import { requireManager } from '@/server/auth/current-user';
import { users } from '@/server/services/users';
import { setRoleAction } from '@/app/actions';
import { ActionForm, SubmitButton } from '@/components/forms';

export const metadata = { title: 'People' };

const joined = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export default async function People() {
  const actor = await requireManager();
  const people = await users.people(actor);
  const managers = people.filter((p) => p.role === 'MANAGER').length;
  return (
    <main
      id="main-content"
      className="wrap stack"
      style={{ ['--gap' as string]: '20px', paddingTop: 32, paddingBottom: 80, maxWidth: 960 }}
    >
      <div className="page-head">
        <div>
          <h1 className="display-xl">People</h1>
          <p>
            {people.length} {people.length === 1 ? 'account' : 'accounts'} · {managers}{' '}
            {managers === 1 ? 'manager' : 'managers'}. New sign-ups join as borrowers.
          </p>
        </div>
      </div>
      <table className="people">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Email</th>
            <th scope="col">Joined</th>
            <th scope="col">Role</th>
            <th scope="col">
              <span className="sr-only">Change role</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => {
            const self = p.id === actor.id;
            const next = p.role === 'MANAGER' ? 'BORROWER' : 'MANAGER';
            return (
              <tr key={p.id}>
                <td>
                  <strong>{p.name}</strong>
                  {self && <span className="muted"> (you)</span>}
                </td>
                <td className="muted">{p.email}</td>
                <td className="muted">{joined.format(p.createdAt)}</td>
                <td>
                  <span className={`badge ${p.role === 'MANAGER' ? 'accent' : 'neutral'}`}>
                    {p.role === 'MANAGER' ? 'Manager' : 'Borrower'}
                  </span>
                </td>
                <td style={{ textAlign: 'right' }}>
                  {!(self && managers === 1) && (
                    <ActionForm action={setRoleAction}>
                      <input type="hidden" name="userId" value={p.id} />
                      <input type="hidden" name="role" value={next} />
                      <SubmitButton variant="secondary" pendingText="Saving…">
                        {next === 'MANAGER' ? 'Make manager' : 'Make borrower'}
                      </SubmitButton>
                    </ActionForm>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </main>
  );
}
