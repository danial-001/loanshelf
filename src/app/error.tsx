'use client';
import { useEffect } from 'react';
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    document.title = 'Unable to load · LoanShelf';
  }, []);
  return (
    <main id="main-content">
      <div className="empty-state">
        <p className="eyebrow">A moment at the desk</p>
        <h1 style={{ fontSize: 40, margin: '16px 0' }}>We couldn’t load the shelf.</h1>
        <p>The connection may be taking a moment. Please try again.</p>
        <button className="button primary" style={{ marginTop: 24 }} onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
