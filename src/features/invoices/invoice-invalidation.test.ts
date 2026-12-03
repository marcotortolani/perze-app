import { describe, expect, it } from "vitest";
import { accountsKey } from "@/hooks/use-accounts";
import { categoriesKey } from "@/hooks/use-categories";
import { invoiceInvalidationKeys } from "./invoice-invalidation";

describe("invoiceInvalidationKeys", () => {
  const keys = invoiceInvalidationKeys("hh-1");
  const has = (k: readonly unknown[]) => keys.some((x) => JSON.stringify(x) === JSON.stringify(k));

  it("cobrar, deshacer y anular invalidan facturas, movimientos, cuentas/saldos y pasivos", () => {
    expect(has(["invoices", "hh-1"])).toBe(true);
    expect(has(["invoice"])).toBe(true);
    expect(has(["transactions", "hh-1"])).toBe(true);
    expect(has(["transaction"])).toBe(true);
    // Los pasivos de Facturación son cuentas `payable`: salen de la misma query que los saldos.
    expect(has(["accounts", "hh-1"])).toBe(true);
    expect(has(["account"])).toBe(true);
  });

  it("incluye patas, chequeo de patas y estado de sync", () => {
    for (const k of [["invoice-legs"], ["invoice-legs-check"], ["invoice-sync"], ["invoice-sync-map"]]) expect(has(k)).toBe(true);
  });

  it("incluye etiquetas de movimiento y categorías, con las mismas keys que usan los hooks", () => {
    expect(has(["transaction-tags"])).toBe(true);
    expect(has(categoriesKey("hh-1"))).toBe(true);
    expect(has(accountsKey("hh-1"))).toBe(true);
  });

  it("las keys del hogar llevan el id del hogar: no invalidan el de otro", () => {
    expect(invoiceInvalidationKeys("hh-2").some((k) => JSON.stringify(k).includes("hh-1"))).toBe(false);
  });
});
