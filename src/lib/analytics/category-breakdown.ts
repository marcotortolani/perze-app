import { expenseByCategory, type PeriodTransactionInput } from "./period-summary";

/** Gasto por categoría padre para la vista "Por categoría" de Movimientos (#133). Todo en `bigint`. */

/** Id de "Sin categoría": `categoryId` nulo o que no resuelve a ninguna fila. */
export const UNCATEGORIZED_ID = "none";

/** `categoryId → parentId`, incluidas archivadas y borradas. */
export type CategoryParents = ReadonlyMap<string, string | null>;

export type BreakdownTransaction = PeriodTransactionInput & { categoryId: string | null };

export interface CategoryFocus {
  /** Id de la categoría padre, o `UNCATEGORIZED_ID`. */
  cat: string;
  /** Categoría exacta dentro de `cat`; igual a `cat` es el gasto cargado directo en el padre. */
  sub: string | null;
}

export interface CategoryPart {
  id: string;
  total: bigint;
}

export interface CategoryRoot extends CategoryPart {
  /** Hijas y gasto directo del padre (con el id del padre), de mayor a menor. */
  parts: CategoryPart[];
}

export interface CategoryBreakdown {
  total: bigint;
  /** Gastos sin cotización, fuera de todos los montos. */
  excludedCount: number;
  roots: CategoryRoot[];
}

function rootOf(categoryId: string | null, parentById: CategoryParents): string {
  if (categoryId === null || !parentById.has(categoryId)) return UNCATEGORIZED_ID;
  const parentId = parentById.get(categoryId);
  // Una hija cuyo padre no existe como fila es su propia raíz: su nombre sí se puede resolver.
  return parentId && parentById.has(parentId) ? parentId : categoryId;
}

function byTotalDesc(a: CategoryPart, b: CategoryPart): number {
  if (a.total !== b.total) return a.total < b.total ? 1 : -1;
  return a.id < b.id ? -1 : 1;
}

export function categoryBreakdown(transactions: readonly BreakdownTransaction[], parentById: CategoryParents): CategoryBreakdown {
  // Solo gastos entran: así el conteo de excluidos no arrastra ingresos ni inversiones sin cotización.
  const { categories, excludedCount, uncategorizedTotal } = expenseByCategory(transactions.filter((tx) => tx.kind === "expense"));
  const partsByRoot = new Map<string, Map<string, bigint>>();
  const addPart = (rootId: string, partId: string, amount: bigint) => {
    const parts = partsByRoot.get(rootId) ?? new Map<string, bigint>();
    parts.set(partId, (parts.get(partId) ?? 0n) + amount);
    partsByRoot.set(rootId, parts);
  };
  for (const { categoryId, total } of categories) {
    const rootId = rootOf(categoryId, parentById);
    addPart(rootId, rootId === UNCATEGORIZED_ID ? UNCATEGORIZED_ID : categoryId, total);
  }
  if (uncategorizedTotal > 0n) addPart(UNCATEGORIZED_ID, UNCATEGORIZED_ID, uncategorizedTotal);

  const roots = [...partsByRoot.entries()]
    .map(([id, parts]) => {
      const sorted = [...parts.entries()].map(([partId, total]) => ({ id: partId, total })).sort(byTotalDesc);
      return { id, total: sorted.reduce((sum, p) => sum + p.total, 0n), parts: sorted };
    })
    .sort(byTotalDesc);

  return { total: roots.reduce((sum, r) => sum + r.total, 0n), excludedCount, roots };
}

/** Porcentaje entero de `part` sobre `total`; `"lt1"` cuando hay monto pero redondea a 0. */
export function sharePercent(part: bigint, total: bigint): number | "lt1" {
  if (part <= 0n || total <= 0n) return 0;
  const rounded = Number((part * 200n + total) / (total * 2n));
  return rounded === 0 ? "lt1" : rounded;
}

/**
 * ¿El movimiento pertenece al foco (`?cat=`/`?sub=`)? Solo gasto, incluidos los sin cotización que la
 * lista muestra como pendientes, para que el total de la lista coincida con la fila tocada.
 */
export function matchesCategoryFocus(tx: { kind: BreakdownTransaction["kind"]; categoryId: string | null }, focus: CategoryFocus, parentById: CategoryParents): boolean {
  if (tx.kind !== "expense" || rootOf(tx.categoryId, parentById) !== focus.cat) return false;
  if (focus.sub === null || focus.cat === UNCATEGORIZED_ID) return true;
  return tx.categoryId === focus.sub;
}
