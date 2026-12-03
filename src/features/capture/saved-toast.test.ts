import { describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { buildSavedToast, type SavedToastKey } from "./saved-toast";

// `t` falso: devuelve la clave y los valores interpolados, para verificar
// qué clave se elige y con qué datos sin depender de los mensajes reales.
const t = (key: SavedToastKey, values?: Record<string, string>) => (values ? `${key}|${Object.entries(values).map(([k, v]) => `${k}=${v}`).join(",")}` : key);

const base = { numberLocale: "es-UY" as const, pendingFx: false, offline: false, categoryName: null, counterAccountName: null, t };

describe("buildSavedToast", () => {
  it("gasto con categoría: resumen con monto y categoría, sin descripción", () => {
    const r = buildSavedToast({ ...base, kind: "expense", amount: money(125000n, "UYU"), categoryName: "Comida" });
    expect(r.title).toBe("capture.savedSummary.expense|amount=$U 1.250,00,category=Comida");
    expect(r.description).toBeUndefined();
  });

  it("ingreso con categoría", () => {
    const r = buildSavedToast({ ...base, kind: "income", amount: money(5000000n, "UYU"), categoryName: "Sueldo" });
    expect(r.title).toBe("capture.savedSummary.income|amount=$U 50.000,00,category=Sueldo");
  });

  it("monto chico (<1000) se muestra completo, en la moneda del movimiento", () => {
    const r = buildSavedToast({ ...base, kind: "expense", amount: money(4550n, "USD"), categoryName: "Café" });
    expect(r.title).toContain("amount=US$ 45,50");
  });

  it("gasto sin categoría usa la variante sin categoría", () => {
    const r = buildSavedToast({ ...base, kind: "expense", amount: money(1000n, "UYU") });
    expect(r.title).toBe("capture.savedSummary.expenseNoCategory|amount=$U 10,00");
  });

  it("ingreso sin categoría usa la variante sin categoría", () => {
    const r = buildSavedToast({ ...base, kind: "income", amount: money(1000n, "UYU") });
    expect(r.title).toBe("capture.savedSummary.incomeNoCategory|amount=$U 10,00");
  });

  it("transferencia: muestra la cuenta destino", () => {
    const r = buildSavedToast({ ...base, kind: "transfer", amount: money(200000n, "UYU"), counterAccountName: "Ahorro" });
    expect(r.title).toBe("capture.savedSummary.transfer|amount=$U 2.000,00,account=Ahorro");
  });

  it("transferencia sin cuenta destino cae a la variante sin destino", () => {
    const r = buildSavedToast({ ...base, kind: "transfer", amount: money(200000n, "UYU") });
    expect(r.title).toBe("capture.savedSummary.transferNoAccount|amount=$U 2.000,00");
  });

  it("pendingFx: el resumen es el título y el aviso de cotización la descripción", () => {
    const r = buildSavedToast({ ...base, kind: "expense", amount: money(1000n, "UYU"), categoryName: "Comida", pendingFx: true });
    expect(r.title).toContain("capture.savedSummary.expense");
    expect(r.description).toBe("capture.savedPendingFx");
  });

  it("offline: el aviso offline va de descripción", () => {
    const r = buildSavedToast({ ...base, kind: "expense", amount: money(1000n, "UYU"), categoryName: "Comida", offline: true });
    expect(r.description).toBe("capture.savedOffline");
  });

  it("pendingFx gana sobre offline (mismo criterio que antes)", () => {
    const r = buildSavedToast({ ...base, kind: "income", amount: money(1000n, "UYU"), pendingFx: true, offline: true });
    expect(r.description).toBe("capture.savedPendingFx");
  });
});
