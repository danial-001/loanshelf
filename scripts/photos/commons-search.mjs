// Search Wikimedia Commons files and print licence + size info.
const queries = process.argv.slice(2);
import { getRetry as get } from './net.mjs';
process.on('uncaughtException', (e) => console.log('net error', e.code));
for (const q of queries) {
  for (let a = 1; a <= 4; a++) {
    try {
      const u = new URL('https://commons.wikimedia.org/w/api.php');
      Object.entries({
        action: 'query',
        format: 'json',
        generator: 'search',
        gsrnamespace: '6',
        gsrlimit: '8',
        gsrsearch: q,
        prop: 'imageinfo',
        iiprop: 'url|size|extmetadata',
        iiurlwidth: '800',
        iiextmetadatafilter: 'LicenseShortName|Artist',
      }).forEach(([k, v]) => u.searchParams.set(k, v));
      const r = await get(u.toString());
      const j = JSON.parse(r.body.toString());
      console.log('### ' + q);
      for (const p of Object.values(j.query?.pages || {})) {
        const ii = p.imageinfo?.[0];
        if (!ii) continue;
        const lic = ii.extmetadata?.LicenseShortName?.value;
        const art = (ii.extmetadata?.Artist?.value || '').replace(/<[^>]+>/g, '').slice(0, 40);
        console.log(`${p.title} | ${ii.width}x${ii.height} | ${lic} | ${art}`);
      }
      break;
    } catch (e) {
      console.log('retry', q, e.code);
      await new Promise((s) => setTimeout(s, 2000 * a));
    }
  }
}
