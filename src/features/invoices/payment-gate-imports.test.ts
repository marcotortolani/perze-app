import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");
const staticInvoiceImport = /^import\b[^;]*from\s+["']@\/features\/invoices\//m;

// C16 — con el módulo apagado no llega código de facturación a Cuentas ni a Deudas: el módulo neutral
// (`pay-debt.ts`) no importa de `features/invoices`, y el detalle de cuenta solo lo carga con `dynamic()`.
describe("el pago de pasivos respeta el gate del módulo", () => {
  it("payLiabilityAccount vive en el módulo de deudas, sin importar de features/invoices", () => {
    expect(read("src/features/debts/pay-debt.ts")).toMatch(/export async function payLiabilityAccount/);
    expect(staticInvoiceImport.test(read("src/features/debts/pay-debt.ts"))).toBe(false);
    expect(staticInvoiceImport.test(read("src/features/debts/PayDebtSheet.tsx"))).toBe(false);
  });

  it("el detalle de cuenta carga el historial y el botón Pagar solo con dynamic()", () => {
    const source = read("src/app/(app)/accounts/AccountDetailContent.tsx");
    expect(staticInvoiceImport.test(source)).toBe(false);
    expect(source).toMatch(/dynamic\(\(\) => import\("@\/features\/invoices\/PayableHistory"\)/);
    expect(source).toMatch(/dynamic\(\(\) => import\("@\/features\/invoices\/PayLiabilityButton"\)/);
    expect(source).toMatch(/enabledModules\.includes\("invoicing"\)/);
  });

  // #113 — la agrupación de cobros en las listas y su desglose viven en movimientos y no arrastran código de facturación.
  it("la agrupación de cobros y su desglose no importan de features/invoices", () => {
    expect(staticInvoiceImport.test(read("src/features/movements/invoice-collection-rows.ts"))).toBe(false);
    expect(staticInvoiceImport.test(read("src/features/movements/CollectionBreakdown.tsx"))).toBe(false);
    expect(staticInvoiceImport.test(read("src/features/movements/CollectionRow.tsx"))).toBe(false);
  });
});
