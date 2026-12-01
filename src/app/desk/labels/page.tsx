import Link from 'next/link';
import QRCode from 'qrcode';
import { requireManager } from '@/server/auth/current-user';
import { items } from '@/server/services/items';
import { env } from '@/lib/env';
import { PrintButton } from '@/components/print-button';
export default async function Labels() {
  const actor = await requireManager();
  const rows = await items.list(actor);
  const labels = await Promise.all(
    rows.map(async (item) => ({
      ...item,
      svg: await QRCode.toString(new URL(`/s/${item.assetTag}`, env.APP_URL).toString(), {
        type: 'svg',
        errorCorrectionLevel: 'M',
        margin: 2,
        color: { dark: '#14201C', light: '#FFFFFF' },
      }),
    })),
  );
  return (
    <main id="main-content">
      <div className="page-heading">
        <div>
          <p className="eyebrow">An address for every item</p>
          <h1>Label the shelf.</h1>
          <p className="muted">
            A4 · 3 columns × 8 rows · Print at 100% scale with browser headers and footers off.
          </p>
        </div>
      </div>
      <div className="print-toolbar">
        <PrintButton />
        <Link href="/desk" className="text-link">
          Back to the desk
        </Link>
        <p className="muted" style={{ fontSize: 12 }}>
          Labels link to {env.APP_URL}. Reprint if the app’s address changes.
        </p>
      </div>
      <div className="labels-scroll">
        <section className="label-grid" aria-label="Printable QR labels">
          {labels.map((item) => (
            <article className="qr-label" key={item.assetTag}>
              <div
                className="qr-code"
                role="img"
                aria-label={`QR code for ${item.assetTag}`}
                dangerouslySetInnerHTML={{ __html: item.svg }}
              />
              <div className="label-copy">
                <span className="asset-tag">{item.assetTag}</span>
                <p>{item.name}</p>
                <small>LOANSHELF · MEDIA &amp; IMAGING LAB</small>
              </div>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
