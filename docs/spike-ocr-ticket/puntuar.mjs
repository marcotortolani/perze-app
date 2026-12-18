// Scores a result file ({id, rows[]}[]) against the ground truth, field by field.
import { readFileSync } from "node:fs";

const truth = JSON.parse(readFileSync("verdad.json", "utf8"));
const res = JSON.parse(readFileSync(process.argv[2], "utf8"));
const norm = (s) => (s ?? "").toString().toUpperCase().replace(/\s+/g, " ").trim();
const FIELDS = ["amount", "currency", "merchant", "date"];
const tot = Object.fromEntries(FIELDS.map((f) => [f, 0]));
let rowsTotal = 0, rowsFull = 0, extra = 0;
for (const t of truth) {
  const r = res.find((x) => x.id === t.id) ?? { rows: [] };
  extra += Math.max(0, r.rows.length - t.rows.length);
  const cells = [];
  t.rows.forEach((tr, i) => {
    const got = r.rows[i] ?? {};
    rowsTotal++;
    const ok = {
      amount: got.amount != null && Number(got.amount).toFixed(2) === Number(tr.amount).toFixed(2),
      currency: norm(got.currency) === norm(tr.currency),
      merchant: norm(got.merchant) === norm(tr.merchant),
      date: got.date === tr.date,
    };
    FIELDS.forEach((f) => (tot[f] += ok[f] ? 1 : 0));
    if (FIELDS.every((f) => ok[f])) rowsFull++;
    cells.push(FIELDS.map((f) => (ok[f] ? "✓" : `✗(${got[f] ?? "—"})`)).join(" "));
  });
  console.log(t.id, "|", cells.join(" ; "));
}
console.log("TOTAL", JSON.stringify(tot), `rows=${rowsTotal}`, `fullRows=${rowsFull}`, `extraRows=${extra}`);
