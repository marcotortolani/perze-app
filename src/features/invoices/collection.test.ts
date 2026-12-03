import { describe, expect, it } from "vitest";
import type { InvoiceRow } from "@/lib/db/schema";
import type { ResolvedFx } from "@/features/capture/save-transaction";
import { buildCollection, describeLegDifferences, diffLegs, planCollection, planLegs, toCollectableInvoice, type CollectableInvoice, type LiabilityIds } from "./collection";

const invoice: CollectableInvoice = {
  id: "inv-1", householdId: "hh-1", number: "A-1", accountId: "bank", currencyCode: "UYU", clientTagId: "tag-1", partnerId: "p-1",
  netAmount: 100_000n, taxAmount: 22_000n, totalAmount: 122_000n, partnerAmount: 50_000n,
};
const ids: LiabilityIds = { tax: "liab-tax", partner: "liab-partner" };
const WHEN = "2026-12-02T12:00:00.000Z";

const identityFx: ResolvedFx = { fxRate: 10n ** 12n, fxSource: "identity", fxProvider: null, fxQuoteKind: null, fxResolvedAt: "2026-12-02", amountBase: 122_000n };
const pendingFx: ResolvedFx = { fxRate: null, fxSource: "pending", fxProvider: null, fxQuoteKind: null, fxResolvedAt: null, amountBase: null };

describe("planLegs", () => {
  it("tres patas que suman el total cobrado", () => {
    const legs = planLegs(invoice, ids, WHEN);
    expect(legs.map((l) => l.leg)).toEqual(["own", "tax", "partner"]);
    const toBank = legs.reduce((sum, l) => sum + l.amount, 0n);
    expect(toBank).toBe(invoice.totalAmount);
  });

  it("impuesto desde el pasivo hacia la cuenta; socio igual", () => {
    const [, tax, partner] = planLegs(invoice, ids, WHEN);
    expect(tax).toMatchObject({ kind: "transfer", accountId: "liab-tax", counterAccountId: "bank", amount: 22_000n, counterAmount: 22_000n });
    expect(partner).toMatchObject({ kind: "transfer", accountId: "liab-partner", counterAccountId: "bank", amount: 50_000n });
  });

  it("una pata en cero no se genera", () => {
    expect(planLegs({ ...invoice, taxAmount: 0n, totalAmount: 100_000n }, ids, WHEN).map((l) => l.leg)).toEqual(["own", "partner"]);
    expect(planLegs({ ...invoice, partnerAmount: 100_000n }, ids, WHEN).map((l) => l.leg)).toEqual(["tax", "partner"]);
    expect(planLegs({ ...invoice, partnerAmount: 0n }, ids, WHEN).map((l) => l.leg)).toEqual(["own", "tax"]);
    expect(planLegs({ ...invoice, partnerId: null, partnerAmount: 0n }, { ...ids, partner: null }, WHEN).map((l) => l.leg)).toEqual(["own", "tax"]);
  });
});

describe("buildCollection", () => {
  const built = buildCollection({ invoice, ids, baseCurrency: "UYU", fx: identityFx, createdBy: "user-1", occurredAt: WHEN, incomeCategoryId: "cat-fact", note: "Factura A-1" });

  it("cada pata lleva factura, pata, visibilidad explícita, nota y fecha", () => {
    expect(built).toHaveLength(3);
    for (const { input } of built) {
      expect(input).toMatchObject({ invoiceId: "inv-1", visibility: "household", note: "Factura A-1", occurredAt: WHEN, createdBy: "user-1", currencyCode: "UYU", status: "cleared" });
    }
  });

  it("categoría y tag del cliente solo en el ingreso propio", () => {
    const own = built.find((l) => l.leg === "own")!;
    expect(own.input.categoryId).toBe("cat-fact");
    expect(own.tagIds).toEqual(["tag-1"]);
    for (const l of built.filter((b) => b.leg !== "own")) {
      expect(l.input.categoryId).toBeNull();
      expect(l.tagIds).toEqual([]);
    }
  });

  it("sin cotización: pending y amountBase null en todas, nunca rate 1", () => {
    const pending = buildCollection({ invoice, ids, baseCurrency: "USD", fx: pendingFx, createdBy: "u", occurredAt: WHEN, incomeCategoryId: null, note: "x" });
    for (const { input } of pending) {
      expect(input.fxRate).toBeNull();
      expect(input.fxSource).toBe("pending");
      expect(input.amountBase).toBeNull();
    }
  });

  it("con cotización, amountBase de cada pata sale del rate congelado", () => {
    // 1 UYU = 0,025 USD
    const fx: ResolvedFx = { fxRate: 25_000_000_000n, fxSource: "api", fxProvider: "x", fxQuoteKind: null, fxResolvedAt: "2026-12-02", amountBase: null };
    const legs = buildCollection({ invoice, ids, baseCurrency: "USD", fx, createdBy: "u", occurredAt: WHEN, incomeCategoryId: null, note: "x" });
    expect(legs.find((l) => l.leg === "own")!.input.amountBase).toBe(1_250n);
    expect(legs.find((l) => l.leg === "tax")!.input.amountBase).toBe(550n);
    expect(legs.every((l) => l.input.fxRate === 25_000_000_000n)).toBe(true);
  });
});

