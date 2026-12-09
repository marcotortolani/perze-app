import { describe, expect, it } from "vitest";
import { dayNetSummary } from "@/lib/fx/row-rate";
import { collapseInvoiceCollections, collectionAccountOf, collectionBreakdown, collectionTitle, type TxLike } from "./invoice-collection-rows";

function leg(overrides: Partial<TxLike> & { id: string }): TxLike {
  return {
    kind: "income",
    amount: 0n,
    accountId: "bank",
    counterAccountId: null,
    counterAmount: null,
    currencyCode: "UYU",
    counterCurrencyCode: null,
    amountBase: 0n,
    fxRate: 1n,
    invoiceId: "inv-1",
    invoiceLeg: "own",
    categoryId: "cat-billing",
    note: "Factura 0039",
    syncState: "ok",
    deletedAt: null,
    ...overrides,
  };
}
const own = (o: Partial<TxLike> = {}) => leg({ id: "own", amount: 82_150n, amountBase: 82_150n, ...o });
const tax = (o: Partial<TxLike> = {}) => leg({ id: "tax", kind: "transfer", accountId: "tax-acc", counterAccountId: "bank", amount: 22_000n, counterAmount: 22_000n, counterCurrencyCode: "UYU", amountBase: 22_000n, invoiceLeg: "tax", categoryId: null, ...o });
const partner = (o: Partial<TxLike> = {}) => leg({ id: "partner", kind: "transfer", accountId: "partner-acc", counterAccountId: "bank", amount: 35_850n, counterAmount: 35_850n, counterCurrencyCode: "UYU", amountBase: 35_850n, invoiceLeg: "partner", categoryId: null, ...o });
const plain = (id: string) => leg({ id, kind: "expense", invoiceId: null, invoiceLeg: null, amount: 100n });

describe("collapseInvoiceCollections", () => {
  it("collapses own + tax + partner into one row with the total that entered the account", () => {
    const all = [tax(), plain("x"), partner(), own()];
    const out = collapseInvoiceCollections(all, all);
    expect(out).toHaveLength(2);
    const group = out[0];
    expect(group?.type).toBe("collection");
    if (group?.type !== "collection") throw new Error("expected collection");
    expect(group.total).toBe(140_000n);
    expect(group.totalBase).toBe(140_000n);
    expect(group.anchor.id).toBe("own");
    expect(group.legs.map((l) => l.id)).toEqual(["own", "tax", "partner"]);
    expect(group.key).toBe("collection:inv-1:bank");
    expect(group.categoryId).toBe("cat-billing");
    expect(out[1]).toEqual({ type: "tx", tx: all[1] });
  });

  it("keeps the position of the first leg and the incoming order", () => {
    const all = [plain("a"), own(), plain("b"), tax(), plain("c")];
    const ids = collapseInvoiceCollections(all, all).map((i) => (i.type === "tx" ? i.tx.id : i.key));
    expect(ids).toEqual(["a", "collection:inv-1:bank", "b", "c"]);
  });

  it("handles a tax-exempt invoice (own + partner)", () => {
    const all = [own({ amount: 100_000n }), partner({ amount: 40_000n, counterAmount: 40_000n })];
    const [item] = collapseInvoiceCollections(all, all);
    expect(item?.type === "collection" && item.total).toBe(140_000n);
  });

  it("uses the first leg as anchor when there is no own leg (partner 100%)", () => {
    const all = [partner(), tax()];
    const [item] = collapseInvoiceCollections(all, all);
    expect(item?.type === "collection" && item.anchor.id).toBe("tax");
  });

  it("leaves a single-leg collection loose", () => {
    const all = [tax()];
    expect(collapseInvoiceCollections(all, all)).toEqual([{ type: "tx", tx: all[0] }]);
  });

  it("never shows a partial total: a filter that hides part of the collection leaves the legs loose", () => {
    const all = [own(), tax(), partner()];
    const onlyOwn = collapseInvoiceCollections([all[0] as TxLike], all);
    expect(onlyOwn).toEqual([{ type: "tx", tx: all[0] }]);
    const onlyLiabilities = collapseInvoiceCollections([all[1] as TxLike, all[2] as TxLike], all);
    expect(onlyLiabilities.every((i) => i.type === "tx")).toBe(true);
  });

  it("ignores soft-deleted legs in the completeness check (missing leg)", () => {
    const deleted = partner({ deletedAt: "2026-12-01T00:00:00.000Z" });
    const visible = [own(), tax()];
    const out = collapseInvoiceCollections(visible, [...visible, deleted]);
    expect(out).toHaveLength(1);
    expect(out[0]?.type).toBe("collection");
  });

  it("groups a duplicated leg and counts what really entered", () => {
    const all = [own(), own({ id: "own-2", amount: 10n, amountBase: 10n }), tax()];
    const [item] = collapseInvoiceCollections(all, all);
    expect(item?.type === "collection" && item.total).toBe(82_150n + 10n + 22_000n);
  });

  it("separates collections of different invoices and of different collection accounts", () => {
    const all = [own(), tax(), own({ id: "o2", invoiceId: "inv-2", accountId: "bank2" }), tax({ id: "t2", invoiceId: "inv-2", counterAccountId: "bank2" })];
    const out = collapseInvoiceCollections(all, all);
    expect(out.map((i) => (i.type === "collection" ? i.key : "tx"))).toEqual(["collection:inv-1:bank", "collection:inv-2:bank2"]);
  });

  it("does not collapse legs in different currencies", () => {
    const all = [own(), tax({ counterCurrencyCode: "USD" })];
    expect(collapseInvoiceCollections(all, all).every((i) => i.type === "tx")).toBe(true);
  });

  it("totalBase is null (never 0) and needsFx is true when a leg has no base amount", () => {
    const all = [own({ amountBase: null, fxRate: null }), tax()];
    const [item] = collapseInvoiceCollections(all, all);
    if (item?.type !== "collection") throw new Error("expected collection");
    expect(item.totalBase).toBeNull();
    expect(item.needsFx).toBe(true);
    expect(item.total).toBe(104_150n);
  });

  it("is not needsFx when every leg is resolved", () => {
    const all = [own(), tax()];
    const [item] = collapseInvoiceCollections(all, all);
    expect(item?.type === "collection" && item.needsFx).toBe(false);
  });

  it("takes the worst sync state of the legs", () => {
    const rejected = [own(), tax({ syncState: "rejected" })];
    expect(collapseInvoiceCollections(rejected, rejected)[0]).toMatchObject({ syncState: "rejected" });
    const conflict = [own({ syncState: "conflict" }), tax({ syncState: "rejected" })];
    expect(collapseInvoiceCollections(conflict, conflict)[0]).toMatchObject({ syncState: "conflict" });
    const ok = [own(), tax()];
    expect(collapseInvoiceCollections(ok, ok)[0]).toMatchObject({ syncState: "ok" });
  });

  it("applies the same rule to the account history (visible = all)", () => {
    const history = [own(), tax(), partner(), plain("p")];
    expect(collapseInvoiceCollections(history, history)).toHaveLength(2);
  });
});

