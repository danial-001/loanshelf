// Download Commons thumbnails for the given titles and build a labelled contact sheet.
import { getRetry as get } from './net.mjs';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const sharp = createRequire('D:/LinkedIn Projects/03-loanshelf/package.json')('sharp');
const titles = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const out = process.argv[3];
const meta = {};
const tiles = [];
for (const [key, t] of Object.entries(titles)) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const u = new URL('https://commons.wikimedia.org/w/api.php');
      Object.entries({
        action: 'query',
        format: 'json',
        titles: t,
        prop: 'imageinfo',
        iiprop: 'url|extmetadata',
        iiurlwidth: '1200',
        iiextmetadatafilter: 'LicenseShortName|Artist|LicenseUrl',
      }).forEach(([k, v]) => u.searchParams.set(k, v));
      const j = JSON.parse((await get(u.toString())).body);
      const ii = Object.values(j.query.pages)[0].imageinfo[0];
      const img = await get(ii.thumburl);
      fs.writeFileSync(`${out}/${key}.jpg`, img.body);
      meta[key] = {
        title: t,
        source: ii.descriptionurl,
        license: ii.extmetadata.LicenseShortName?.value,
        licenseUrl: ii.extmetadata.LicenseUrl?.value,
        artist: (ii.extmetadata.Artist?.value || '').replace(/<[^>]+>/g, '').trim(),
      };
      const lbl = Buffer.from(
        `<svg width="300" height="28"><rect width="300" height="28" fill="#000"/><text x="8" y="19" font-size="15" fill="#fff" font-family="Arial">${key}</text></svg>`,
      );
      tiles.push(
        await sharp(img.body)
          .resize(300, 240, { fit: 'contain', background: '#888' })
          .extend({ bottom: 28, background: '#000' })
          .composite([{ input: lbl, top: 240, left: 0 }])
          .png()
          .toBuffer(),
      );
      console.log(key, 'ok');
      break;
    } catch (e) {
      console.log(key, 'retry', attempt, e.code || e.message);
      await new Promise((s) => setTimeout(s, 2000 * attempt));
    }
  }
}
fs.writeFileSync(`${out}/meta.json`, JSON.stringify(meta, null, 1));
const cols = 5,
  rows = Math.ceil(tiles.length / cols);
await sharp({ create: { width: cols * 300, height: rows * 268, channels: 3, background: '#444' } })
  .composite(
    tiles.map((b, i) => ({ input: b, left: (i % cols) * 300, top: Math.floor(i / cols) * 268 })),
  )
  .jpeg({ quality: 80 })
  .toFile(`${out}/sheet.jpg`);
console.log('sheet done');
