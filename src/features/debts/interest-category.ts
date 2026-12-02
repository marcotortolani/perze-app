import type { CategoryRow, HouseholdRow } from "@/lib/db/schema";
import { categoriesRepo } from "@/lib/repos/categories-repo";
import { buildNewCategoryInput, findExistingCategoryByName } from "@/features/capture/create-category";
import es from "../../../messages/es.json";
import en from "../../../messages/en.json";
import pt from "../../../messages/pt.json";

// El household pudo crearla en otro idioma de la UI: se busca por los tres
// nombres localizados para no duplicar "Intereses" / "Interest" / "Juros".
const ALL_LABELS: readonly string[] = [es, en, pt].map((m) => m.debtPayment.interestCategoryName);

/**
 * Categoría de gasto "Intereses": se busca por nombre (sin acentos ni
 * mayúsculas, en cualquiera de los tres idiomas) y, si el usuario nunca la
 * tuvo, se crea al primer uso con el nombre del idioma actual. No es un
 * seed: crearla en el onboarding sumaría una categoría que quien no tiene
 * deudas jamás va a usar.
 */
export async function ensureInterestCategory(params: { household: HouseholdRow; userId: string; label: string }): Promise<CategoryRow> {
  const { household, userId, label } = params;
  const existing = await categoriesRepo.list(household.id);
  for (const candidate of [label, ...ALL_LABELS]) {
    const found = findExistingCategoryByName(candidate, existing, "expense", (c) => c.name);
    if (found) return found;
  }
  return categoriesRepo.create(buildNewCategoryInput({ householdId: household.id, name: label, kind: "expense", createdBy: userId, existing: existing.filter((c) => c.kind === "expense"), icon: "percent" }));
}