describe("collectionAccountOf", () => {
  it("is the account of the own leg and the counter account of tax/partner", () => {
    expect(collectionAccountOf(own())).toBe("bank");
    expect(collectionAccountOf(tax())).toBe("bank");
    expect(collectionAccountOf(plain("x"))).toBeNull();
  });
});

describe("collectionBreakdown", () => {
  it("splits the total into own part, tax and partner", () => {
    expect(collectionBreakdown([partner(), own(), tax()])).toEqual({
      accountId: "bank",
      currencyCode: "UYU",
      total: 140_000n,
      own: 82_150n,
      tax: { accountId: "tax-acc", amount: 22_000n },
      partner: { accountId: "partner-acc", amount: 35_850n },
    });
  });

  it("omits the lines that are zero or missing", () => {
    expect(collectionBreakdown([own(), tax()])).toMatchObject({ partner: null, tax: { amount: 22_000n } });
    expect(collectionBreakdown([tax(), partner()])).toMatchObject({ own: 0n, total: 57_850n });
    expect(collectionBreakdown([])).toBeNull();
  });
});

describe("collectionTitle", () => {
  it("is 'note · client' when there is a client", () => {
    expect(collectionTitle("Factura 0039", "Empresa Ejemplo", "Factura")).toBe("Factura 0039 · Empresa Ejemplo");
  });
  it("is the note alone without client", () => {
    expect(collectionTitle(" Factura 0038 ", undefined, "Factura")).toBe("Factura 0038");
  });
  it("falls back to the bare label without note", () => {
    expect(collectionTitle(null, undefined, "Factura")).toBe("Factura");
    expect(collectionTitle("  ", "Cliente", "Factura")).toBe("Factura · Cliente");
  });
});

describe("own part of a collection (#122)", () => {
  it("exposes the own leg amount, separate from the total", () => {
    const all = [own(), tax(), partner()];
    const [item] = collapseInvoiceCollections(all, all);
    if (item?.type !== "collection") throw new Error("expected collection");
    expect(item.own).toBe(82_150n);
    expect(item.ownBase).toBe(82_150n);
    expect(item.ownNeedsFx).toBe(false);
    expect(item.total).toBe(140_000n);
  });

  it("is 0n (neutral) when the collection has no own leg", () => {
    const all = [partner(), tax()];
    const [item] = collapseInvoiceCollections(all, all);
    if (item?.type !== "collection") throw new Error("expected collection");
    expect(item.own).toBe(0n);
    expect(item.ownBase).toBe(0n);
    expect(item.ownNeedsFx).toBe(false);
  });

  it("flags only the own leg missing a rate; a tax leg without base does not affect it", () => {
    const noOwnRate = [own({ amountBase: null, fxRate: null }), tax()];
    const [a] = collapseInvoiceCollections(noOwnRate, noOwnRate);
    if (a?.type !== "collection") throw new Error("expected collection");
    expect(a.ownNeedsFx).toBe(true);
    expect(a.ownBase).toBeNull();
    const noTaxRate = [own(), tax({ amountBase: null, fxRate: null })];
    const [b] = collapseInvoiceCollections(noTaxRate, noTaxRate);
    if (b?.type !== "collection") throw new Error("expected collection");
    expect(b.ownNeedsFx).toBe(false);
    expect(b.ownBase).toBe(82_150n);
  });

  it("the sum of the 'own' rows of a day equals the day total", () => {
    const second = [
      own({ id: "o2", invoiceId: "inv-2", amount: 50_000n, amountBase: 50_000n }),
      partner({ id: "p2", invoiceId: "inv-2", amount: 20_000n, counterAmount: 20_000n }),
    ];
    const day = [own(), tax(), partner(), ...second, { ...plain("e1"), amount: 1_000n, amountBase: 1_000n }];
    const rows = collapseInvoiceCollections(day, day);
    let sum = 0n;
    for (const row of rows) {
      if (row.type === "collection") sum += row.ownBase ?? 0n;
      else sum += row.tx.kind === "expense" ? -(row.tx.amountBase ?? 0n) : (row.tx.amountBase ?? 0n);
    }
    expect(sum).toBe(dayNetSummary(day.map((tx) => ({ ...tx, originalAmount: null, originalCurrency: null, originalRate: null }))).total);
    expect(sum).toBe(82_150n + 50_000n - 1_000n);
  });
});
