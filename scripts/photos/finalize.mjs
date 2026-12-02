// Trim white margins, lift light-grey backgrounds to white, pad to a square, export JPEG.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const sharp = createRequire('D:/LinkedIn Projects/03-loanshelf/package.json')('sharp');
const P = '../photos/';
const pick = {
  // out name: [dir, key, lift?]
  'canon-eos-7d': ['cand', 'A-7D'],
  'canon-eos-5d-mk2': ['cand', 'B-5D'],
  'sony-a700': ['cand', 'C-A700'],
  'nikon-d200': ['cand', 'D-D200'],
  'canon-ef-100-macro': ['cand', 'F-100macro'],
  'zoom-h1': ['cand2', 'W-H1', true],
  'blue-yeti': ['cand2', 'X-Yeti'],
  'sony-mdr-cd580': ['cand2', 'Z-MDRCD'],
  'sony-ecm-ms907': ['cand2', 'Y-ECM'],
  'canon-speedlite-188a': ['cand3', 'e-188a'],
  'gitzo-1541t': ['cand', 'H-Gitzo'],
  'joby-gorillapod': ['cand', 'N-Gorilla'],
  'olympus-ch2': ['cand', 'K-CH2'],
};
const WHITE = { r: 255, g: 255, b: 255 };
const credits = {};
for (const [name, [dir, key, lift]] of Object.entries(pick)) {
  const meta = JSON.parse(fs.readFileSync(P + dir + '/meta.json', 'utf8'))[key];
  let img = sharp(P + dir + '/' + key + '.jpg').flatten({ background: WHITE });
  if (lift) img = img.linear(1.3, -60);
  const buf = await img.toBuffer();
  const trimmed = await sharp(buf).trim({ background: WHITE, threshold: 28 }).toBuffer();
  const m = await sharp(trimmed).metadata();
  const side = Math.round(Math.max(m.width, m.height) * 1.12);
  const sq = await sharp(trimmed)
    .extend({
      top: Math.floor((side - m.height) / 2),
      bottom: Math.ceil((side - m.height) / 2),
      left: Math.floor((side - m.width) / 2),
      right: Math.ceil((side - m.width) / 2),
      background: WHITE,
    })
    .toBuffer();
  await sharp(sq)
    .resize(900, 900, { fit: 'contain', background: WHITE })
    .jpeg({ quality: 84, mozjpeg: true })
    .toFile(P + 'final/' + name + '.jpg');
  credits[name] = meta;
}
fs.writeFileSync(P + 'final/credits.json', JSON.stringify(credits, null, 1));
const tiles = [];
for (const n of Object.keys(pick)) {
  const small = await sharp(P + 'final/' + n + '.jpg')
    .resize(260, 260, { fit: 'contain', background: WHITE })
    .toBuffer();
  tiles.push(
    await sharp({ create: { width: 300, height: 300, channels: 3, background: '#D8E3F6' } })
      .composite([{ input: small, blend: 'multiply', top: 20, left: 20 }])
      .png()
      .toBuffer(),
  );
}
await sharp({ create: { width: 7 * 300, height: 2 * 300, channels: 3, background: '#ffffff' } })
  .composite(tiles.map((b, i) => ({ input: b, left: (i % 7) * 300, top: Math.floor(i / 7) * 300 })))
  .jpeg()
  .toFile(P + 'final/_preview.jpg');
console.log('done');
