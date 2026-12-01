'use client';
import { useEffect } from 'react';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    document.title = 'Something went wrong · LoanShelf';
  }, []);
  return (
    <main id="main-content" className="wrap" style={{ paddingTop: 48 }}>
      <div className="empty-state">
        <h1 className="display-l">That didn’t load</h1>
        <p>The database may be waking up after a quiet spell. Try again in a few seconds.</p>
        <button className="button primary" type="button" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
