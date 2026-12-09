import type { AccountRow, CategoryRow } from "@/lib/db/schema";

export interface CategoryFilterGroup<C extends Pick<CategoryRow, "id" | "parentId">> {
  /** `null` = grupo de raíces sin subcategorías (y huérfanas), sin padre propio. */
  parent: C | null;
  children: C[];
}

/**
 * Agrupa categorías bajo su padre (jerarquía de dos niveles, ver
 * `category-descendants.ts`). Las raíces con hijas abren un grupo propio; las
 * raíces sin hijas y las hijas cuyo padre no está en la lista (p. ej. archivado)
 * van juntas en un grupo final con `parent: null`, así ninguna se pierde.
 * Respeta el orden de entrada dentro de cada grupo.
 */
export function groupCategoriesByParent<C extends Pick<CategoryRow, "id" | "parentId">>(categories: readonly C[]): CategoryFilterGroup<C>[] {
  const ids = new Set(categories.map((c) => c.id));
  const childrenOf = new Map<string, C[]>();
  for (const c of categories) {
    if (c.parentId !== null && ids.has(c.parentId)) childrenOf.set(c.parentId, [...(childrenOf.get(c.parentId) ?? []), c]);
  }
  const groups: CategoryFilterGroup<C>[] = [];
  const loose: C[] = [];
  for (const c of categories) {
    const kids = childrenOf.get(c.id);
    if (c.parentId === null && kids) groups.push({ parent: c, children: kids });
    else if (c.parentId === null || !ids.has(c.parentId)) loose.push(c);
  }
  if (loose.length > 0) groups.push({ parent: null, children: loose });
  return groups;
}

/** Sin ninguna raíz con hijas no hay jerarquía que mostrar: el sheet omite subtítulos. */
export function hasCategoryHierarchy<C extends Pick<CategoryRow, "id" | "parentId">>(groups: readonly CategoryFilterGroup<C>[]): boolean {
  return groups.some((g) => g.parent !== null);
}

/** Ids que "todas" del grupo agrega al filtro: el padre y sus hijas (el filtro compara id exacto). */
export function groupCategoryIds<C extends Pick<CategoryRow, "id" | "parentId">>(group: CategoryFilterGroup<C>): string[] {
  return group.parent ? [group.parent.id, ...group.children.map((c) => c.id)] : group.children.map((c) => c.id);
}

/** Si todos los ids ya están seleccionados los quita; si no, completa los que faltan. */
export function toggleAll(selected: readonly string[], ids: readonly string[]): string[] {
  const all = ids.every((id) => selected.includes(id));
  if (all) return selected.filter((id) => !ids.includes(id));
  return [...selected, ...ids.filter((id) => !selected.includes(id))];
}

export interface AccountCurrencyGroup<A extends Pick<AccountRow, "currencyCode">> {
  currency: string;
  accounts: A[];
}

/**
 * Agrupa cuentas por moneda. Orden de grupos: la moneda base del hogar primero,
 * luego por cantidad de cuentas (desc) y, a igualdad, por primera aparición.
 * Dentro de cada grupo se conserva el orden de entrada.
 */
export function groupAccountsByCurrency<A extends Pick<AccountRow, "currencyCode">>(accounts: readonly A[], baseCurrency?: string): AccountCurrencyGroup<A>[] {
  const map = new Map<string, A[]>();
  for (const a of accounts) map.set(a.currencyCode, [...(map.get(a.currencyCode) ?? []), a]);
  const groups = [...map.entries()].map(([currency, list], index) => ({ currency, accounts: list, index }));
  groups.sort((a, b) => {
    if (baseCurrency) {
      if (a.currency === baseCurrency && b.currency !== baseCurrency) return -1;
      if (b.currency === baseCurrency && a.currency !== baseCurrency) return 1;
    }
    return b.accounts.length - a.accounts.length || a.index - b.index;
  });
  return groups.map(({ currency, accounts: list }) => ({ currency, accounts: list }));
}

export type CategoryFilterSummaryItem = { type: "group"; parentId: string; ids: string[] } | { type: "single"; id: string };

/**
 * Resume las categorías seleccionadas para los chips activos: un grupo completo
 * (padre + todas sus hijas) se colapsa en un solo ítem; si está parcial, cada
 * id va suelto. Conserva el orden de selección.
 */
export function summarizeCategorySelection<C extends Pick<CategoryRow, "id" | "parentId">>(selected: readonly string[], categories: readonly C[]): CategoryFilterSummaryItem[] {
  const complete = new Map<string, string[]>();
  for (const g of groupCategoriesByParent(categories)) {
    if (!g.parent || g.children.length === 0) continue;
    const ids = groupCategoryIds(g);
    if (ids.every((id) => selected.includes(id))) complete.set(g.parent.id, ids);
  }
  const covered = new Set([...complete.values()].flat());
  const items: CategoryFilterSummaryItem[] = [];
  for (const [parentId, ids] of complete) items.push({ type: "group", parentId, ids });
  for (const id of selected) if (!covered.has(id)) items.push({ type: "single", id });
  return items;
}
