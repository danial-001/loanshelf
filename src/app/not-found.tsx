import Link from 'next/link';
export default function NotFound() {
  return (
    <main id="main-content">
      <div className="empty-state">
        <p className="eyebrow">Nothing at this address</p>
        <h1 style={{ fontSize: 42, margin: '18px 0' }}>That shelf is empty.</h1>
        <p>Check the asset tag, or find your way back to the catalogue.</p>
        <Link href="/" className="text-link">
          Browse the catalogue →
        </Link>
      </div>
    </main>
  );
}
