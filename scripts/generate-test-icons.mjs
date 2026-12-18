// Genera los íconos PNG del modo TEST (cinta de peligro) — node scripts/generate-test-icons.mjs
//
// Fuente única: `public/icons/icon-test.svg` (franjas amarillo/negro + placa con la Z). La placa y
// la Z caben en la zona segura maskable, así que el mismo arte sirve para `any`, `maskable` y el
// apple-touch-icon. iOS y muchos launchers Android no leen SVG: de ahí los PNG.
import path from "node:path";
import sharp from "sharp";

const OUT_DIR = path.resolve(import.meta.dirname, "../public/icons");
const SOURCE = path.join(OUT_DIR, "icon-test.svg");

const OUTPUTS = [
  ["icon-test-192.png", 192],
  ["icon-test-512.png", 512],
  ["icon-test-192-maskable.png", 192],
  ["icon-test-512-maskable.png", 512],
  ["apple-touch-icon-test.png", 180],
];

for (const [file, size] of OUTPUTS) {
  await sharp(SOURCE, { density: 384 }).resize(size, size).png().toFile(path.join(OUT_DIR, file));
}
console.log(`Generado ${OUTPUTS.map(([f]) => f).join(", ")} en public/icons/`);
