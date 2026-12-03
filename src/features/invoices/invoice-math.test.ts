import { describe, expect, it } from "vitest";
import {
  TAX_RATE_PRESETS_BPS,
  applyTaxChange,
  computeInvoiceAmounts,
  computePartnerAmount,
  computeTax,
  customTaxRates,
  deriveDraftOrIssued,
  hasMinimumForDraft,
  missingForIssue,
  setTaxOverride,
  InvalidBpsError,
  InvalidTaxOverrideError,
  computePartnerAmount as partnerOf,
  type InvoiceDraftFields,
  type TaxState,
} from "./invoice-math";

const complete: InvoiceDraftFields = {
  number: "A-1",
  clientTagId: "tag-1",
  issuedOn: "2026-12-01",
  accountId: "acc-1",
  netAmount: 100_000n,
  taxRateBps: 2200,
  partnerId: null,
  partnerShareBps: null,
};

describe("invoice-math — impuesto half-even sobre bigint", () => {
  it("presets 22 / 10 / 0", () => {
    expect(TAX_RATE_PRESETS_BPS).toEqual([2200, 1000, 0]);
    expect(computeTax(100_000n, 2200)).toBe(22_000n);
    expect(computeTax(100_000n, 1000)).toBe(10_000n);
    expect(computeTax(100_000n, 0)).toBe(0n);
  });

  it("una tasa a medida (7,5 %) se calcula en bps", () => {
    expect(computeTax(200_000n, 750)).toBe(15_000n);
  });

  it("half-even: el empate va al par", () => {
    // 25 × 10 % = 2,5 → 2 (par); 35 × 10 % = 3,5 → 4 (par)
    expect(computeTax(25n, 1000)).toBe(2n);
    expect(computeTax(35n, 1000)).toBe(4n);
  });

  it("neto + impuesto = total, exacto, con netos que no dividen", () => {
    for (const net of [1n, 7n, 333n, 99_999n, 123_456_789_012n]) {
      const a = computeInvoiceAmounts({ netAmount: net, taxRateBps: 2200, taxOverride: null, partnerId: null, partnerShareBps: null });
      expect(a.totalAmount).toBe(net + a.taxAmount!);
    }
  });

  it("sin tasa o sin neto no hay impuesto ni total", () => {
    expect(computeInvoiceAmounts({ netAmount: 100n, taxRateBps: null, taxOverride: null, partnerId: null, partnerShareBps: null }).totalAmount).toBeNull();
    expect(computeInvoiceAmounts({ netAmount: null, taxRateBps: 2200, taxOverride: null, partnerId: null, partnerShareBps: null }).taxAmount).toBeNull();
  });
});

describe("invoice-math — empates half-even con 825 bps (8,25 %)", () => {
  it("empate que baja al par: 200 × 8,25 % = 16,5 → 16", () => {
    expect(computeTax(200n, 825)).toBe(16n);
  });

  it("empate que sube al par: 600 × 8,25 % = 49,5 → 50", () => {
    expect(computeTax(600n, 825)).toBe(50n);
  });

  it("sin empate: por debajo y por encima de la mitad", () => {
    expect(computeTax(201n, 825)).toBe(17n); // 16,5825
    expect(computeTax(199n, 825)).toBe(16n); // 16,4175
  });

  it("neto grande (más allá de Number.MAX_SAFE_INTEGER), exacto", () => {
    // 49382715604938200 × 8,25 % = 4074074037407401,5 → ...401 es impar → sube a ...402
    expect(computeTax(49_382_715_604_938_200n, 825)).toBe(4_074_074_037_407_402n);
    // 49382715604938600 × 8,25 % = 4074074037407434,5 → ...434 ya es par → queda
    expect(computeTax(49_382_715_604_938_600n, 825)).toBe(4_074_074_037_407_434n);
    // sin empate
    expect(computeTax(123_456_789_012_345_678n, 825)).toBe(10_185_185_093_518_518n);
  });

  it("neto + impuesto = total con neto grande", () => {
    const net = 123_456_789_012_345_678n;
    const a = computeInvoiceAmounts({ netAmount: net, taxRateBps: 825, taxOverride: null, partnerId: "p", partnerShareBps: 3333 });
    expect(a.totalAmount).toBe(net + a.computedTax!);
    expect(a.ownAmount! + a.partnerAmount!).toBe(net);
  });
});

