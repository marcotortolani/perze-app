import { describe, expect, it } from "vitest";
import type { AccountRow, InvoicePartnerRow, InvoiceRow } from "@/lib/db/schema";
import {
  DEFAULT_INVOICE_SORT,
  canDeleteInvoice,
  compareInvoices,
  daysSince,
  groupInvoices,
  liabilityRows,
  matchesInvoiceQuery,
  parseInvoiceSort,
  serializeInvoiceSort,
  summarizePending,
  type InvoiceListContext,
  type InvoiceSort,
} from "./invoice-list";
import { partnerLiabilityId, taxLiabilityId } from "./liability-accounts";

function inv(id: string, patch: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id,
    householdId: "h1",
    status: "issued",
    number: id,
    clientTagId: null,
    issuedOn: "2026-12-01",
    accountId: "acc",
    currencyCode: "UYU",
    netAmount: 10000n,
    taxRateBps: 2200,
    taxAmount: 2200n,
    taxOverridden: false,
    totalAmount: 12200n,
    partnerId: null,
    partnerShareBps: null,
    partnerAmount: 0n,
    note: null,
    collectedAt: null,
    createdBy: "u1",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    deletedAt: null,
    clientRev: 1,
    ...patch,
  };
}

const clients: Record<string, string> = { c1: "Álvarez Hnos", c2: "Zeta SA", c3: "bruno" };
const ctx = (numberLocale: InvoiceListContext["numberLocale"] = "es-UY"): InvoiceListContext => ({
  collator: new Intl.Collator("es", { numeric: true, sensitivity: "base" }),
  clientName: (i) => (i.clientTagId ? (clients[i.clientTagId] ?? null) : null),
  baseCurrency: "UYU",
  numberLocale,
});
const sorted = (rows: InvoiceRow[], sort: InvoiceSort, c = ctx()) => [...rows].sort((a, b) => compareInvoices(a, b, sort, c)).map((i) => i.id);

describe("groupInvoices", () => {
  it("separa por estado, deja afuera las borradas y ordena por número descendente", () => {
    const groups = groupInvoices([
      inv("a", { issuedOn: "2026-11-01" }),
      inv("b", { issuedOn: "2026-12-01" }),
      inv("c", { status: "draft", issuedOn: null }),
      inv("d", { status: "collected", collectedAt: "2026-12-02T12:00:00.000Z" }),
      inv("e", { status: "void" }),
      inv("f", { deletedAt: "2026-12-02T00:00:00.000Z" }),
    ], DEFAULT_INVOICE_SORT, ctx());
    expect(groups.pending.map((i) => i.id)).toEqual(["b", "a"]);
    expect(groups.drafts.map((i) => i.id)).toEqual(["c"]);
    expect(groups.collected.map((i) => i.id)).toEqual(["d"]);
    expect(groups.voided.map((i) => i.id)).toEqual(["e"]);
  });
});

describe("summarizePending (C18)", () => {
  it("el héroe es la moneda base y las otras quedan aparte, sin convertir", () => {
    const summary = summarizePending(
      [inv("a"), inv("b", { totalAmount: 5000n, taxAmount: 900n }), inv("c", { currencyCode: "USD", totalAmount: 122000n, taxAmount: 22000n })],
      "UYU"
    );
    expect(summary?.count).toBe(3);
    expect(summary?.hero).toEqual({ amount: 17200n, currency: "UYU" });
    expect(summary?.others).toEqual([{ amount: 122000n, currency: "USD" }]);
    expect(summary?.tax).toEqual([
      { amount: 3100n, currency: "UYU" },
      { amount: 22000n, currency: "USD" },
    ]);
  });

  it("sin pendientes en la base, el héroe pasa a la moneda de mayor monto", () => {
    const summary = summarizePending(
      [inv("a", { currencyCode: "USD", totalAmount: 100n }), inv("b", { currencyCode: "EUR", totalAmount: 900n }), inv("c", { currencyCode: "EUR", totalAmount: 100n })],
      "UYU"
    );
    expect(summary?.hero).toEqual({ amount: 1000n, currency: "EUR" });
    expect(summary?.others).toEqual([{ amount: 100n, currency: "USD" }]);
  });

  it("un exento no suma línea de IVA y sin emitidas no hay resumen", () => {
    expect(summarizePending([inv("a", { taxAmount: 0n, totalAmount: 10000n })], "UYU")?.tax).toEqual([]);
    expect(summarizePending([], "UYU")).toBeNull();
  });
});

