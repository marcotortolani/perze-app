import type { CategoryRow, HouseholdRow } from "@/lib/db/schema";
import { categoriesRepo } from "@/lib/repos/categories-repo";
import { buildNewCategoryInput, findExistingCategoryByName } from "@/features/capture/create-category";
// El household pudo crearla en otro idioma de la UI: se busca por los tres
// nombres localizados para no duplicar "Intereses" / "Interest" / "Juros".
// #075: constante a mano, no un import de `messages/*.json` (arrastraba los tres
// catálogos enteros, ~100 KB gz, al chunk de Deudas). `interest-category.test.ts`
// verifica que coincide con los JSON.
export const INTEREST_CATEGORY_LABELS: readonly string[] = ["Intereses", "Interest", "Juros"];
const ALL_LABELS = INTEREST_CATEGORY_LABELS;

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
