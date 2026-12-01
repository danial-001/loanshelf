import Link from 'next/link';

export default function NotFound() {
  return (
    <main id="main-content" className="wrap" style={{ paddingTop: 48 }}>
      <div className="empty-state">
        <h1 className="display-l">Nothing here</h1>
        <p>
          That item, booking or page doesn’t exist. Check the asset tag or pass code, or go back to
          browsing.
        </p>
        <Link href="/" className="button secondary">
          Browse gear
        </Link>
      </div>
    </main>
  );
}