describe("liabilityRows (sección A pagar)", () => {
  function payable(id: string, currentBalance: bigint, patch: Partial<AccountRow> = {}): AccountRow {
    return { id, householdId: "h1", name: "x", kind: "payable", currencyCode: "UYU", currentBalance, deletedAt: null, ...patch } as AccountRow;
  }
  const partner = { id: "p1", name: "Socio A" } as InvoicePartnerRow;

  it("reconoce el impuesto y al socio por su id determinista y muestra lo que se debe en positivo", () => {
    const rows = liabilityRows(
      [payable(partnerLiabilityId("p1", "UYU"), -3500000n), payable(taxLiabilityId("h1", "UYU"), -1540000n)],
      [partner],
      "h1"
    );
    expect(rows.map((r) => [r.kind, r.owed])).toEqual([
      ["tax", 1540000n],
      ["partner", 3500000n],
    ]);
    expect(rows[1]?.partnerName).toBe("Socio A");
  });

  it("un pasivo a favor (saldo positivo) se lista con owed en 0 y el monto en credit, nunca negativo", () => {
    const rows = liabilityRows([payable(taxLiabilityId("h1", "UYU"), 460_000n), payable(partnerLiabilityId("p1", "UYU"), -3_500_000n)], [partner], "h1");
    expect(rows.map((r) => [r.kind, r.owed, r.credit])).toEqual([
      ["tax", 0n, 460_000n],
      ["partner", 3_500_000n, 0n],
    ]);
  });

  it("un pasivo en cero o borrado no se lista: la sección aparece solo si hay algo que pagar", () => {
    expect(liabilityRows([payable(taxLiabilityId("h1", "UYU"), 0n), payable("z", -1n, { deletedAt: "2026-12-01T00:00:00.000Z" })], [], "h1")).toEqual([]);
    expect(liabilityRows([{ id: "w", kind: "cash", currentBalance: 5n, deletedAt: null } as AccountRow], [], "h1")).toEqual([]);
  });
});

describe("daysSince", () => {
  it("cuenta días de calendario, también entre meses y años", () => {
    expect(daysSince("2026-12-01", "2026-12-03")).toBe(2);
    expect(daysSince("2026-11-30", "2026-12-01")).toBe(1);
    expect(daysSince("2025-12-31", "2026-01-01")).toBe(1);
  });
  it("una fecha futura da 0, no negativo", () => {
    expect(daysSince("2026-12-10", "2026-12-03")).toBe(0);
  });
});

describe("canDeleteInvoice", () => {
  it("solo borradores y anuladas se eliminan; emitidas y cobradas no", () => {
    expect(canDeleteInvoice("draft")).toBe(true);
    expect(canDeleteInvoice("void")).toBe(true);
    expect(canDeleteInvoice("issued")).toBe(false);
    expect(canDeleteInvoice("collected")).toBe(false);
  });
});

describe("orden (compareInvoices)", () => {
  const numbers = [inv("x", { number: "A35" }), inv("y", { number: "A4" }), inv("z", { number: "0002" }), inv("w", { number: "0001A" })];

  it("por defecto es el número natural descendente: lo más nuevo arriba", () => {
    expect(DEFAULT_INVOICE_SORT).toEqual({ field: "number", dir: "desc" });
    expect(sorted(numbers, DEFAULT_INVOICE_SORT)).toEqual(["x", "y", "z", "w"]);
  });

  it("natural ascendente: A4 antes que A35 y 0001A antes que 0002", () => {
    expect(sorted(numbers, { field: "number", dir: "asc" })).toEqual(["w", "z", "y", "x"]);
  });

  it("sin número va al final en las dos direcciones", () => {
    const rows = [inv("a", { number: "A1" }), inv("n", { number: null }), inv("b", { number: "  " }), inv("c", { number: "A2" })];
    expect(sorted(rows, { field: "number", dir: "asc" }).slice(0, 2)).toEqual(["a", "c"]);
    expect(sorted(rows, { field: "number", dir: "desc" }).slice(0, 2)).toEqual(["c", "a"]);
    expect(sorted(rows, { field: "number", dir: "desc" }).slice(2).sort()).toEqual(["b", "n"]);
  });

  it("emisión, cobro (cae a emisión si no hay cobro) y cliente sin acentos ni mayúsculas, con el vacío al final", () => {
    const rows = [
      inv("a", { issuedOn: "2026-11-01", clientTagId: "c2" }),
      inv("b", { issuedOn: "2026-12-01", clientTagId: "c1" }),
      inv("c", { issuedOn: "2026-10-01", clientTagId: "c3", collectedAt: "2026-12-05T12:00:00.000Z" }),
      inv("d", { issuedOn: null, clientTagId: null }),
    ];
    expect(sorted(rows, { field: "issuedOn", dir: "asc" })).toEqual(["c", "a", "b", "d"]);
    expect(sorted(rows, { field: "issuedOn", dir: "desc" })).toEqual(["b", "a", "c", "d"]);
    expect(sorted(rows, { field: "collectedAt", dir: "desc" })).toEqual(["c", "b", "a", "d"]);
    expect(sorted(rows, { field: "client", dir: "asc" })).toEqual(["b", "c", "a", "d"]);
    expect(sorted(rows, { field: "client", dir: "desc" })).toEqual(["a", "c", "b", "d"]);
  });

  it("importe: agrupa por moneda (la base primero) y nunca mezcla montos de monedas distintas", () => {
    const rows = [
      inv("usdBig", { currencyCode: "USD", totalAmount: 9_000_000n }),
      inv("uyuSmall", { totalAmount: 100n }),
      inv("uyuBig", { totalAmount: 5_000n }),
      inv("usdSmall", { currencyCode: "USD", totalAmount: 10n }),
      inv("draft", { status: "draft", currencyCode: "UYU", totalAmount: null, netAmount: 700n }),
    ];
    expect(sorted(rows, { field: "amount", dir: "desc" })).toEqual(["uyuBig", "draft", "uyuSmall", "usdBig", "usdSmall"]);
    expect(sorted(rows, { field: "amount", dir: "asc" })).toEqual(["uyuSmall", "draft", "uyuBig", "usdSmall", "usdBig"]);
  });

  it("desempata de forma estable por createdAt (la más reciente primero)", () => {
    const rows = [inv("old", { number: "A1", createdAt: "2026-12-01T10:00:00.000Z" }), inv("new", { number: "A1", createdAt: "2026-12-03T10:00:00.000Z" })];
    expect(sorted(rows, { field: "number", dir: "asc" })).toEqual(["new", "old"]);
  });

  it("?sort= se parsea y el default no se escribe en la URL", () => {
    expect(parseInvoiceSort(null)).toEqual(DEFAULT_INVOICE_SORT);
    expect(parseInvoiceSort("amount-asc")).toEqual({ field: "amount", dir: "asc" });
    expect(parseInvoiceSort("nope-asc")).toEqual(DEFAULT_INVOICE_SORT);
    expect(parseInvoiceSort("amount")).toEqual(DEFAULT_INVOICE_SORT);
    expect(serializeInvoiceSort(DEFAULT_INVOICE_SORT)).toBeNull();
    expect(serializeInvoiceSort({ field: "client", dir: "asc" })).toBe("client-asc");
  });
});

