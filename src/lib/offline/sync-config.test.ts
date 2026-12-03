import { describe, expect, it } from "vitest";
import { parseRate } from "../fx/rate";
import { SYNC_TABLES } from "./sync-config";

/**
 * A1 — los rates viajaban al outbox con `bigintToString` (el entero escalado
 * × 10^12 tal cual) en vez de `formatRate` (el decimal plano que espera
 * `numeric(24,12)`). Este test corre el `toRow` real de `transactions` — el
 * mismo código que drena el outbox — y verifica el round-trip completo
 * contra el payload tal como sale hacia Supabase.
 */
describe("sync-config — round-trip de rates (A1)", () => {
  const toRow = SYNC_TABLES.transactions!.toRow;

  it("fx_rate: round-trip parseRate(toRow(...).fx_rate) === rate original", () => {
    const rate = parseRate("1050.00"); // ARS/USD típico
    const row = toRow({ fxRate: rate });
    expect(row.fx_rate).toBe("1050.000000000000");
    expect(parseRate(row.fx_rate as string)).toBe(rate);
  });

  it("original_rate y counter_fx_rate siguen el mismo camino", () => {
    const originalRate = parseRate("0.00095238"); // 1/1050 truncado
    const counterFxRate = parseRate("3.333333333333");
    const row = toRow({ originalRate, counterFxRate });
    expect(parseRate(row.original_rate as string)).toBe(originalRate);
    expect(parseRate(row.counter_fx_rate as string)).toBe(counterFxRate);
  });

  it("null se mantiene null (needs_fx pendiente, nunca rate=1)", () => {
    const row = toRow({ fxRate: null, originalRate: null, counterFxRate: null });
    expect(row.fx_rate).toBeNull();
    expect(row.original_rate).toBeNull();
    expect(row.counter_fx_rate).toBeNull();
  });

  it("un rate grande no se infla 10^12 veces (regresión directa de A1)", () => {
    // Antes del fix, bigintToString(rate) mandaba el bigint escalado crudo:
    // un rate de 1050 llegaba como "1050000000000000" a una columna
    // numeric(24,12), leído como 1.050.000.000.000.000 — 10^12 más grande.
    const rate = parseRate("1050");
    const row = toRow({ fxRate: rate });
    const asNumeric = Number(row.fx_rate);
    expect(asNumeric).toBeCloseTo(1050, 6);
    expect(asNumeric).not.toBeCloseTo(1050e12, 6);
  });
});

describe("sync-config — Facturación (#066)", () => {
  const invoiceRow = {
    id: "inv-1",
    householdId: "hh-1",
    status: "issued",
    number: "A-1",
    clientTagId: null,
    issuedOn: "2026-12-03",
    accountId: "acc-1",
    currencyCode: "UYU",
    netAmount: 100_000n,
    taxRateBps: 2200,
    taxAmount: 22_000n,
    taxOverridden: false,
    totalAmount: 122_000n,
    partnerId: null,
    partnerShareBps: null,
    partnerAmount: null,
    note: null,
    collectedAt: null,
    createdBy: "u1",
    createdAt: "2026-12-03T12:00:00.000Z",
    updatedAt: "2026-12-03T12:00:00.000Z",
    deletedAt: null,
    clientRev: 2,
  };

  it("invoices y invoice_partners llevan client_rev y son conflictSensitive", () => {
    expect(SYNC_TABLES.invoices).toMatchObject({ supabaseTable: "invoices", deletedAtColumn: "deleted_at", conflictSensitive: true });
    expect(SYNC_TABLES.invoice_partners).toMatchObject({ supabaseTable: "invoice_partners", deletedAtColumn: "deleted_at", conflictSensitive: true });
    expect(SYNC_TABLES.invoices!.toRow(invoiceRow).client_rev).toBe(2);
    expect(SYNC_TABLES.invoice_partners!.toRow({ id: "p-1", clientRev: 4 }).client_rev).toBe(4);
  });

  it("invoices serializa los montos bigint como string y deja null el socio en blanco", () => {
    const row = SYNC_TABLES.invoices!.toRow(invoiceRow);
    expect(row.net_amount).toBe("100000");
    expect(row.tax_amount).toBe("22000");
    expect(row.total_amount).toBe("122000");
    expect(row.partner_amount).toBeNull();
    expect(row.tax_overridden).toBe(false);
  });

  it("un borrador sin neto manda null, no 0", () => {
    const row = SYNC_TABLES.invoices!.toRow({ ...invoiceRow, status: "draft", netAmount: null, taxAmount: null, totalAmount: null });
    expect(row.net_amount).toBeNull();
    expect(row.total_amount).toBeNull();
  });

  it("invoice_partners mapea la participación por defecto en bps", () => {
    const row = SYNC_TABLES.invoice_partners!.toRow({ id: "p-1", householdId: "hh-1", name: "Socio", defaultShareBps: 5000, archivedAt: null, clientRev: 1 });
    expect(row).toMatchObject({ id: "p-1", household_id: "hh-1", name: "Socio", default_share_bps: 5000, archived_at: null });
  });

  it("transactions manda invoice_id e invoice_leg (null en un movimiento común)", () => {
    const toRow = SYNC_TABLES.transactions!.toRow;
    expect(toRow({ invoiceId: "inv-1", invoiceLeg: "tax" })).toMatchObject({ invoice_id: "inv-1", invoice_leg: "tax" });
    expect(toRow({ invoiceId: null, invoiceLeg: null })).toMatchObject({ invoice_id: null, invoice_leg: null });
  });
});