describe("invoice-math — bps inválidos", () => {
  it.each([2200.5, -1, 10_001, Number.NaN, Number.POSITIVE_INFINITY])("%s → InvalidBpsError, no un RangeError", (bps) => {
    expect(() => computeTax(100n, bps)).toThrow(InvalidBpsError);
    expect(() => partnerOf(100n, bps)).toThrow(InvalidBpsError);
  });

  it("los bordes 0 y 10000 valen", () => {
    expect(computeTax(100n, 0)).toBe(0n);
    expect(computeTax(100n, 10_000)).toBe(100n);
  });
});

describe("invoice-math — impuesto corregido a mano", () => {
  const base: TaxState = { netAmount: 100_000n, taxRateBps: 2200, taxOverride: null };

  it("total = neto + impuesto corregido, y se guarda que se corrigió", () => {
    const corrected = setTaxOverride(base, 22_001n);
    const a = computeInvoiceAmounts({ ...corrected, partnerId: null, partnerShareBps: null });
    expect(a.computedTax).toBe(22_000n);
    expect(a.taxAmount).toBe(22_001n);
    expect(a.taxOverridden).toBe(true);
    expect(a.totalAmount).toBe(122_001n);
  });

  it("un valor igual al calculado no es una corrección", () => {
    expect(setTaxOverride(base, 22_000n).taxOverride).toBeNull();
  });

  it("no admite un impuesto negativo", () => {
    expect(() => setTaxOverride(base, -1n)).toThrow(InvalidTaxOverrideError);
  });

  it("se resetea al cambiar el neto", () => {
    const corrected = setTaxOverride(base, 22_001n);
    const { state, overrideDropped } = applyTaxChange(corrected, { netAmount: 110_000n });
    expect(state.taxOverride).toBeNull();
    expect(overrideDropped).toBe(true);
  });

  it("se resetea al cambiar la tasa", () => {
    const corrected = setTaxOverride(base, 22_001n);
    const { state, overrideDropped } = applyTaxChange(corrected, { taxRateBps: 1000 });
    expect(state.taxOverride).toBeNull();
    expect(overrideDropped).toBe(true);
  });

  it("repetir el mismo neto y la misma tasa no la resetea", () => {
    const corrected = setTaxOverride(base, 22_001n);
    const { state, overrideDropped } = applyTaxChange(corrected, { netAmount: 100_000n, taxRateBps: 2200 });
    expect(state.taxOverride).toBe(22_001n);
    expect(overrideDropped).toBe(false);
  });

  it("cambiar el neto sin corrección no avisa nada", () => {
    expect(applyTaxChange(base, { netAmount: 5n }).overrideDropped).toBe(false);
  });
});

