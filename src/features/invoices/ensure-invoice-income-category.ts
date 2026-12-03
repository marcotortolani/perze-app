import type { CategoryRow, HouseholdRow } from "@/lib/db/schema";
import { categoriesRepo } from "@/lib/repos/categories-repo";
import { buildNewCategoryInput, findExistingCategoryByName } from "@/features/capture/create-category";

// El hogar pudo crearla con otro idioma de la UI: se busca por los tres nombres para no duplicar.
// Constante a mano (no un import de `messages/*.json`, que arrastraría los tres catálogos enteros al
// bundle de Facturación); `ensure-invoice-income-category.test.ts` verifica que coincide con los JSON.
export const INVOICE_INCOME_CATEGORY_LABELS: readonly string[] = ["Facturación", "Invoicing", "Faturamento"];
const ALL_LABELS = INVOICE_INCOME_CATEGORY_LABELS;

/**
 * Categoría de ingreso "Facturación" (decisión de Marco, 2026-12-03): mismo patrón que
 * `ensureInterestCategory`. Se busca por nombre (sin acentos ni mayúsculas, en los tres idiomas) y,
 * si nunca existió, se crea al primer cobro con el nombre del idioma actual. No es un seed: quien no
 * usa Facturación no tiene por qué verla.
 */
export async function ensureInvoiceIncomeCategory(params: { household: HouseholdRow; userId: string; label: string }): Promise<CategoryRow> {
  const { household, userId, label } = params;
  const existing = await categoriesRepo.list(household.id);
  for (const candidate of [label, ...ALL_LABELS]) {
    const found = findExistingCategoryByName(candidate, existing, "income", (c) => c.name);
    if (found) return found;
  }
  return categoriesRepo.create(
    buildNewCategoryInput({ householdId: household.id, name: label, kind: "income", createdBy: userId, existing: existing.filter((c) => c.kind === "income"), icon: "receipt" })
  );
}
