export default function Loading() {
  return (
    <main id="main-content" aria-busy="true" aria-label="Loading equipment">
      <p className="eyebrow">Getting the shelf ready</p>
      <div className="skeleton skeleton-line" style={{ height: 44, marginBottom: 40 }} />
      <div className="catalogue-grid">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i}>
            <div className="skeleton skeleton-photo" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line skeleton-short" />
          </div>
        ))}
      </div>
    </main>
  );
}
