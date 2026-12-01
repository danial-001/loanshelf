import Image from 'next/image';
import type { CSSProperties } from 'react';

/** Category spotlight tile behind a cut-out product photo (design system v2). */
export function Spot({
  cat,
  src,
  alt = '',
  className = '',
  size,
  priority,
  dim,
  children,
}: {
  cat: string;
  src: string;
  alt?: string;
  className?: string;
  size?: number;
  priority?: boolean;
  dim?: boolean;
  children?: React.ReactNode;
}) {
  const style = size ? ({ '--size': `${size}px` } as CSSProperties) : undefined;
  return (
    <div
      className={`spot ${size ? 'thumb' : ''} ${dim ? 'dim' : ''} ${className}`}
      data-cat={cat}
      style={style}
    >
      <Image
        src={src}
        alt={alt}
        width={900}
        height={900}
        priority={priority}
        sizes={size ? `${size * 2}px` : '(max-width: 640px) 90vw, 360px'}
      />
      {children}
    </div>
  );
}

export function KeyTag({ tag, cat, href }: { tag: string; cat?: string; href?: string }) {
  return href ? (
    <a className="keytag" data-cat={cat} href={href}>
      {tag}
    </a>
  ) : (
    <span className="keytag" data-cat={cat}>
      {tag}
    </span>
  );
}

export function GradeBadge({ grade }: { grade: string | null }) {
  if (!grade) return null;
  return (
    <span className={`badge ${grade.toLowerCase()}`}>
      {grade[0] + grade.slice(1).toLowerCase()}
    </span>
  );
}