describe("búsqueda (matchesInvoiceQuery)", () => {
  const base = inv("a", { number: "A-0035", clientTagId: "c1", note: "Diseño de logotipo", netAmount: 1_000_000n, totalAmount: 1_250_050n });

  it("texto: número, cliente y nota, sin acentos ni mayúsculas", () => {
    expect(matchesInvoiceQuery(base, "alvarez", ctx())).toBe(true);
    expect(matchesInvoiceQuery(base, "ÁLVAREZ", ctx())).toBe(true);
    expect(matchesInvoiceQuery(base, "a-003", ctx())).toBe(true);
    expect(matchesInvoiceQuery(base, "diseno", ctx())).toBe(true);
    expect(matchesInvoiceQuery(base, "zeta", ctx())).toBe(false);
    expect(matchesInvoiceQuery(base, "   ", ctx())).toBe(true);
  });

  it("importe con el separador del ajuste: 1.250,50 en es y 1,250.50 en en", () => {
    expect(matchesInvoiceQuery(base, "12.500,50", ctx("es-UY"))).toBe(true);
    expect(matchesInvoiceQuery(base, "12,500.50", ctx("en-US"))).toBe(true);
    // El mismo texto con el separador equivocado no coincide con otro importe.
    expect(matchesInvoiceQuery(base, "12,500.50", ctx("es-UY"))).toBe(false);
    expect(matchesInvoiceQuery(base, "12.500,51", ctx("es-UY"))).toBe(false);
  });

  it("importe: también por el neto y como prefijo de la parte entera del total", () => {
    expect(matchesInvoiceQuery(base, "10.000", ctx())).toBe(true);
    expect(matchesInvoiceQuery(base, "12", ctx())).toBe(true);
    expect(matchesInvoiceQuery(base, "125", ctx())).toBe(true);
    expect(matchesInvoiceQuery(base, "13", ctx())).toBe(false);
    // Con decimales tipeados solo vale el match exacto: "12,5" no es prefijo de 12.500,50.
    expect(matchesInvoiceQuery(base, "12,5", ctx())).toBe(false);
  });

  it("un texto con letras no se lee como importe, y sin moneda no hay match de importe", () => {
    expect(matchesInvoiceQuery(base, "a12", ctx())).toBe(false);
    expect(matchesInvoiceQuery({ ...base, currencyCode: null, number: null, clientTagId: null, note: null }, "12", ctx())).toBe(false);
  });

  it("usa la precisión de la moneda de cada factura (JPY sin decimales)", () => {
    const yen = inv("y", { currencyCode: "JPY", number: "Y1", netAmount: 1500n, totalAmount: 1500n });
    expect(matchesInvoiceQuery(yen, "1500", ctx())).toBe(true);
    expect(matchesInvoiceQuery(yen, "15", ctx())).toBe(true);
    expect(matchesInvoiceQuery(yen, "150000", ctx())).toBe(false);
  });
});
