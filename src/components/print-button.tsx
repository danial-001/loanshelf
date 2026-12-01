'use client';
export function PrintButton() {
  return (
    <button className="button primary" onClick={() => window.print()}>
      Print A4 labels
    </button>
  );
}
