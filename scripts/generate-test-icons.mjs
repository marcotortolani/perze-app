// Genera los íconos PNG del modo TEST (cinta de peligro) — node scripts/generate-test-icons.mjs
//
// Fuente única: `public/icons/icon-test.svg` (franjas amarillo/negro + placa con la Z). La placa y
// la Z caben en la zona segura maskable, así que el mismo arte sirve para `any`, `maskable` y el
// apple-touch-icon. iOS y muchos launchers Android no leen SVG: de ahí los PNG.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const OUT_DIR = path.resolve(import.meta.dirname, "../public/icons");
const SPLASH_DIR = path.resolve(import.meta.dirname, "../public/splash/test");
const SOURCE = path.join(OUT_DIR, "icon-test.svg");

const OUTPUTS = [
  ["icon-test-192.png", 192],
  ["icon-test-512.png", 512],
  ["icon-test-192-maskable.png", 192],
  ["icon-test-512-maskable.png", 512],
  ["apple-touch-icon-test.png", 180],
  ["shortcut-test-96.png", 96],
];

// Splash de iOS (píxeles de dispositivo, portrait) — misma tabla que `generate-splash-screens.mjs`
// y que `SPLASH_DEVICES` de `src/app/layout.tsx`.
const DEVICES = [
  ["iphone-se", 750, 1334], ["iphone-8-plus", 1242, 2208], ["iphone-x", 1125, 2436],
  ["iphone-xr", 828, 1792], ["iphone-xs-max", 1242, 2688], ["iphone-12", 1170, 2532],
  ["iphone-12-pro-max", 1284, 2778], ["iphone-14-pro", 1179, 2556], ["iphone-14-pro-max", 1290, 2796],
  ["iphone-16-pro", 1206, 2622], ["iphone-16-pro-max", 1320, 2868], ["ipad-9-7", 1536, 2048],
  ["ipad-pro-10-5", 1668, 2224], ["ipad-pro-11", 1668, 2388], ["ipad-air-10-9", 1640, 2360],
  ["ipad-pro-12-9", 2048, 2732],
];

const YELLOW = "#fab219";
const BLACK = "#0b0b0b";

/** Splash TEST: fondo amarillo (igual al `background_color` de Android), cinta arriba y abajo, y el ícono de la cinta al centro. */
async function renderSplash(width, height) {
  const band = Math.round(height * 0.05);
  const tile = Math.round(width * 0.42);
  const radius = Math.round(tile * 0.22);
  const ring = Math.round(tile * 0.04);
  const stripe = Math.round(width / 12);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <defs>
    <pattern id="tape" width="${stripe * 2}" height="${stripe * 2}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="${stripe * 2}" height="${stripe * 2}" fill="${YELLOW}"/><rect width="${stripe}" height="${stripe * 2}" fill="${BLACK}"/>
    </pattern>
  </defs>
  <rect width="${width}" height="${height}" fill="${YELLOW}"/>
  <rect width="${width}" height="${band}" fill="url(#tape)"/>
  <rect y="${height - band}" width="${width}" height="${band}" fill="url(#tape)"/>
  <rect x="${Math.round((width - tile) / 2) - ring}" y="${Math.round((height - tile) / 2) - ring}" width="${tile + ring * 2}" height="${tile + ring * 2}" rx="${radius + ring}" fill="${BLACK}"/>
</svg>`;
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tile}" height="${tile}"><rect width="${tile}" height="${tile}" rx="${radius}" fill="#fff"/></svg>`);
  const icon = await sharp(SOURCE, { density: 384 }).resize(tile, tile).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  return sharp(Buffer.from(svg))
    .composite([{ input: icon, left: Math.round((width - tile) / 2), top: Math.round((height - tile) / 2) }])
    .png()
    .toBuffer();
}

/** ICO con PNGs embebidos (16/32/48): sharp no escribe .ico. */
async function renderIco(sizes) {
  const pngs = await Promise.all(sizes.map((n) => sharp(SOURCE, { density: 384 }).resize(n, n).png().toBuffer()));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  sizes.forEach((n, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(n, e);
    head.writeUInt8(n, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(pngs[i].length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += pngs[i].length;
  });
  return Buffer.concat([head, ...pngs]);
}

for (const [file, size] of OUTPUTS) {
  await sharp(SOURCE, { density: 384 }).resize(size, size).png().toFile(path.join(OUT_DIR, file));
}
await writeFile(path.join(OUT_DIR, "favicon-test.ico"), await renderIco([16, 32, 48]));

await mkdir(SPLASH_DIR, { recursive: true });
for (const [name, w, h] of DEVICES) {
  await writeFile(path.join(SPLASH_DIR, `${name}.png`), await renderSplash(w, h));
}
console.log(`Generado ${OUTPUTS.map(([f]) => f).join(", ")}, favicon-test.ico en public/icons/ y ${DEVICES.length} splash en public/splash/test/`);