describe("diffLegs", () => {
  const expected = planLegs(invoice, ids, WHEN);
  const actualOf = (specs: typeof expected) => specs.map((s) => ({ invoiceLeg: s.leg, kind: s.kind, accountId: s.accountId, counterAccountId: s.counterAccountId, amount: s.amount, counterAmount: s.counterAmount, currencyCode: s.currencyCode, occurredAt: s.occurredAt }));

  it("consistente → sin diferencias", () => {
    expect(diffLegs(expected, actualOf(expected))).toEqual([]);
  });

  it("detecta faltante, repetida, cambiada e inesperada", () => {
    const actual = actualOf(expected);
    const changed = actual.map((a) => (a.invoiceLeg === "tax" ? { ...a, amount: 1n, accountId: "otra" } : a));
    expect(diffLegs(expected, changed)).toEqual([{ leg: "tax", reason: "changed", fields: ["accountId", "amount"] }]);
    expect(diffLegs(expected, actual.filter((a) => a.invoiceLeg !== "partner"))).toEqual([{ leg: "partner", reason: "missing" }]);
    expect(diffLegs(expected, [...actual, actual[0]!])).toEqual([{ leg: "own", reason: "duplicate" }]);
    expect(diffLegs(expected.filter((s) => s.leg !== "tax"), actual)).toEqual([{ leg: "tax", reason: "unexpected" }]);
  });
});

describe("toCollectableInvoice", () => {
  it("un borrador (campos nulos) no es cobrable", () => {
    expect(toCollectableInvoice({ number: null, accountId: null, currencyCode: null, netAmount: null, taxAmount: null, totalAmount: null, partnerId: null } as unknown as InvoiceRow)).toBeNull();
  });
});

describe("planCollection (vista previa de la hoja \"Se cobró\")", () => {
  it("las patas de la vista previa son las mismas que arma buildCollection", () => {
    const { legs, summary } = planCollection(invoice, ids, WHEN);
    const built = buildCollection({ invoice, ids, baseCurrency: "UYU", fx: identityFx, createdBy: "u", occurredAt: WHEN, incomeCategoryId: "cat", note: "x" });
    expect(built.map((b) => ({ leg: b.leg, kind: b.input.kind, accountId: b.input.accountId, counterAccountId: b.input.counterAccountId, amount: b.input.amount }))).toEqual(
      legs.map((l) => ({ leg: l.leg, kind: l.kind, accountId: l.accountId, counterAccountId: l.counterAccountId, amount: l.amount }))
    );
    expect(summary).toEqual({ accountTotal: 122_000n, own: 50_000n, tax: 22_000n, partner: 50_000n });
  });

  it("sin impuesto ni socio: solo el ingreso propio, y la cuenta sube el total", () => {
    const plain = { ...invoice, partnerId: null, partnerAmount: 0n, taxAmount: 0n, totalAmount: 100_000n };
    expect(planCollection(plain, { tax: "t", partner: null }, WHEN).summary).toEqual({ accountTotal: 100_000n, own: 100_000n, tax: null, partner: null });
  });
});

describe("describeLegDifferences (aviso de rehacer)", () => {
  const expected = planLegs(invoice, ids, WHEN);
  const live = (leg: "own" | "tax" | "partner", amount: bigint) => ({ invoiceLeg: leg, kind: "transfer" as const, accountId: "x", counterAccountId: null, amount, counterAmount: null, currencyCode: "UYU", occurredAt: WHEN });

  it("monto esperado y actual por cada pata que cambió; nada para las que coinciden", () => {
    const actual = [
      { ...live("own", 50_000n), kind: "income" as const, accountId: "bank" },
      { ...live("tax", 11_000n), accountId: "liab-tax", counterAccountId: "bank", counterAmount: 11_000n },
    ];
    const rows = describeLegDifferences(diffLegs(expected, actual), expected, actual);
    expect(rows).toEqual([
      { leg: "tax", reason: "changed", expected: 22_000n, actual: 11_000n },
      { leg: "partner", reason: "missing", expected: 50_000n, actual: null },
    ]);
  });

  it("una pata que no corresponde: sin esperado", () => {
    const solo = planLegs({ ...invoice, taxAmount: 0n, totalAmount: 100_000n }, ids, WHEN);
    const actual = [live("tax", 5n)];
    const rows = describeLegDifferences(diffLegs(solo, actual), solo, actual);
    expect(rows).toContainEqual({ leg: "tax", reason: "unexpected", expected: null, actual: 5n });
  });
});
