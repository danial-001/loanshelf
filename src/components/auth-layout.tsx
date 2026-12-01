import { Spot } from './spot';

const gallery = [
  ['cameras', 'canon-eos-5d-mk2', 'Canon EOS 5D Mark II'],
  ['grip', 'gitzo-1541t', 'Gitzo tripod'],
  ['audio', 'zoom-h1', 'Zoom H1 recorder'],
  ['microscopy', 'olympus-ch2', 'Olympus microscope'],
] as const;

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-layout">
      <aside className="auth-gallery" aria-label="Some of the gear you can book">
        <p className="display-m">
          Cameras, sound, light and microscopes for your lab, booked by the date.
        </p>
        <div className="grid">
          {gallery.map(([cat, file, name]) => (
            <Spot
              key={file}
              cat={cat}
              src={`/catalogue/${file}.webp`}
              alt={name}
              className="square"
            />
          ))}
        </div>
        <p className="muted">
          Pick dates, collect with a QR pass, and every handover is on the record.
        </p>
      </aside>
      <div className="auth-form-panel">{children}</div>
    </div>
  );
}
