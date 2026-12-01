import { readFile, writeFile, mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { setDefaultResultOrder } from 'node:dns';
import { setTimeout } from 'node:timers/promises';
setDefaultResultOrder('ipv4first');
const sources = JSON.parse(await readFile('public/catalogue/sources.json', 'utf8'));
await mkdir('.cache/photos', { recursive: true });
for (const source of sources) {
  let bytes = await readFile(`.cache/photos/${source.key}.jpg`).catch(() => null);
  if (!bytes) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await fetch(source.download, {
        signal: AbortSignal.timeout(30000),
      });
      if (response.ok) {
        bytes = Buffer.from(await response.arrayBuffer());
        break;
      }
      if (response.status !== 429 || attempt === 3)
        throw new Error(`Photo download failed: ${source.key} ${response.status}`);
      const retrySeconds = Number(response.headers.get('retry-after') ?? '15');
      if (!Number.isFinite(retrySeconds) || retrySeconds > 30)
        throw new Error(`Retry ${source.key} later; server requests a longer pause.`);
      console.info(
        `Rate limited for ${source.key}; respecting a ${Math.max(1, retrySeconds)}s pause.`,
      );
      await setTimeout(Math.max(1, retrySeconds) * 1000);
    }
    if (!bytes) throw new Error(`No photo bytes: ${source.key}`);
    await writeFile(`.cache/photos/${source.key}.jpg`, bytes);
  }
  await sharp(bytes)
    .rotate()
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 85 })
    .toFile(`public/catalogue/${source.file}`);
  console.info(`${source.file}: resized to max 1200px and converted to WebP`);
}
const rows = sources.map(
  (s) =>
    `| [${s.file}](${s.file}) | [Source](${s.source}) | ${s.author} | [${s.licence}](${s.licenceUrl}) |`,
);
await writeFile(
  'public/catalogue/CREDITS.md',
  `# Catalogue photo credits\n\nVerified on 2026-12-01 against the Wikimedia Commons file pages. All people, inventory and lending history in LoanShelf are fictional demo data. These are representative photographs, reused across four physical demo units of each equipment type; they are not photographs of a real lab inventory.\n\nChanges: auto-orientation, maximum 1200px long edge, WebP compression and metadata removal. The lighting.webp derivative remains licensed CC BY-SA 4.0. Photo licences apply to the photographs, independently of application source code. Attribution is also stored on each Item and shown on item pages.\n\n| Local file | Source page | Author | Licence |\n|---|---|---|---|\n${rows.join('\n')}\n`,
);
