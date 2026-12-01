import Link from 'next/link';
import QRCode from 'qrcode';
import { requireManager } from '@/server/auth/current-user';
import { items } from '@/server/services/items';
import { env } from '@/lib/env';
import { PrintButton } from '@/components/print-button';

export const metadata = { title: 'QR labels' };

export default async function Labels() {
  const actor = await requireManager();
  const rows = await items.list(actor);
  const labels = await Promise.all(
    rows.map(async (item) => ({
      ...item,
      svg: await QRCode.toString(new URL(`/s/${item.assetTag}`, env.APP_URL).toString(), {
        type: 'svg',
        errorCorrectionLevel: 'M',
        margin: 1,
        color: { dark: '#0D0F12', light: '#FFFFFF' },
      }),
    })),
  );
  return (
    <main
      id="main-content"
      className="wrap stack"
      style={{ ['--gap' as string]: '20px', paddingTop: 32, paddingBottom: 60 }}
    >
      <div
        className="row no-print"
        style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}
      >
        <div className="stack" style={{ ['--gap' as string]: '8px' }}>
          <h1 className="display-l">QR labels</h1>
          <p className="muted" style={{ maxWidth: '62ch' }}>
            One label per unit: {labels.length} labels on A4, 3 across. Print at 100% with browser
            headers and footers off. Labels link to {env.APP_URL}, so reprint them if the app’s
            address changes.
          </p>
        </div>
        <div className="row">
          <PrintButton />
          <Link href="/desk" className="button secondary">
            Back to today
          </Link>
        </div>
      </div>
      <section className="labels" aria-label="Printable QR labels">
        {labels.map((item) => (
          <article className="label-card" key={item.assetTag}>
            <div
              role="img"
              aria-label={`QR code for ${item.assetTag}`}
              dangerouslySetInnerHTML={{ __html: item.svg }}
            />
            <div className="stack" style={{ ['--gap' as string]: '4px', minWidth: 0 }}>
              <span className="tag">{item.assetTag}</span>
              <strong className="ellipsis">{item.name}</strong>
              <small style={{ color: '#555' }}>LoanShelf · Media &amp; Imaging Lab</small>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