describe("invoice-math — parte del socio", () => {
  it("propio + socio = neto, exacto, para cualquier neto y porcentaje", () => {
    for (const net of [1n, 3n, 99n, 100_001n, 987_654_321n]) {
      for (const share of [1, 3333, 5000, 6667, 10_000]) {
        const a = computeInvoiceAmounts({ netAmount: net, taxRateBps: 0, taxOverride: null, partnerId: "p", partnerShareBps: share });
        expect(a.ownAmount! + a.partnerAmount!).toBe(net);
        expect(a.partnerAmount!).toBeGreaterThanOrEqual(0n);
        expect(a.ownAmount!).toBeGreaterThanOrEqual(0n);
      }
    }
  });

  it("C04 — partner_amount = 0 con un neto chico (1 × 0,01 %)", () => {
    expect(computePartnerAmount(1n, 1)).toBe(0n);
    const a = computeInvoiceAmounts({ netAmount: 1n, taxRateBps: 0, taxOverride: null, partnerId: "p", partnerShareBps: 1 });
    expect(a.partnerAmount).toBe(0n);
    expect(a.ownAmount).toBe(1n);
  });

  it("half-even en la parte del socio: 1 × 50 % = 0,5 → 0", () => {
    expect(computePartnerAmount(1n, 5000)).toBe(0n);
    expect(computePartnerAmount(3n, 5000)).toBe(2n);
  });

  it("sin socio la parte del socio es 0 y todo el neto es propio", () => {
    const a = computeInvoiceAmounts({ netAmount: 500n, taxRateBps: 0, taxOverride: null, partnerId: null, partnerShareBps: null });
    expect(a.partnerAmount).toBe(0n);
    expect(a.ownAmount).toBe(500n);
  });

  it("C04 — un borrador puede tener socio y no tener neto", () => {
    const a = computeInvoiceAmounts({ netAmount: null, taxRateBps: null, taxOverride: null, partnerId: "p", partnerShareBps: 5000 });
    expect(a.partnerAmount).toBeNull();
    expect(a.ownAmount).toBeNull();
    expect(hasMinimumForDraft({ number: "A-1", clientTagId: null, netAmount: null })).toBe(true);
  });
});

describe("invoice-math — borrador y emitida", () => {
  it("un borrador es válido con al menos uno de: número, cliente o neto", () => {
    expect(hasMinimumForDraft({ number: "A-1", clientTagId: null, netAmount: null })).toBe(true);
    expect(hasMinimumForDraft({ number: null, clientTagId: "t", netAmount: null })).toBe(true);
    expect(hasMinimumForDraft({ number: null, clientTagId: null, netAmount: 1n })).toBe(true);
    expect(hasMinimumForDraft({ number: null, clientTagId: null, netAmount: null })).toBe(false);
    expect(hasMinimumForDraft({ number: "   ", clientTagId: null, netAmount: 0n })).toBe(false);
  });

  it("completa → emitida; a la que le falta algo → borrador", () => {
    expect(deriveDraftOrIssued(complete)).toBe("issued");
    expect(deriveDraftOrIssued({ ...complete, number: null })).toBe("draft");
    expect(missingForIssue({ ...complete, clientTagId: null, netAmount: null })).toEqual(["client", "net"]);
  });

  it("una emitida que quedó sin cliente sigue emitida; un borrador sin cliente no se emite", () => {
    const noClient = { ...complete, clientTagId: null };
    expect(deriveDraftOrIssued(noClient, true)).toBe("issued");
    expect(deriveDraftOrIssued(noClient, false)).toBe("draft");
    // lo demás sí sigue siendo requisito
    expect(deriveDraftOrIssued({ ...noClient, number: null }, true)).toBe("draft");
  });

  it("con socio hace falta su porcentaje", () => {
    expect(missingForIssue({ ...complete, partnerId: "p", partnerShareBps: null })).toEqual(["partnerShare"]);
    expect(deriveDraftOrIssued({ ...complete, partnerId: "p", partnerShareBps: 5000 })).toBe("issued");
  });

  it("tasas a medida reutilizables: las usadas en facturas no borradas y que no son preset", () => {
    expect(
      customTaxRates([
        { taxRateBps: 2200, deletedAt: null },
        { taxRateBps: 750, deletedAt: null },
        { taxRateBps: 750, deletedAt: null },
        { taxRateBps: 1500, deletedAt: "2026-12-01T00:00:00.000Z" },
        { taxRateBps: 300, deletedAt: null },
        { taxRateBps: null, deletedAt: null },
      ])
    ).toEqual([300, 750]);
  });
});
