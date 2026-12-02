// HTTPS GET that resolves names through 8.8.8.8 (the OS resolver on this PC is flaky).
import https from 'node:https';
import dns from 'node:dns';
const r = new dns.Resolver();
r.setServers(['8.8.8.8', '1.1.1.1']);
const lookup = (host, opts, cb) =>
  r.resolve4(host, (e, a) =>
    e
      ? cb(e)
      : opts && opts.all
        ? cb(
            null,
            a.map((x) => ({ address: x, family: 4 })),
          )
        : cb(null, a[0], 4),
  );
export function get(url, n = 0) {
  return new Promise((res, rej) => {
    https
      .get(
        url,
        { lookup, headers: { 'User-Agent': 'LoanShelfDesignResearch/1.0 (portfolio project)' } },
        (resp) => {
          if (resp.statusCode >= 300 && resp.statusCode < 400 && resp.headers.location && n < 5) {
            resp.resume();
            return res(get(new URL(resp.headers.location, url).toString(), n + 1));
          }
          resp.on('error', rej);
          const chunks = [];
          resp.on('data', (c) => chunks.push(c));
          resp.on('end', () => res({ status: resp.statusCode, body: Buffer.concat(chunks) }));
        },
      )
      .on('error', rej)
      .setTimeout(30000, function () {
        this.destroy(new Error('timeout'));
      });
  });
}
export async function getRetry(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await get(url);
      if (r.status === 429 && i < tries) {
        await new Promise((s) => setTimeout(s, 3000 * i));
        continue;
      }
      return r;
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((s) => setTimeout(s, 1500 * i));
    }
  }
}
