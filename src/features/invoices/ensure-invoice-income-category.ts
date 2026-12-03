import type { CategoryRow, HouseholdRow } from "@/lib/db/schema";
import { categoriesRepo } from "@/lib/repos/categories-repo";
import { buildNewCategoryInput, findExistingCategoryByName } from "@/features/capture/create-category";
import es from "../../../messages/es.json";
import en from "../../../messages/en.json";
import pt from "../../../messages/pt.json";

// El hogar pudo crearla con otro idioma de la UI: se busca por los tres nombres para no duplicar
// "Facturación" / "Invoicing" / "Faturamento".
const ALL_LABELS: readonly string[] = [es, en, pt].map((m) => m.invoicing.incomeCategoryName);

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
