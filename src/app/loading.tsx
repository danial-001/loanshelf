export default function Loading() {
  return (
    <main
      id="main-content"
      className="wrap stack"
      aria-busy="true"
      aria-label="Loading"
      style={{ ['--gap' as string]: '22px', paddingTop: 36 }}
    >
      <div className="skeleton" style={{ height: 112, width: 'min(520px, 80%)' }} />
      <div className="skeleton" style={{ height: 48, width: 'min(420px, 70%)' }} />
      <ul className="model-grid" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i} className="model-card">
            <div className="skeleton" style={{ aspectRatio: '1', borderRadius: 24 }} />
            <div className="skeleton" style={{ height: 18, width: '70%' }} />
            <div className="skeleton" style={{ height: 14, width: '45%' }} />
          </li>
        ))}
      </ul>
    </main>
  );
}
