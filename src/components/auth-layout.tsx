import Image from 'next/image';
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-layout">
      <aside className="auth-gallery">
        <div>
          <p className="eyebrow" style={{ color: 'inherit' }}>
            One lab. Many possibilities.
          </p>
          <h2>
            A shelf full
            <br />
            of starting points.
          </h2>
        </div>
        <div className="photo-collage">
          {[
            ['camera', 'Canon teaching camera'],
            ['lens', 'Camera lens'],
            ['audio', 'Zoom audio recorder'],
            ['lighting', 'Studio softbox'],
          ].map(([photo, name]) => (
            <div key={photo}>
              <Image
                src={`/catalogue/${photo}.webp`}
                alt={`${name} — representative demo photograph`}
                fill
                sizes="(max-width: 639px) 25vw, 25vw"
              />
            </div>
          ))}
        </div>
        <p>
          Borrow thoughtfully. Return with care.
          <br />
          The next great idea might need the same camera.
        </p>
      </aside>
      <div className="auth-form-panel">{children}</div>
    </div>
  );
}
