import { describe, expect, it } from "vitest";
import type { TransactionRow } from "@/lib/db/schema";
import { defaultMovementsFilters, type MovementsFilters } from "@/features/movements/MovementsFiltersSheet";
import { matchesNonDateFilters } from "@/features/movements/filter-predicate";
import { classifyCashFlow } from "./cash-flow";
import { effectiveHistoryView, historyBuckets, historyPeriods, parseHistoryView, periodKeyOf, seriesValue } from "./history-series";

// La suite corre con TZ=America/Montevideo (vitest.setup.ts): los literales de medianoche local llevan el offset.
const localIso = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h).toISOString();

type Row = TransactionRow;
let seq = 0;
function tx(overrides: Partial<Row> & { occurredAt: string }): Row {
  seq += 1;
  return {
    id: `tx-${seq}`,
    kind: "expense",
    amount: 100n,
    amountBase: 100n,
    fxRate: 1n,
    accountId: "acc-1",
    counterAccountId: null,
    counterAmount: null,
    currencyCode: "UYU",
    counterCurrencyCode: null,
    categoryId: null,
    recurringId: null,
    payeeId: null,
    invoiceId: null,
    invoiceLeg: null,
    note: null,
    syncState: "ok",
    deletedAt: null,
    ...overrides,
  } as Row;
}

const NOW = new Date(2026, 11, 9, 12); // 9 dic 2026

