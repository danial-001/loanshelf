import { readFile } from 'node:fs/promises';
const css = await readFile('src/app/globals.css', 'utf8');
const light = css.match(/:root\s*\{([^}]+)\}/)?.[1];
const dark = css.match(/:root\[data-theme=['"]dark['"]\]\s*\{([^}]+)\}/)?.[1];
function luminance(hex) {
  const rgb = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function ratio(a, b) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const pairs = [
  ['ink', 'paper', 4.5],
  ['ink', 'card', 4.5],
  ['ink-muted', 'paper', 4.5],
  ['ink-muted', 'card', 4.5],
  ['accent', 'paper', 4.5],
  ['paper', 'accent', 4.5],
  ['tag-ink', 'tag', 4.5],
  ['control-line', 'card', 3],
  ['available', 'card', 3],
  ['reserved', 'card', 3],
  ['out', 'card', 3],
  ['maintenance', 'card', 3],
];
for (const [name, block] of [
  ['light', light],
  ['dark', dark],
]) {
  if (!block) throw new Error(`Missing ${name} theme`);
  const tokens = Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[a-f0-9]{6})/gi)].map((m) => [m[1], m[2]]),
  );
  // These two tokens deliberately stay fixed across themes.
  tokens['tag-ink'] ??= '#14201C';
  for (const [foreground, background, minimum] of pairs) {
    const actual = ratio(tokens[foreground], tokens[background]);
    console.info(`${name} ${foreground}/${background}: ${actual.toFixed(2)} (minimum ${minimum})`);
    if (actual < minimum) process.exitCode = 1;
  }
}
// This checks declared token pairs only. It does not replace rendered-screen accessibility QA.
