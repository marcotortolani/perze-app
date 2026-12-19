// Client-side OCR leg of spike #090: tesseract.js + a heuristic receipt parser.
import { createWorker } from "tesseract.js";
import { readdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const PRE = process.argv[2] === "pre";
// What a client would do on a <canvas> before OCR: grayscale, contrast stretch, upscale small photos.
async function prepare(path) {
  if (!PRE) return path;
  const img = sharp(path);
  const { width } = await img.metadata();
  return img.grayscale().normalize().resize({ width: Math.max(width, 1000) }).png().toBuffer();
}

const MONTHS = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
const pad = (n) => String(n).padStart(2, "0");

function parseNumber(s) {
  // es-UY/AR: "1.234,50"; also accepts "8,40" and "9.99".
  const t = s.replace(/\s/g, "");
  if (/,\d{1,2}$/.test(t)) return t.replace(/\./g, "").replace(",", ".");
  if (/\.\d{1,2}$/.test(t) && (t.match(/\./g) || []).length === 1) return t;
  return t.replace(/[.,]/g, "");
}
const fmt2 = (s) => (s == null ? null : Number(s).toFixed(2));

function parseDate(text) {
  let m = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = text.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${pad(m[2])}-${pad(m[1])}`;
  }
  m = text.toLowerCase().match(/(\d{1,2})\s+(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)\w*\s+(\d{4})/);
  if (m) return `${m[3]}-${pad(MONTHS[m[2]])}-${pad(m[1])}`;
  return null;
}

function currencyOf(s, fallback = "UYU") {
  if (/US\$|USD|U\$S/i.test(s)) return "USD";
  if (/EUR|€/i.test(s)) return "EUR";
  if (/CUIT|CABA/i.test(s)) return "ARS";
  return fallback;
}

const AMOUNT = /(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})\s*$/;

export function parseReceipt(text) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const totalLines = lines.filter((l) => /\bTOTAL\b/i.test(l) && !/SUB\s*TOTAL/i.test(l) && AMOUNT.test(l));
  const merchant = lines.find((l) => /[A-Za-z]{3}/.test(l) && !/^(movimientos|resumen)/i.test(l)) ?? null;
  if (totalLines.length > 0) {
    const t = totalLines[0];
    return [{ amount: fmt2(parseNumber(t.match(AMOUNT)[1])), currency: currencyOf(text), merchant, date: parseDate(text) }];
  }
  // Screenshot: each "name ... amount" line opens a row; the next line carries the date.
  const rows = [];
  lines.forEach((l, i) => {
    const m = l.match(/^(.*?[A-Za-z].*?)\s+-?(US\$|\$|€)?\s*([\d.,]+)$/);
    if (m && /[.,]\d{2}$/.test(m[3])) {
      rows.push({ amount: fmt2(parseNumber(m[3])), currency: currencyOf(m[2] ?? ""), merchant: m[1].trim(), date: parseDate(lines[i + 1] ?? "") });
    }
  });
  return rows;
}

const files = readdirSync("muestras").sort();
const worker = await createWorker("spa", 1);
const out = [];
for (const f of files) {
  const t0 = performance.now();
  const { data } = await worker.recognize(await prepare(`muestras/${f}`));
  const ms = Math.round(performance.now() - t0);
  out.push({ id: f.split(".")[0], ms, confidence: data.confidence, text: data.text, rows: parseReceipt(data.text) });
  console.log(f, ms, "ms", "conf", data.confidence);
}
await worker.terminate();
writeFileSync(PRE ? "resultados/tesseract-preprocesado.json" : "resultados/tesseract-crudo.json", JSON.stringify(out, null, 1));