describe("historyPeriods", () => {
  it("con cierre 1 da 12 meses calendario, del más viejo al más nuevo", () => {
    const periods = historyPeriods({ periodStartDay: 1, now: NOW });
    expect(periods).toHaveLength(12);
    expect(periods[0]?.key).toBe("2026-01-01");
    expect(periods[11]?.key).toBe("2026-12-01");
    expect(periods[11]?.start.toISOString()).toBe(localIso(2026, 12, 1));
    expect(periods[11]?.end.toISOString()).toBe(localIso(2027, 1, 1));
  });

  it("con cierre 25 el período en curso arranca el 25 anterior y cruza el año", () => {
    const periods = historyPeriods({ periodStartDay: 25, now: NOW });
    expect(periods[11]?.key).toBe("2026-11-25");
    expect(periods[11]?.end.toISOString()).toBe(localIso(2026, 12, 25));
    expect(periods[0]?.key).toBe("2025-12-25");
  });

  it("endOffset corre la ventana de a períodos hacia atrás", () => {
    const periods = historyPeriods({ periodStartDay: 1, now: NOW, endOffset: -12 });
    expect(periods[0]?.key).toBe("2025-01-01");
    expect(periods[11]?.key).toBe("2025-12-01");
  });

  it("los períodos son contiguos: el fin de uno es el inicio del siguiente", () => {
    const periods = historyPeriods({ periodStartDay: 25, now: NOW });
    for (let i = 1; i < periods.length; i++) expect(periods[i]?.start.getTime()).toBe(periods[i - 1]?.end.getTime());
  });

  it("cierre 31: cada período arranca el último día de los meses cortos y son contiguos", () => {
    const now = new Date(2026, 3, 5, 12); // 5 abr 2026: el período en curso arranca el 31 mar
    const periods = historyPeriods({ periodStartDay: 31, now, size: 3 });
    expect(periods.map((p) => p.key)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
    for (let i = 1; i < periods.length; i++) expect(periods[i]?.start.getTime()).toBe(periods[i - 1]?.end.getTime());
  });

  it("cierre 29 y 30 en febrero se clampean (año común y bisiesto)", () => {
    const common = historyPeriods({ periodStartDay: 30, now: new Date(2026, 2, 15, 12), size: 2 });
    expect(common.map((p) => p.key)).toEqual(["2026-01-30", "2026-02-28"]);
    expect(common[1]?.end.toISOString()).toBe(localIso(2026, 3, 30));
    const leap = historyPeriods({ periodStartDay: 29, now: new Date(2028, 2, 15, 12), size: 2 });
    expect(leap.map((p) => p.key)).toEqual(["2028-01-29", "2028-02-29"]);
    const nonLeap = historyPeriods({ periodStartDay: 29, now: new Date(2027, 2, 15, 12), size: 2 });
    expect(nonLeap.map((p) => p.key)).toEqual(["2027-01-29", "2027-02-28"]);
  });

  it("periodKeyOf usa el día local, no el UTC", () => {
    expect(periodKeyOf(new Date(2026, 0, 1))).toBe("2026-01-01");
  });
});

describe("historyBuckets", () => {
  const periods = historyPeriods({ periodStartDay: 1, now: NOW });
  const bucketOf = (rows: Row[], key: string, all?: Row[]) => historyBuckets(periods, rows, all).buckets.find((b) => b.key === key)!;

  it("suma ingresos y egresos por período y el balance lleva signo", () => {
    const rows = [
      tx({ kind: "income", amountBase: 1000n, occurredAt: localIso(2026, 11, 5) }),
      tx({ kind: "expense", amountBase: 300n, occurredAt: localIso(2026, 11, 6) }),
      tx({ kind: "expense", amountBase: 900n, occurredAt: localIso(2026, 12, 2) }),
    ];
    const nov = bucketOf(rows, "2026-11-01");
    expect(nov).toMatchObject({ inflow: 1000n, outflow: 300n, net: 700n, count: 2 });
    const dec = bucketOf(rows, "2026-12-01");
    expect(dec.net).toBe(-900n);
  });

  it("los períodos vacíos aparecen en cero", () => {
    const b = bucketOf([], "2026-03-01");
    expect(b).toMatchObject({ inflow: 0n, outflow: 0n, net: 0n, count: 0, excluded: 0 });
  });

  it("las compras de investing cuentan como egreso y las ventas como ingreso", () => {
    const rows = [tx({ kind: "investing", amountBase: -500n, occurredAt: localIso(2026, 5, 3) }), tx({ kind: "investing", amountBase: 200n, occurredAt: localIso(2026, 5, 4) })];
    expect(bucketOf(rows, "2026-05-01")).toMatchObject({ inflow: 200n, outflow: 500n });
  });

  it("transferencias y ajustes cuentan como fila pero no suman", () => {
    const rows = [tx({ kind: "transfer", counterAccountId: "acc-2", counterAmount: 100n, occurredAt: localIso(2026, 5, 3) }), tx({ kind: "adjustment", occurredAt: localIso(2026, 5, 4) })];
    expect(bucketOf(rows, "2026-05-01")).toMatchObject({ inflow: 0n, outflow: 0n, count: 2 });
  });

  it("needs_fx no suma, cuenta para el conteo y se declara como excluido", () => {
    const rows = [tx({ amountBase: null, fxRate: null, occurredAt: localIso(2026, 5, 3) }), tx({ amountBase: 50n, occurredAt: localIso(2026, 5, 4) })];
    const { buckets, excludedCount } = historyBuckets(periods, rows);
    expect(buckets.find((b) => b.key === "2026-05-01")).toMatchObject({ outflow: 50n, count: 2, excluded: 1 });
    expect(excludedCount).toBe(1);
  });

  it("salta las borradas", () => {
    const rows = [tx({ deletedAt: "2026-06-01T00:00:00.000Z", occurredAt: localIso(2026, 5, 3) })];
    expect(bucketOf(rows, "2026-05-01").count).toBe(0);
  });

  it("respeta los bordes [inicio, fin) a medianoche local", () => {
    const rows = [tx({ amountBase: 10n, occurredAt: localIso(2026, 5, 1) }), tx({ amountBase: 20n, occurredAt: new Date(new Date(2026, 5, 1).getTime() - 1).toISOString() }), tx({ amountBase: 40n, occurredAt: localIso(2026, 6, 1) })];
    expect(bucketOf(rows, "2026-05-01").outflow).toBe(30n);
    expect(bucketOf(rows, "2026-06-01").outflow).toBe(40n);
  });

  it("ignora lo que cae fuera de la ventana", () => {
    const rows = [tx({ occurredAt: localIso(2024, 1, 1) }), tx({ occurredAt: localIso(2027, 1, 1) })];
    expect(historyBuckets(periods, rows).buckets.every((b) => b.count === 0)).toBe(true);
  });

  it("con cierre 25 agrupa por período del household, no por mes calendario", () => {
    const p25 = historyPeriods({ periodStartDay: 25, now: NOW });
    const rows = [tx({ amountBase: 10n, occurredAt: localIso(2026, 11, 24) }), tx({ amountBase: 20n, occurredAt: localIso(2026, 11, 25) })];
    const { buckets } = historyBuckets(p25, rows);
    expect(buckets.find((b) => b.key === "2026-10-25")?.outflow).toBe(10n);
    expect(buckets.find((b) => b.key === "2026-11-25")?.outflow).toBe(20n);
  });

  it("un cobro de factura completo cuenta como UNA fila (#113) y sus patas siguen sumando", () => {
    const own = tx({ id: "own", kind: "income", amountBase: 600n, invoiceId: "inv", invoiceLeg: "own", occurredAt: localIso(2026, 5, 3) });
    const taxLeg = tx({ id: "tax", kind: "transfer", accountId: "tax-acc", counterAccountId: "acc-1", amount: 400n, counterAmount: 400n, counterCurrencyCode: "UYU", amountBase: 400n, invoiceId: "inv", invoiceLeg: "tax", occurredAt: localIso(2026, 5, 3) });
    const b = bucketOf([own, taxLeg], "2026-05-01");
    expect(b.count).toBe(1);
    expect(b.inflow).toBe(600n);
  });

  it("un cobro parcialmente filtrado sale suelto, igual que en la lista", () => {
    const own = tx({ id: "own", kind: "income", amountBase: 600n, invoiceId: "inv", invoiceLeg: "own", occurredAt: localIso(2026, 5, 3) });
    const taxLeg = tx({ id: "tax", kind: "transfer", accountId: "tax-acc", counterAccountId: "acc-1", amount: 400n, counterAmount: 400n, counterCurrencyCode: "UYU", amountBase: 400n, invoiceId: "inv", invoiceLeg: "tax", occurredAt: localIso(2026, 5, 3) });
    expect(bucketOf([own], "2026-05-01", [own, taxLeg]).count).toBe(1);
    expect(bucketOf([own, taxLeg], "2026-05-01", [own, taxLeg]).count).toBe(1);
  });
});

describe("paridad con el resumen de la lista", () => {
  // Reproduce la cuenta del strip de `TransactionsListContent` sobre un rango y compara con el bucket.
  function stripOver(rows: Row[], from: string, to: string) {
    let inflow = 0n;
    let outflow = 0n;
    let excluded = 0;
    for (const r of rows) {
      if (r.occurredAt < from || r.occurredAt >= to) continue;
      const { bucket, magnitude } = classifyCashFlow(r);
      if (bucket === "inflow") inflow += magnitude;
      else if (bucket === "outflow") outflow += magnitude;
      else if (bucket === "needsFx") excluded += 1;
    }
    return { inflow, outflow, excluded };
  }

  const rows: Row[] = [
    tx({ kind: "income", amountBase: 5000n, categoryId: "sueldo", occurredAt: localIso(2026, 10, 3) }),
    tx({ kind: "expense", amountBase: 800n, categoryId: "super", occurredAt: localIso(2026, 10, 9) }),
    tx({ kind: "expense", amountBase: 300n, categoryId: "super", accountId: "acc-2", payeeId: "p1", occurredAt: localIso(2026, 11, 2) }),
    tx({ kind: "expense", amountBase: null, fxRate: null, categoryId: "super", occurredAt: localIso(2026, 11, 20) }),
    tx({ kind: "income", amountBase: 700n, categoryId: "extra", recurringId: "rec-1", occurredAt: localIso(2026, 11, 28) }),
    tx({ kind: "investing", amountBase: -250n, occurredAt: localIso(2026, 12, 1) }),
  ];
  const tagIdsByTx = new Map<string, string[]>([[rows[1]!.id, ["t1"]], [rows[2]!.id, ["t1"]]]);
  const periods = historyPeriods({ periodStartDay: 1, now: NOW });

  const cases: Array<[string, Partial<MovementsFilters>, string | null]> = [
    ["sin filtros", {}, null],
    ["tipo", { kind: "income" }, null],
    ["categoría", { categoryIds: ["super"] }, null],
    ["cuenta", { accountIds: ["acc-2"] }, null],
    ["etiqueta", { tagIds: ["t1"] }, null],
    ["recurrente", { recurringIds: ["rec-1"] }, null],
    ["solo pendientes", { onlyPending: true }, null],
    ["comercio", {}, "p1"],
  ];

  it.each(cases)("cada período coincide con el strip de la lista: %s", (_name, partial, payeeId) => {
    const filters = { ...defaultMovementsFilters(), ...partial };
    const visible = rows.filter((r) => matchesNonDateFilters(r, filters, tagIdsByTx, payeeId));
    const { buckets } = historyBuckets(periods, visible, rows);
    for (const period of periods) {
      const strip = stripOver(visible, period.start.toISOString(), period.end.toISOString());
      const bucket = buckets.find((b) => b.key === period.key)!;
      expect({ inflow: bucket.inflow, outflow: bucket.outflow, excluded: bucket.excluded }).toEqual(strip);
    }
  });
});

describe("vistas", () => {
  const bucket = { key: "k", inflow: 10n, outflow: 4n, net: 6n, count: 2, excluded: 0 };

  it("seriesValue elige la métrica de la vista", () => {
    expect(seriesValue(bucket, "balance")).toBe(6n);
    expect(seriesValue(bucket, "income")).toBe(10n);
    expect(seriesValue(bucket, "expense")).toBe(4n);
  });

  it("parseHistoryView cae a balance con valores inválidos o ausentes", () => {
    expect(parseHistoryView("income")).toBe("income");
    expect(parseHistoryView("expense")).toBe("expense");
    expect(parseHistoryView("category")).toBe("balance");
    expect(parseHistoryView(null)).toBe("balance");
  });

  it("effectiveHistoryView aplica la matriz tipo contra vista", () => {
    expect(effectiveHistoryView("all", "income")).toEqual({ view: "income", showSelector: true });
    expect(effectiveHistoryView("investing", "expense")).toEqual({ view: "expense", showSelector: true });
    expect(effectiveHistoryView("expense", "income")).toEqual({ view: "expense", showSelector: false });
    expect(effectiveHistoryView("income", "balance")).toEqual({ view: "income", showSelector: false });
    expect(effectiveHistoryView("transfer", "balance")).toEqual({ view: null, showSelector: false });
    expect(effectiveHistoryView("adjustment", "expense")).toEqual({ view: null, showSelector: false });
  });
});
