import Link from 'next/link';
export function Empty({
  title,
  children,
  href,
  link,
}: {
  title: string;
  children: React.ReactNode;
  href?: string;
  link?: string;
}) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>{children}</p>
      {href && (
        <Link className="text-link" href={href}>
          {link ?? 'Browse the catalogue'} →
        </Link>
      )}
    </div>
  );
}
