import { cookies } from 'next/headers';
import Link from 'next/link';
import { env } from '@/lib/env';
import { TOUR_COOKIE, parseTour } from '@/lib/kit';
import { switchRoleAction, tourAction } from '@/app/actions';

type Viewer = { role: 'BORROWER' | 'MANAGER'; name: string } | null;

function SwitchButton({
  role,
  next,
  children,
}: {
  role: 'BORROWER' | 'MANAGER';
  next: string;
  children: React.ReactNode;
}) {
  return (
    <form action={switchRoleAction}>
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="next" value={next} />
      <button type="submit" className="button small inverse" style={{ marginTop: 4 }}>
        {children}
      </button>
    </form>
  );
}

/** Demo-only guide through the loop: book → hand over → take back → read the history. */
export async function Tour({ viewer, side = 'left' }: { viewer: Viewer; side?: 'left' | 'right' }) {
  if (!env.DEMO_MODE) return null;
  const tour = parseTour((await cookies()).get(TOUR_COOKIE)?.value);
  if (tour.off)
    return (
      <form
        action={tourAction}
        className="no-print"
        style={{ position: 'fixed', left: 20, bottom: 20, zIndex: 25 }}
      >
        <input type="hidden" name="intent" value="show" />
        <button
          type="submit"
          className="button small secondary"
          style={{ background: 'var(--raised)' }}
        >
          Show the demo tour
        </button>
      </form>
    );
  const step = Math.min(tour.step, 4);
  const titles = ['Book gear', 'Hand it over', 'Take it back', 'Read the history'];
  const isBorrower = viewer?.role === 'BORROWER',
    isManager = viewer?.role === 'MANAGER';
  let body: React.ReactNode;
  if (step === 1)
    body = isBorrower ? (
      <span>
        Add a camera and a tripod to your kit, then book them together from the bar at the bottom.
      </span>
    ) : (
      <>
        <span>Start as Ayesha, a student who needs gear for the weekend.</span>
        <SwitchButton role="BORROWER" next="/">
          Continue as Ayesha
        </SwitchButton>
      </>
    );
  else if (step === 2)
    body = isManager ? (
      <span>
        Ayesha’s booking {tour.code} is ready.{' '}
        <Link href={`/desk?code=${tour.code}`} className="text-link">
          Open it at the desk
        </Link>
        , grade each item and hand it over.
      </span>
    ) : (
      <>
        <span>Now be Omar at the lab counter and hand Ayesha her kit.</span>
        <SwitchButton role="MANAGER" next={tour.code ? `/desk?code=${tour.code}` : '/desk'}>
          Switch to Omar, the lab manager
        </SwitchButton>
      </>
    );
  else if (step === 3)
    body = isManager ? (
      <span>
        Ayesha is back.{' '}
        <Link href={`/desk?tag=${tour.tag ?? ''}`} className="text-link">
          Check {tour.tag ?? 'an item'} in
        </Link>{' '}
        and mark it Damaged to see it go for repair.
      </span>
    ) : (
      <>
        <span>Switch back to Omar to check the gear in.</span>
        <SwitchButton role="MANAGER" next={`/desk?tag=${tour.tag ?? ''}`}>
          Switch to Omar
        </SwitchButton>
      </>
    );
  else
    body = (
      <span>
        Every step was written to a history the database won’t let anyone edit.{' '}
        <Link href={`/items/${tour.tag ?? ''}`} className="text-link">
          Read {tour.tag ?? 'the'} history
        </Link>
        .
      </span>
    );
  return (
    <aside className={`tour no-print ${side}`} aria-label="Demo tour">
      <form action={tourAction}>
        <input type="hidden" name="intent" value="hide" />
        <button type="submit" className="close" aria-label="Hide the demo tour">
          ×
        </button>
      </form>
      <div className="bars" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={n < step ? 'done' : n === step ? 'now' : ''} />
        ))}
      </div>
      <strong>
        Tour, step {step} of 4: {titles[step - 1].toLowerCase()}
      </strong>
      {body}
      <span className="muted">
        {viewer
          ? `You’re ${viewer.name.split(' ')[0]}, ${viewer.role === 'MANAGER' ? 'the lab manager' : 'a borrower'}.`
          : 'You’re not signed in.'}
        {step === 4 && (
          <form action={tourAction} style={{ display: 'inline' }}>
            <input type="hidden" name="intent" value="restart" />
            <button type="submit" className="button quiet small" style={{ padding: '0 0 0 6px' }}>
              Start again
            </button>
          </form>
        )}
      </span>
    </aside>
  );
}
