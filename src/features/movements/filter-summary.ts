import type { AccountRow, CategoryRow } from "@/lib/db/schema";
import { groupAccountsByCurrency, summarizeCategorySelection } from "./group-filter-options";

/**
 * Lo que dice la fila de un filtro de selección múltiple (#124), sin texto: la UI le pone las palabras
 * (i18n). `none` = sin filtro ("Todas"); `group` = un grupo completo ("Comida · todas"); `single` = un
 * solo elemento ("Super"); `count` = varios ("3 categorías").
 */
export type FilterSummary = { kind: "none" } | { kind: "group"; label: string } | { kind: "single"; label: string } | { kind: "count"; count: number };

function fromItems(total: number, only: FilterSummary | null): FilterSummary {
  if (total === 0) return { kind: "none" };
  return total === 1 && only ? only : { kind: "count", count: total };
}

/**
 * Un grupo completo (padre + todas sus hijas) cuenta como UN elemento, igual que en los chips activos
 * del Historial (`summarizeCategorySelection`): "Comida · todas" + "Super" son 2 categorías.
 */
export function summarizeCategoryFilter<C extends Pick<CategoryRow, "id" | "parentId">>(selected: readonly string[], categories: readonly C[], labelOf: (id: string) => string): FilterSummary {
  const items = summarizeCategorySelection(selected, categories);
  const first = items[0];
  const only: FilterSummary | null = first ? (first.type === "group" ? { kind: "group", label: labelOf(first.parentId) } : { kind: "single", label: labelOf(first.id) }) : null;
  return fromItems(items.length, only);
}

/**
 * Igual para cuentas, con la moneda como grupo. Un grupo de una sola cuenta no es "grupo" (se muestra
 * como la cuenta); desde dos cuentas, tenerlas todas elegidas se resume como "USD · todas".
 */
export function summarizeAccountFilter<A extends Pick<AccountRow, "id" | "currencyCode">>(selected: readonly string[], accounts: readonly A[], labelOf: (id: string) => string): FilterSummary {
  const covered = new Set<string>();
  const groups: string[] = [];
  for (const g of groupAccountsByCurrency(accounts)) {
    if (g.accounts.length < 2 || !g.accounts.every((a) => selected.includes(a.id))) continue;
    groups.push(g.currency);
    for (const a of g.accounts) covered.add(a.id);
  }
  const singles = selected.filter((id) => !covered.has(id));
  const total = groups.length + singles.length;
  const only: FilterSummary | null = groups[0] !== undefined && total === 1 ? { kind: "group", label: groups[0] } : singles[0] !== undefined && total === 1 ? { kind: "single", label: labelOf(singles[0]) } : null;
  return fromItems(total, only);
}
