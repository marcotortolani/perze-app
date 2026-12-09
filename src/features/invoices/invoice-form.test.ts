import { describe, expect, it } from "vitest";
import {
  defaultCollectionAccountId,
  resolveAccountId,
  eligibleCollectionAccounts,
  emptyFormState,
  findDuplicateInvoice,
  formAmounts,
  formStateFromInvoice,
  submitPlan,
  summaryStatus,
  toInvoiceInput,
  withCurrency,
  accountsInCurrency,
  accountMatchesCurrency,
  convertMinorUnits,
  resolveFormCurrency,
  resolveAccountForCurrency,
  withCalculatedTax,
  withPartner,
  withShared,
  withTaxInputs,
  withTaxOverride,
} from "./invoice-form";
import type { InvoiceRow } from "@/lib/db/schema";

const base = emptyFormState({ issuedOn: "2026-12-03", accountId: "acc-1" });

function invoice(patch: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id: "inv-1",
    householdId: "h1",
    status: "issued",
    number: "0044",
    clientTagId: "tag-a",
    issuedOn: "2026-12-01",
    accountId: "acc-1",
    currencyCode: "UYU",
    netAmount: 8333300n,
    taxRateBps: 2200,
    taxAmount: 1833400n,
    taxOverridden: true,
    totalAmount: 10166700n,
    partnerId: "p1",
    partnerShareBps: 5000,
    partnerAmount: 4166650n,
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

describe("submitPlan — validación de borrador", () => {
  it("sin número, cliente ni neto no hay nada que guardar", () => {
    expect(submitPlan(base)).toEqual({ kind: "blocked" });
    expect(submitPlan({ ...base, number: "   " })).toEqual({ kind: "blocked" });
    expect(submitPlan({ ...base, netAmount: 0n })).toEqual({ kind: "blocked" });
  });

  it("con uno solo de número, cliente o neto se guarda como borrador y dice qué falta", () => {
    const onlyNet = submitPlan({ ...base, netAmount: 3000000n });
    expect(onlyNet).toEqual({ kind: "draft", missing: ["number", "client"] });
    expect(submitPlan({ ...base, number: "0045" })).toMatchObject({ kind: "draft" });
    expect(submitPlan({ ...base, clientTagId: "tag-a" })).toMatchObject({ kind: "draft" });
  });

  it("completa se emite; sin cuenta compartida (accountId nulo) sigue borrador", () => {
    const full = { ...base, number: "0045", clientTagId: "tag-a", netAmount: 3000000n };
    expect(submitPlan(full)).toEqual({ kind: "issued" });
    expect(submitPlan({ ...full, accountId: null })).toEqual({ kind: "draft", missing: ["account"] });
  });

  it("una emitida que perdió su cliente sigue emitida", () => {
    const state = { ...formStateFromInvoice(invoice()), clientTagId: null };
    expect(submitPlan(state, true)).toEqual({ kind: "issued" });
    expect(submitPlan(state, false)).toEqual({ kind: "draft", missing: ["client"] });
  });

  it("con socio sin elegir, el input va sin socio ni porcentaje", () => {
    const input = toInvoiceInput({ ...base, shared: true, partnerId: null, partnerShareBps: 5000 });
    expect(input.partnerId).toBeNull();
    expect(input.partnerShareBps).toBeNull();
  });
});

describe("impuesto corregido", () => {
  const withNet = withTaxInputs(base, { netAmount: 8333300n });

  it("calcula en vivo: 22 % de 83.333 es 18.333 y el total lo suma", () => {
    const amounts = formAmounts(withNet);
    expect(amounts.taxAmount).toBe(1833326n);
    expect(amounts.totalAmount).toBe(10166626n);
    expect(amounts.taxOverridden).toBe(false);
  });

  it("corregir marca el impuesto y recalcula el total con el corregido", () => {
    const corrected = withTaxOverride(withNet, 1833400n);
    expect(formAmounts(corrected)).toMatchObject({ taxAmount: 1833400n, taxOverridden: true, totalAmount: 10166700n });
  });

  it("un monto igual al calculado no cuenta como corrección", () => {
    expect(withTaxOverride(withNet, 1833326n).taxOverride).toBeNull();
  });

  it("cambiar el neto o la tasa con el impuesto corregido lo descarta y avisa", () => {
    const corrected = withTaxOverride(withNet, 1833400n);
    const afterNet = withTaxInputs(corrected, { netAmount: 8335100n });
    expect(afterNet.taxOverride).toBeNull();
    expect(afterNet.taxRecalculated).toBe(true);
    const afterRate = withTaxInputs(corrected, { taxRateBps: 1000 });
    expect(afterRate.taxOverride).toBeNull();
    expect(afterRate.taxRecalculated).toBe(true);
  });

  it("sin corrección, cambiar el neto no avisa nada", () => {
    expect(withTaxInputs(withNet, { netAmount: 100n }).taxRecalculated).toBe(false);
  });

  it("repetir el mismo neto no descarta la corrección", () => {
    const corrected = withTaxOverride(withNet, 1833400n);
    expect(withTaxInputs(corrected, { netAmount: 8333300n }).taxOverride).toBe(1833400n);
  });

  it("'Volver al calculado' limpia la corrección y el aviso", () => {
    const dropped = withTaxInputs(withTaxOverride(withNet, 1833400n), { netAmount: 1n });
    const back = withCalculatedTax(dropped);
    expect(back.taxOverride).toBeNull();
    expect(back.taxRecalculated).toBe(false);
  });

  it("al editar, el impuesto corregido de la factura se conserva", () => {
    const state = formStateFromInvoice(invoice());
    expect(state.taxOverride).toBe(1833400n);
    expect(formAmounts(state).taxOverridden).toBe(true);
  });
});

describe("socio", () => {
  it("el primer socio elegido aporta su porcentaje por defecto (50 %)", () => {
    const state = withPartner(withShared(base, true), { id: "p1", defaultShareBps: 5000 });
    expect(state).toMatchObject({ shared: true, partnerId: "p1", partnerShareBps: 5000 });
  });

  it("un porcentaje ya editado no lo pisa el cambio de socio", () => {
    const edited = { ...withPartner(base, { id: "p1", defaultShareBps: 5000 }), partnerShareBps: 2500 };
    expect(withPartner(edited, { id: "p2", defaultShareBps: 5000 }).partnerShareBps).toBe(2500);
  });

  it("'Solo mía' borra al socio y su porcentaje", () => {
    const state = withShared(withPartner(base, { id: "p1", defaultShareBps: 5000 }), false);
    expect(state).toMatchObject({ shared: false, partnerId: null, partnerShareBps: null });
  });

  it("half-even: 50 % de 83.333 deja 41.666 al socio y 41.667 a vos", () => {
    const state = withPartner(withTaxInputs(base, { netAmount: 8333300n }), { id: "p1", defaultShareBps: 5000 });
    const amounts = formAmounts(state);
    expect(amounts.partnerAmount).toBe(4166650n);
    expect((amounts.partnerAmount ?? 0n) + (amounts.ownAmount ?? 0n)).toBe(8333300n);
  });
});

describe("findDuplicateInvoice — aviso de número y cliente", () => {
  const existing = [
    { id: "a", number: "0044", clientTagId: "tag-a", deletedAt: null },
    { id: "b", number: "0045", clientTagId: "tag-b", deletedAt: null },
    { id: "c", number: "0046", clientTagId: "tag-a", deletedAt: "2026-12-02T00:00:00.000Z" },
  ];

  it("mismo número y mismo cliente: avisa", () => {
    expect(findDuplicateInvoice(existing, { number: "0044", clientTagId: "tag-a" })?.id).toBe("a");
  });

  it("mismo número con otro cliente no es duplicado", () => {
    expect(findDuplicateInvoice(existing, { number: "0044", clientTagId: "tag-b" })).toBeNull();
  });

  it("no se compara contra sí misma al editar", () => {
    expect(findDuplicateInvoice(existing, { number: "0044", clientTagId: "tag-a", excludeId: "a" })).toBeNull();
  });

  it("ignora las borradas y no distingue mayúsculas ni espacios", () => {
    expect(findDuplicateInvoice(existing, { number: "0046", clientTagId: "tag-a" })).toBeNull();
    expect(findDuplicateInvoice([{ id: "x", number: "A-1", clientTagId: "t", deletedAt: null }], { number: " a-1 ", clientTagId: "t" })?.id).toBe("x");
  });

  it("sin número o sin cliente no hay con qué comparar", () => {
    expect(findDuplicateInvoice(existing, { number: "", clientTagId: "tag-a" })).toBeNull();
    expect(findDuplicateInvoice(existing, { number: "0044", clientTagId: null })).toBeNull();
  });
});

describe("cuenta de cobro", () => {
  const acc = (id: string, patch: Record<string, unknown> = {}) => ({ id, currencyCode: "UYU", visibility: "household" as const, deletedAt: null, archivedAt: null, kind: "checking" as const, ...patch });

  it("solo ofrece cuentas compartidas, vivas, no archivadas y que no sean un pasivo", () => {
    const all = [
      acc("ok"),
      acc("private", { visibility: "private" }),
      acc("custom", { visibility: "custom" }),
      acc("archived", { archivedAt: "2026-12-01T00:00:00.000Z" }),
      acc("deleted", { deletedAt: "2026-12-01T00:00:00.000Z" }),
      acc("payable", { kind: "payable" }),
    ];
    expect(eligibleCollectionAccounts(all).map((a) => a.id)).toEqual(["ok"]);
  });

  it("al editar se conserva la cuenta archivada que la factura ya usa", () => {
    const all = [acc("ok"), acc("old", { archivedAt: "2026-12-01T00:00:00.000Z" })];
    expect(eligibleCollectionAccounts(all, "old").map((a) => a.id)).toEqual(["ok", "old"]);
  });

  it("viene elegida la única cuenta; con varias, la primera en moneda base; si no, ninguna", () => {
    expect(defaultCollectionAccountId([acc("a")], "USD")).toBe("a");
    expect(defaultCollectionAccountId([acc("a", { currencyCode: "USD" }), acc("b")], "UYU")).toBe("b");
    expect(defaultCollectionAccountId([acc("a", { currencyCode: "USD" }), acc("b", { currencyCode: "EUR" })], "UYU")).toBeNull();
    expect(defaultCollectionAccountId([], "UYU")).toBeNull();
  });

  it("cambiar de moneda con los mismos decimales conserva el neto y el impuesto corregido", () => {
    const state = withTaxOverride(withTaxInputs(base, { netAmount: 8333300n }), 1833400n);
    expect(withCurrency(state, "USD", "UYU", undefined)).toMatchObject({ currencyCode: "USD", netAmount: 8333300n, taxOverride: 1833400n });
  });

  it("con otros decimales el neto se reinterpreta half-even y el impuesto corregido se descarta", () => {
    const state = withTaxOverride(withTaxInputs(base, { netAmount: 1250n }), 300n);
    expect(withCurrency(state, "JPY", "USD", undefined)).toMatchObject({ currencyCode: "JPY", netAmount: 12n, taxOverride: null, taxRecalculated: true });
    expect(withCurrency(withTaxInputs(base, { netAmount: 1350n }), "JPY", "USD", undefined).netAmount).toBe(14n);
    expect(withCurrency(withTaxInputs(base, { netAmount: 12n }), "USD", "JPY", undefined).netAmount).toBe(1200n);
    expect(withCurrency(withTaxInputs(base, { netAmount: 4n }), "JPY", "USD", undefined).netAmount).toBeNull();
  });

  it("convertMinorUnits no pasa por float", () => {
    expect(convertMinorUnits(123456789012345678n, "USD", "JPY")).toBe(1234567890123457n);
    expect(convertMinorUnits(5n, "JPY", "USD")).toBe(500n);
  });

  it("al cambiar de moneda se limpia la cuenta que no coincide", () => {
    expect(withCurrency(base, "USD", "UYU", "UYU").accountId).toBeNull();
    expect(withCurrency(base, "USD", "UYU", "USD").accountId).toBe("acc-1");
  });

  it("la lista de cuentas se filtra por la moneda de la factura", () => {
    const all = [acc("a", { currencyCode: "UYU" }), acc("b", { currencyCode: "USD" })];
    expect(accountsInCurrency(all, "USD").map((a) => a.id)).toEqual(["b"]);
    expect(accountsInCurrency(all, "EUR")).toEqual([]);
  });

  it("validación: cuenta y factura en la misma moneda", () => {
    expect(accountMatchesCurrency({ currencyCode: "USD" }, "USD")).toBe(true);
    expect(accountMatchesCurrency({ currencyCode: "UYU" }, "USD")).toBe(false);
  });

  it("moneda por defecto: la elegida, la de la cuenta elegida, la de la sugerida o la base", () => {
    const all = [acc("a", { currencyCode: "USD" }), acc("b", { currencyCode: "EUR" })];
    expect(resolveFormCurrency({ currencyCode: "EUR", accountId: "a" }, all, "UYU")).toBe("EUR");
    expect(resolveFormCurrency({ currencyCode: null, accountId: "a" }, all, "UYU")).toBe("USD");
    expect(resolveFormCurrency({ currencyCode: null, accountId: null }, [acc("a", { currencyCode: "USD" })], "UYU")).toBe("USD");
    expect(resolveFormCurrency({ currencyCode: null, accountId: null }, all, "UYU")).toBe("UYU");
    expect(resolveFormCurrency({ currencyCode: null, accountId: null }, [], "UYU")).toBe("UYU");
  });

  it("la cuenta elegida de otra moneda se descarta y se sugiere entre las de la moneda", () => {
    const all = [acc("a", { currencyCode: "UYU" }), acc("b", { currencyCode: "USD" })];
    expect(resolveAccountForCurrency("a", all, "USD", "UYU")).toBe("b");
    expect(resolveAccountForCurrency("a", all, "UYU", "UYU")).toBe("a");
    expect(resolveAccountForCurrency("a", all, "EUR", "UYU")).toBeNull();
  });

  it("la cuenta sugerida aparece cuando cargan las cuentas, y una elegida a mano no se pisa", () => {
    // Al montar todavía no hay cuentas...
    expect(resolveAccountId(null, [], "UYU")).toBeNull();
    // ...y al cargar, el mismo render ya trae la sugerida.
    expect(resolveAccountId(null, [acc("a")], "UYU")).toBe("a");
    expect(resolveAccountId("b", [acc("a")], "UYU")).toBe("b");
  });
});

describe("summaryStatus", () => {
  it("una factura cobrada nunca se muestra como borrador, aunque el plan diga draft", () => {
    expect(summaryStatus("collected", { kind: "draft", missing: ["client"] })).toBe("collected");
    expect(summaryStatus("collected", { kind: "blocked" })).toBe("collected");
  });

  it("el resto sigue el plan de guardado", () => {
    expect(summaryStatus(undefined, { kind: "issued" })).toBe("issued");
    expect(summaryStatus("issued", { kind: "issued" })).toBe("issued");
    expect(summaryStatus("draft", { kind: "draft", missing: [] })).toBe("draft");
    expect(summaryStatus(undefined, { kind: "blocked" })).toBe("draft");
  });
});
