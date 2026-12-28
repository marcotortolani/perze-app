"use client";

import type { CSSProperties, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useVirtualizer } from "@tanstack/react-virtual";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { Banner, Button, EmptyState, ErrorState, Icon, Skeleton, SkeletonRow, StatusBadge, TransactionRow, usePageHeader } from "@/design-system";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { useScrollOverflow } from "@/hooks/use-scroll-overflow";
import type { Locale } from "@/i18n/formatting";
import type { IconName } from "@/design-system/core/Icon";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useIsCardPayment } from "@/hooks/use-card-payment";
import { useScopedAccounts, useScopedTransactions } from "@/hooks/use-scoped-transactions";
import { useCategories } from "@/hooks/use-categories";
import { useCategoryDirectory, useCategoryIndex } from "@/hooks/use-category-directory";
import { matchesCategoryFocus, UNCATEGORIZED_ID } from "@/lib/analytics/category-breakdown";
import { useTags } from "@/hooks/use-tags";
import { useRecurringRules } from "@/hooks/use-recurring-rules";
import { useTransactionTagsFor } from "@/hooks/use-transaction-tags";
import { useInvalidateAfterTransactionWrite, useTransactionYearRange } from "@/hooks/use-transactions";
import { useQueryErrorState } from "@/hooks/use-query-error-state";
import { GeneratedTransactionLockedError, transactionsRepo } from "@/lib/repos/transactions-repo";
import { useGeneratedLockNotice } from "@/features/invoices/use-generated-lock-notice";
import { add, money, subtract, zero } from "@/lib/money/money";
import { classifyCashFlow } from "@/lib/analytics/cash-flow";
import { formatAmountCompact } from "@/lib/money/format";
import { dayNetSummary, transactionRowRate } from "@/lib/fx/row-rate";
import { usePendingMutations } from "@/lib/offline";
import { SwipeableRow } from "@/features/movements/SwipeableRow";
import { useDeleteTransactionWithUndo } from "@/features/movements/use-delete-transaction";
import { countActiveFilters, defaultMovementsFilters, MovementsFiltersSheet, type MovementsFilters } from "@/features/movements/MovementsFiltersSheet";
import { dayKeyOf, noonUtc } from "@/features/movements/calendar-scope";
import { matchesNonDateFilters } from "@/features/movements/filter-predicate";
import { effectiveDateRange } from "@/features/movements/effective-date-range";
import { CUSTOM_RANGE_PARAM, CUSTOM_RANGE_VALUE, dayRangeFromParams, dayRangeToParams, formatDayRange, type DayRange } from "@/features/movements/custom-range";
import { formatDateMedium } from "@/i18n/formatting";
import { periodLabel } from "./history-labels";
import { periodBoundsAt } from "@/lib/analytics/history";
import { todayIso } from "@/lib/dates/today";
import { useCalendarView, useCategoriesView, useHistoryView } from "./use-calendar-view";
import { useIsDesktop, SPLIT_BREAKPOINT } from "@/hooks/use-is-desktop";
import { TransactionsSummaryStrip } from "./TransactionsSummaryStrip";
import { ReviewEntry } from "@/features/movements/ReviewEntry";
import type { AccountRow, TransactionRow as TransactionRecord } from "@/lib/db/schema";
import { isEditableKind } from "@/features/movements/editable-kind";
import { collapseInvoiceCollections, type CollectionItem } from "@/features/movements/invoice-collection-rows";
import { CollectionRow, collectionClientName } from "@/features/movements/CollectionRow";

type ListItem = { type: "header"; date: string; total: bigint; onlyExcluded: boolean; currency: string; count: number } | { type: "row"; tx: TransactionRecord } | { type: "collection"; collection: CollectionItem<TransactionRecord> };

/**
 * Cuánto sangra hacia afuera el resalte de la fila seleccionada, a cada lado.
 *
 * Es aire para el resalte, no para el contenido: el scroller y cada fila
 * compensan este valor con margen negativo + padding, así el texto y los
 * montos quedan exactamente en el mismo x que antes y alineados con las
 * cabeceras de día. Sale del `--screen-padding` de 20px, así que entra sin
 * tocar el layout de la pantalla.
 */
const SELECTION_BLEED = 12;

/**
 * `merchant` (arriba, en `<TransactionRow>`) ya muestra el nombre de la
 * categoría cuando no hay comercio cargado — repetirla acá abajo es
 * redundante. Con etiquetas, esta línea las muestra a ELLAS en vez de la
 * categoría (que el ícono + el título ya cubren); sin etiquetas, sigue
 * mostrando la categoría como siempre.
 */
/**
 * `recurringRuleName`: el título de la fila ya es la categoría (`merchant`
 * más arriba en el JSX) — repetirla acá abajo ("Itaú · Housing" con el
 * título ya diciendo "Housing") no suma información y encima obliga a
 * abrir el detalle para enterarse de qué recurrente es. Con el vínculo
 * disponible se prioriza el nombre de la regla, que sí distingue "2do
 * Nuevo Alquiler" de cualquier otro gasto con la misma categoría. Mismo
 * orden de prioridad que ya tenía `categoryLabel`: los tags (más
 * específicos, pueden ser varios) siguen ganando si existen.
 */
function buildMeta(tx: TransactionRecord, account: AccountRow | undefined, categoryLabel: string | undefined, transferLabel: string, tagNames: string[], reconciliationLabel: string, recurringRuleName: string | undefined): string {
  if (tx.kind === "transfer") return account ? `${account.name} · ${transferLabel}` : transferLabel;
  if (tx.kind === "adjustment") return account ? `${account.name} · ${reconciliationLabel}` : reconciliationLabel;
  if (tx.kind === "investing") return account?.name ?? "";
  const secondary = tagNames.length > 0 ? tagNames.join(", ") : (recurringRuleName ?? categoryLabel);
  return [account?.name, secondary].filter(Boolean).join(" · ");
}

export interface MovementsListContentProps {
  /**
   * La grilla del mes, cuando va DENTRO del scroller de la lista (mobile y
   * tablet). En escritorio el calendario vive en la segunda columna y esto
   * llega vacío — quién lo dibuja dónde lo decide `page.tsx`, que es el que
   * conoce el breakpoint.
   */
  calendarSlot?: ReactNode;
  /**
   * `true` cuando la vista de calendario está activa, en cualquiera de los dos
   * layouts. No es lo mismo que `calendarSlot`: en escritorio el calendario
   * está abierto pero no va acá adentro.
   */
  calendarOpen?: boolean;
  /** El panel de historial (año → mes), mismo criterio que `calendarSlot`. */
  historySlot?: ReactNode;
  /** `true` cuando el panel de historial está activo — mismo criterio que `calendarOpen`. */
  historyOpen?: boolean;
  /** El panel "Por categoría" (#133), mismo criterio que `calendarSlot`. */
  categoriesSlot?: ReactNode;
  /** `true` cuando ese panel está activo. */
  categoriesOpen?: boolean;
  /**
   * Los filtros los tiene `page.tsx` y no esta lista: el heatmap del
   * calendario también los necesita, y con el estado acá adentro filtrar por
   * una categoría listaba una cosa y pintaba otra.
   */
  filters: MovementsFilters;
  onFiltersChange: (filters: MovementsFilters) => void;
}

/** D1/D2/D5/D6/D7 — lista de movimientos y sus vistas de calendario/historial. Bloque D, Fase 7. */
export function MovementsListContent({ calendarSlot, calendarOpen = false, historySlot, historyOpen = false, categoriesSlot, categoriesOpen = false, filters, onFiltersChange }: MovementsListContentProps) {
  const t = useTranslations();
  usePageHeader({ title: t("nav.movements") });
  const locale = useLocale() as Locale;
  const categoryLabel = useCategoryLabel();
  const router = useRouter();
  const { ref: fadeScrollerRef, overflowing } = useScrollOverflow<HTMLDivElement>();
  const searchParams = useSearchParams();
  const { data: household } = useCurrentHousehold();
  const isCardPayment = useIsCardPayment(household?.id);
  // El switch Personal/Compartido/Todo del header filtra acá — antes se
  // mostraba en esta pantalla (2+ miembros) sin que nada de abajo lo
  // leyera. `useScopedAccounts`/`useScopedTransactions` (mismo criterio que
  // usa el heatmap en `page.tsx`, ver `use-scoped-transactions.ts`) para TODO
  // lo que sigue (resumen, calendario, lista, virtualización) sin tocar cada
  // consumidor uno por uno.
  const { accounts, isLoading: accountsLoading } = useScopedAccounts(household?.id);
  const { data: categories = [] } = useCategories(household?.id);
  const { data: tags = [] } = useTags(household?.id);
  const { data: rules = [] } = useRecurringRules(household?.id);
  // Home ("gastado"/"ingresado este período") linkea acá con el rango del
  // período del household ya resuelto — `from`/`to` puentean el sistema de
  // presets (que no conoce el `periodStartDay` del household) en vez de
  // forzar un preset nuevo solo para este deep link. Se calcula ACÁ, antes
  // de `useScopedTransactions`, para que el rango acote la consulta real a
  // Dexie (índice `[householdId+occurredAt]`) — antes se traía TODO el
  // historial y este mismo rango se aplicaba recién después, como un
  // `.filter()` en JS sobre el total.
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");
  // Mismo "hoy" y mismo día de cierre que el Historial (#117): el resumen sin período elegido
  // tiene que coincidir con la fila en curso. `todayIso()` y mediodía local, no `new Date()` (D10).
  const periodStartDay = household?.periodStartDay || 1;
  const now = new Date(`${todayIso()}T12:00:00`);
  // `range=custom` (#123): el rango personalizado manda con extremos opcionales (solo `from`, solo `to`)
  // y le gana al preset. Sin él, `from` presente es un rango ajeno (calendario, historial, home).
  const customRangeParam = searchParams.get(CUSTOM_RANGE_PARAM) === CUSTOM_RANGE_VALUE;
  const customRange = customRangeParam ? dayRangeFromParams(fromParam, toParam) : null;
  // La precedencia rango personalizado > `from`/`to` > preset vive en `effectiveDateRange`, compartida con
  // el panel Por categoría (#133).
  const { from, to } = effectiveDateRange({ params: searchParams, preset: filters.datePreset, now, periodStartDay });
  // `exactOptionalPropertyTypes`: `{ from, to }` a secas asignaría
  // `undefined` explícito a una clave opcional, que el compilador rechaza
  // aunque el VALOR sea válido — se arma condicionalmente en vez de pasar
  // las claves siempre presentes.
  const transactionsQuery = useScopedTransactions(household?.id, { ...(from !== undefined && { from }), ...(to !== undefined && { to }) });
  const { data: transactions, isLoading: txLoading } = transactionsQuery;
  // Distingue "esta household NUNCA cargó nada" (el único caso que merece la
  // pantalla de bienvenida con "Cargar mi primer gasto") de "el rango/día/
  // filtro elegido no tiene movimientos" (un día del calendario sin gastos,
  // un mes del historial vacío) — antes las dos pisaban el mismo chequeo
  // (`transactions.length === 0`) y un día cualquiera sin actividad mostraba
  // "todavía no cargaste ningún movimiento" con un CTA que no correspondía:
  // la household sí tiene movimientos, y esta pantalla no es donde se carga
  // uno con fecha atrás. `yearRange` sale de dos lecturas puntuales sobre el
  // índice (`transactionsRepo.yearRange`), no de escanear `transactions` —
  // ya lo usa `/transactions/history` con el mismo criterio: `null` es la
  // señal de "cero movimientos en TODA la historia", `undefined` mientras
  // carga (nunca se lee como "vacío" en la condición de abajo).
  const { data: yearRange } = useTransactionYearRange(household?.id);
  const { data: transactionTagLinks } = useTransactionTagsFor((transactions ?? []).map((tx) => tx.id));
  const tagById = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags]);
  const recurringRuleById = useMemo(() => new Map(rules.map((rule) => [rule.id, rule])), [rules]);
  const tagIdsByTx = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const link of transactionTagLinks ?? []) {
      map.set(link.transactionId, [...(map.get(link.transactionId) ?? []), link.tagId]);
    }
    return map;
  }, [transactionTagLinks]);
  const tagNamesByTx = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const [transactionId, tagIds] of tagIdsByTx) {
      const names = tagIds.map((tagId) => tagById.get(tagId)?.name).filter((name): name is string => !!name);
      if (names.length > 0) map.set(transactionId, names);
    }
    return map;
  }, [tagIdsByTx, tagById]);
  const invalidateTransactions = useInvalidateAfterTransactionWrite(household?.id);
  const deleteTransaction = useDeleteTransactionWithUndo(household?.id);
  const noticeIfGenerated = useGeneratedLockNotice();
  const errorState = useQueryErrorState(transactionsQuery, { what: t("transactions.list.errorWhat") });
  const pending = usePendingMutations();

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selection, setSelection] = useState<Set<string> | null>(null);

  // El split de dos columnas solo existe de este breakpoint para arriba, y
  // eso cambia qué significa elegir un movimiento (ver `openTransaction`).
  const isSplit = useIsDesktop(SPLIT_BREAKPOINT);
  const isDesktop = useIsDesktop();

  /**
   * Abre el detalle de un movimiento como SELECCIÓN de esta misma pantalla
   * (`?tx=<id>`), no como navegación a otra ruta — ver la nota larga en
   * `page.tsx`.
   *
   * Conserva el resto de los params en vez de armar la URL desde cero: a esta
   * lista se llega con filtros en la URL desde el home (`?kind=`, `?from=`,
   * `?to=`, `?pending=`) y desde el buscador (`?category=`, `?payee=`).
   * Pisarlos al abrir un movimiento vaciaría el filtro de la lista de atrás
   * y, al cerrar, devolvería a una lista sin filtrar.
   *
   * `push` y no `replace`: el botón atrás del navegador —y el de Android en
   * la PWA— tiene que cerrar el detalle, que es el gesto con el que la gente
   * espera cerrarlo. `{ scroll: false }` para que la lista no salte al tope.
   */
  const openTransaction = useCallback(
    (id: string) => {
      const next = new URLSearchParams(searchParams);

      // Tocar el movimiento que YA está abierto lo cierra. Sin esto no había
      // ninguna forma de volver a "nada seleccionado" desde la propia lista:
      // el único camino era el botón de volver del header.
      //
      // Se cierra con un `push` sin `tx` y no con `router.back()` —la
      // convención del resto del proyecto— porque un toggle tiene que ser
      // determinista: si venís de mirar el movimiento A y después el B,
      // `back()` desde B te deja en A seleccionado, que es cualquier cosa
      // menos deseleccionar. El botón de volver del header sigue usando
      // `back()`, que ahí sí es el gesto simétrico de abrir.
      if (next.get("tx") === id) {
        next.delete("tx");
      } else {
        next.set("tx", id);
        // Solo en escritorio: elegir un movimiento apaga la vista de
        // calendario, porque ahí los dos se pelean la segunda columna y gana
        // la última acción explícita (ver `openCalendar` en
        // `use-calendar-view.ts`). En móvil no hay tal pelea —el calendario
        // es contenido arriba de las filas y el detalle abre en un `Modal`
        // encima— así que apagarlo sería sacarle al usuario el mes que estaba
        // recorriendo por haber mirado un movimiento.
        //
        // El rango `from`/`to` no se toca en ningún caso: el día que se venía
        // mirando sigue filtrando la lista, con su chip para quitarlo.
        if (isSplit) next.delete("view");
      }

      const query = next.toString();
      router.push(query ? `/transactions?${query}` : "/transactions", { scroll: false });
    },
    [router, searchParams, isSplit]
  );

  // El alcance y la navegación de las vistas de calendario e historial viven
  // en hooks propios, compartidos con `page.tsx`: las dos puntas los derivan
  // de la misma URL en vez de pasarse estado.
  const calendar = useCalendarView();
  const history = useHistoryView();
  const categoriesView = useCategoriesView();
  const { focus } = categoriesView;
  const categoryQuery = useCategoryIndex(household?.id);
  const categoryIndex = categoryQuery.index;
  // Sin las categorías el foco no se puede aplicar: se ofrece quitarlo, porque su chip no llega a dibujarse.
  const focusErrorState = useQueryErrorState(categoryQuery, {
    what: t("transactions.categories.loadError"),
    next: t("transactions.categories.loadErrorNext"),
    alternativeLabel: t("transactions.categories.seeAll"),
    onAlternative: categoriesView.clearFocus,
  });
  const directoryLabel = useCategoryDirectory(household?.id);

  // Resultados del buscador flotante (`?category=` / `?payee=`) aterrizan
  // acá ya filtrados en vez de en una lista sin filtrar — ver `SearchOverlay`.
  const categoryIdParam = searchParams.get("category");
  const payeeIdParam = searchParams.get("payee");
  // Home ("gastado"/"ingresado este período") linkea acá con el tipo del
  // período — el rango (`from`/`to`) ya se resolvió más arriba, antes de
  // `useTransactions`.
  const kindParam = searchParams.get("kind");
  // Home ("Tenés N movimientos sin tipo de cambio resuelto") linkea acá
  // con `?pending=1` — reusa `filters.onlyPending`, que ya filtra por
  // `fxRate === null` (el nombre del campo es viejo, de antes de que
  // `onlyPending` significara "needs_fx" y no "sync pendiente" — no se
  // renombra en este cambio para no tocar de más).
  const pendingFxParam = searchParams.get("pending");
  // El movimiento cuyo detalle se está viendo, para resaltarlo en la lista.
  // Sale del mismo param que lee `page.tsx`; no se pasa por prop porque la
  // lista ya tiene el `searchParams` a mano para sus filtros.
  const activeTxId = searchParams.get("tx");

  const accountById = useMemo(() => new Map(accounts.map((a: AccountRow) => [a.id, a])), [accounts]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  /**
   * Todo menos el rango de fecha. Es lo que alimenta el heatmap del
   * calendario: si se calculara sobre `filtered`, elegir un día apagaría el
   * resto del mes y la visualización se borraría a sí misma. La semántica que
   * queda es la correcta — "gasto por día del mes visible, bajo los filtros
   * activos" — y el rango de fecha gobierna solo la lista.
   */
  const nonDateFiltered = useMemo(
    () => (transactions ?? []).filter((t) => matchesNonDateFilters(t, filters, tagIdsByTx, payeeIdParam)),
    [transactions, filters, payeeIdParam, tagIdsByTx]
  );

  const filtered = useMemo(
    () =>
      nonDateFiltered.filter((t) => {
        if (from && t.occurredAt < from) return false;
        if (to && t.occurredAt >= to) return false;
        // #133 — el foco de "Por categoría" se suma a `filters`.
        if (focus && (!categoryIndex || !matchesCategoryFocus(t, focus, categoryIndex.parentById))) return false;
        return true;
      }),
    [nonDateFiltered, from, to, focus, categoryIndex]
  );

  // Ingresos/Egresos/Balance reflejan exactamente lo que la lista de abajo
  // está mostrando — TODOS los filtros activos (fecha, tipo, cuenta,
  // categoría, etiqueta, recurrente, pendientes), no solo el rango de
  // fecha. Antes solo el rango de fecha entraba acá (mismo concepto que
  // "egresos del período" del home) y el resto de los filtros narroweaban
  // la lista sin tocar los subtotales — filtrar por una categoría o
  // etiqueta puntual mostraba 3 movimientos en pantalla con el total de
  // TODO el período al lado, un número que no correspondía a nada visible.
  //
  // "Egresos" incluye compras de instrumentos, no solo consumo — es toda la
  // liquidez que salió de las cuentas (`src/lib/analytics/cash-flow.ts`).
  const baseCurrency = household?.baseCurrency ?? "UYU";
  let periodIncome = zero(baseCurrency);
  let periodExpense = zero(baseCurrency);
  let periodExcluded = 0;
  for (const t of filtered) {
    const { bucket, magnitude } = classifyCashFlow(t);
    if (bucket === "inflow") periodIncome = add(periodIncome, money(magnitude, baseCurrency));
    else if (bucket === "outflow") periodExpense = add(periodExpense, money(magnitude, baseCurrency));
    else if (bucket === "needsFx") periodExcluded += 1;
  }
  const periodBalance = subtract(periodIncome, periodExpense);

  const items = useMemo<ListItem[]>(() => {
    const byDay = new Map<string, TransactionRecord[]>();
    for (const t of filtered) {
      // `dayKeyOf` y no `occurredAt.slice(0, 10)`: el slice devuelve el día en
      // UTC, así que un movimiento de la noche caía en el día siguiente en
      // cualquier huso negativo. Ahora que el calendario cuenta por día y la
      // lista filtra por rango de medianoche local, las dos puntas tienen que
      // usar la MISMA definición de "día" o tocar una celda muestra un
      // conjunto distinto del que esa celda contó.
      const day = dayKeyOf(t.occurredAt);
      const list = byDay.get(day) ?? [];
      list.push(t);
      byDay.set(day, list);
    }
    const days = [...byDay.keys()].sort((a, b) => (a < b ? 1 : -1));
    const result: ListItem[] = [];
    for (const day of days) {
      const dayTx = byDay.get(day)!;
      // #113 — un cobro de factura es UNA fila por el total; el neto del día sigue sobre las patas crudas.
      const rows = collapseInvoiceCollections(dayTx, transactions ?? []);
      const { total: dayTotal, onlyExcluded } = dayNetSummary(dayTx);
      result.push({ type: "header", date: day, total: dayTotal, onlyExcluded, currency: baseCurrency, count: rows.length });
      for (const r of rows) result.push(r.type === "tx" ? { type: "row", tx: r.tx } : { type: "collection", collection: r });
    }
    return result;
  }, [filtered, transactions, baseCurrency]);

  const parentRef = useRef<HTMLDivElement>(null);
  // Los nodos van a ESTADO y no solo a un `ref`: la medición de abajo tiene
  // que correr cuando el nodo aparece, y el primer render de esta pantalla es
  // un skeleton — el scroller real monta varios renders después. Un `ref`
  // pasivo no despierta a ningún efecto. Mismo motivo que el callback ref de
  // `useScrollOverflow`.
  const [scrollerNode, setScrollerNode] = useState<HTMLDivElement | null>(null);
  const [listNode, setListNode] = useState<HTMLDivElement | null>(null);
  // `useCallback` y NO un arrow inline: con un ref inline React lo llama con
  // `null` y con el nodo en CADA render, y como acá adentro hay un `setState`
  // eso sería un loop infinito — que se ve como un cuelgue, no como un error.
  const scrollerRefCallback = useCallback(
    (node: HTMLDivElement | null) => {
      parentRef.current = node;
      fadeScrollerRef(node);
      setScrollerNode(node);
    },
    [fadeScrollerRef]
  );

  /**
   * Distancia entre el origen del scroller y el arranque de la lista.
   *
   * Vale 0 salvo cuando el calendario o el historial van adentro del
   * scroller (mobile): ahí la lista virtualizada ya no empieza en el tope, y
   * sin esto el virtualizador cree que el primer ítem está arriba de todo y
   * desmonta filas que todavía se ven. Se MIDE en vez de calcularse porque
   * depende del ancho del teléfono (las celdas del mes son cuadradas, el
   * panel de historial tiene 12 filas variables), de cuántas filas tenga el
   * mes y del alto de la franja de totales.
   */
  const [scrollMargin, setScrollMargin] = useState(0);
  useEffect(() => {
    if (!calendarSlot && !historySlot && !categoriesSlot) {
      setScrollMargin(0);
      return;
    }
    if (!scrollerNode || !listNode) return;
    const measure = () => {
      const next = listNode.getBoundingClientRect().top - scrollerNode.getBoundingClientRect().top + scrollerNode.scrollTop;
      setScrollMargin((prev) => (Math.abs(prev - next) < 0.5 ? prev : next));
    };
    measure();
    // Observa el scroller (cambia de ancho al rotar, y con él el alto de las
    // celdas cuadradas) y todo lo que vive ANTES de la lista. Observar la
    // lista misma realimentaría: su alto cambia cuando el virtualizador
    // reacciona a este mismo valor.
    const observer = new ResizeObserver(measure);
    observer.observe(scrollerNode);
    for (const sibling of Array.from(scrollerNode.children)) {
      if (sibling !== listNode) observer.observe(sibling);
    }
    return () => observer.disconnect();
  }, [calendarSlot, historySlot, categoriesSlot, scrollerNode, listNode]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (i) => (items[i]?.type === "header" ? 40 : 68),
    overscan: 8,
    scrollMargin,
  });

  const categoryLabelOf = (categoryId: string | null): string | undefined => {
    const category = categoryId ? categoryById.get(categoryId) : undefined;
    return category ? categoryLabel(category) : undefined;
  };
  // La fila agrupada se resalta cuando el detalle abierto es cualquiera de sus patas.
  const isActiveItem = (item: ListItem): boolean =>
    item.type === "row" ? item.tx.id === activeTxId : item.type === "collection" ? item.collection.legs.some((leg) => leg.id === activeTxId) : false;

  const handleDelete = (tx: TransactionRecord) => deleteTransaction(tx.id);

  const toggleSelected = (id: string) => {
    setSelection((s) => {
      const next = new Set(s ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // C24 — secuencial, no `Promise.all`: cada `softDelete`/`restore` dispara
  // un `applyBalanceDelta` sobre la MISMA cuenta cuando dos movimientos
  // seleccionados comparten `accountId` (el caso común). En paralelo, dos
  // lecturas de `current_balance` pueden pisarse (read-modify-write sin
  // lock) y perder un delta. Uno por uno es más lento pero nunca corrompe
  // el saldo.
  const handleBulkDelete = async () => {
    if (!selection) return;
    const selected = [...selection];
    // C10: los movimientos que generó una factura no se borran; se saltean y se avisa una vez al final.
    const ids: string[] = [];
    let locked: unknown;
    try {
      for (const id of selected) {
        try {
          await transactionsRepo.softDelete(id);
          ids.push(id);
        } catch (error) {
          if (!(error instanceof GeneratedTransactionLockedError)) throw error;
          locked = error;
        }
      }
    } finally {
      // Aunque un error ajeno corte el lote, lo ya borrado se refleja y la selección no queda colgada.
      invalidateTransactions();
      setSelection(null);
    }
    if (locked !== undefined) await noticeIfGenerated(locked);
    if (ids.length === 0) return;
    toast(t("transactions.list.deletedBulk", { count: ids.length }), {
      duration: 5000,
      action: {
        label: t("transactions.list.undo"),
        onClick: async () => {
          for (const id of ids) {
            await transactionsRepo.restore(id);
          }
          invalidateTransactions();
        },
      },
    });
  };

  if (focus && !categoryIndex && focusErrorState) return <ErrorState {...focusErrorState} />;

  if (!household || accountsLoading || txLoading || (focus && !categoryIndex)) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 4, paddingTop: "calc(var(--chrome-top) + 16px)" }}>
        <Skeleton width={220} height={16} style={{ marginBottom: 12 }} />
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </div>
    );
  }

  if (errorState) return <ErrorState {...errorState} />;

  // `yearRange === null`, no solo `transactions.length === 0`: esta es la
  // pantalla de bienvenida de un household que NUNCA cargó nada — un rango,
  // día o mes vacío con historial real en otra parte usa el estado vacío
  // granular de más abajo (calendario/historial/filtros), que sí explica lo
  // que pasó y ofrece la acción correcta.
  if ((transactions ?? []).length === 0 && yearRange === null) {
    return <EmptyState message={t("transactions.list.empty")} actionLabel={t("transactions.list.emptyAction")} onAction={() => router.push("/add")} />;
  }

  // El calendario siempre manda el eje de fecha. El historial solo cuando ya hay un período
  // elegido (`from`/`to` le ganan al preset): sin período elegido rige el preset, así que el
  // sheet tiene que mostrarlo y contarlo — y con período elegido, mostrarlo sería ofrecer
  // chips que no hacen nada (#116).
  // Con cierre ≠ 1 los chips "Este mes"/"Mes pasado" muestran el rango ("25 nov – 24 dic"), como el Historial.
  const datePresetLabels =
    periodStartDay === 1
      ? undefined
      : {
          "this-month": periodLabel(locale, periodBoundsAt(periodStartDay, now, 0), periodStartDay),
          "last-month": periodLabel(locale, periodBoundsAt(periodStartDay, now, -1), periodStartDay),
        };
  const dateOwnedByView = calendarOpen || (historyOpen && fromParam !== null && !customRange);
  // Un `from` que no es el día del calendario, un período del hogar ni un rango personalizado (deep link del home,
  // URL a mano) igual filtra la lista: tiene su propio chip, aunque no sea de días completos, para poder quitarlo.
  const foreignRange = !customRange && !calendarOpen && fromParam !== null && !calendar.scope.day && !history.selectedPeriod;
  const urlRangeActive = !dateOwnedByView && (customRange !== null || foreignRange);
  const activeFilterCount = countActiveFilters(filters, dateOwnedByView, urlRangeActive);
  // Mantiene el resto de los params (`?kind=`, `?category=`…) igual que el calendario y el historial.
  const pushParams = (mutate: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams);
    mutate(next);
    const query = next.toString();
    router.push(query ? `/transactions?${query}` : "/transactions", { scroll: false });
  };
  const writeCustomRange = (range: DayRange) => {
    const params = dayRangeToParams(range);
    if (!params) return;
    pushParams((next) => {
      next.set(CUSTOM_RANGE_PARAM, CUSTOM_RANGE_VALUE);
      next.delete("from");
      next.delete("to");
      if (params.from) next.set("from", params.from);
      if (params.to) next.set("to", params.to);
    });
  };
  // Siempre borra los tres params: un preset o "Limpiar todo" tienen que ganarle a cualquier rango, incluso uno roto.
  const clearRange = () => {
    if (!searchParams.has("from") && !searchParams.has("to") && !searchParams.has(CUSTOM_RANGE_PARAM)) return;
    pushParams((next) => {
      next.delete("from");
      next.delete("to");
      next.delete(CUSTOM_RANGE_PARAM);
    });
  };
  const rangeChipLabel = customRange
    ? formatDayRange(locale, customRange, now.getFullYear(), { since: (date) => t("movements.filters.date.since", { date }), until: (date) => t("movements.filters.date.until", { date }) })
    : (() => {
        const days = dayRangeFromParams(fromParam, toParam);
        return days?.from && days.to ? formatDayRange(locale, days, now.getFullYear(), { since: (d) => d, until: (d) => d }) : t("movements.filters.date.customGeneric");
      })();

  const categoryName = (id: string) => directoryLabel(id === UNCATEGORIZED_ID ? null : id);
  const focusLabel = !focus
    ? null
    : !focus.sub || focus.cat === UNCATEGORIZED_ID
      ? categoryName(focus.cat)
      : focus.sub === focus.cat
        ? t("transactions.categories.directChip", { name: categoryName(focus.cat) })
        : `${categoryName(focus.cat)} · ${categoryName(focus.sub)}`;

  // #120: en mobile el banner y la fila de filtros van DENTRO del scroller (la lista pasa por detrás del header y scrollean con ella);
  // en desktop siguen fijos arriba.
  const topControls = (
    <>
    {pending && pending > 0 ? (
      <Banner status="offline" pending={pending} style={{ margin: "0 calc(-1 * var(--screen-padding)) 12px", borderRadius: 0, flexShrink: 0 }} />
    ) : null}
    {/* `flexWrap`: con el calendario abierto y un día elegido son tres
        chips, y en un teléfono chico no entran en una línea. Que baje el
        tercero es prolijo; lo que no se puede es que un chip se parta por
        dentro y quede más alto que sus hermanos. `rowGap` para que las dos
        filas respiren igual que las columnas. */}
    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12, rowGap: 8, paddingBottom: 12, flexShrink: 0 }}>
      <button
        type="button"
        onClick={() => setFiltersOpen(true)}
        style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--surface-2)", border: 0, borderRadius: "var(--radius-chip)", padding: "8px 14px", cursor: "pointer" }}
      >
        <Icon name="filter" size={16} color="var(--text-secondary)" />
        <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>{t("transactions.list.filters")}</span>
        {activeFilterCount > 0 ? <StatusBadge status="good">{activeFilterCount}</StatusBadge> : null}
      </button>
      {/* Toggle de vista, no navegación. Antes esto empujaba a
          `/transactions/calendar`, una pantalla propia que reimplementaba
          esta misma lista; ahora el calendario es una vista de acá,
          gobernada por `?view=calendar`, y elegir un día es un rango de
          fecha sobre la lista que ya está.

          El estado activo va por superficie de selección, nunca por
          `--primary-fill`: en cada pantalla hay un solo violeta y es la
          acción primaria (acá, el FAB). */}
      <button
        type="button"
        aria-pressed={calendarOpen}
        onClick={() => (calendarOpen ? calendar.closeCalendar() : calendar.openCalendar())}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          background: calendarOpen ? "var(--selection-surface)" : "var(--surface-2)",
          boxShadow: calendarOpen ? "inset 0 0 0 1px var(--selection-ring)" : undefined,
          border: 0,
          borderRadius: "var(--radius-chip)",
          padding: "8px 14px",
          cursor: "pointer",
        }}
      >
        <Icon name="calendar" size={16} color={calendarOpen ? "var(--text-primary)" : "var(--text-secondary)"} />
        <span style={{ fontSize: 13, color: calendarOpen ? "var(--text-primary)" : "var(--text-secondary)" }}>{t("transactions.list.calendar")}</span>
      </button>
      {/* Acceso al historial completo — el default de acá arriba es "este
          mes" (evita traer todo el historial en la apertura normal), así
          que hace falta una salida explícita para ir más atrás sin pasar
          por el sheet de filtros. Toggle de vista, igual que el calendario
          de al lado: antes empujaba a `/transactions/history`, una
          pantalla propia que reimplementaba esta misma lista; ahora el
          historial es una vista de acá, gobernada por `?view=history`. */}
      <button
        type="button"
        aria-pressed={historyOpen}
        onClick={() => (historyOpen ? history.closeHistory() : history.openHistory())}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          background: historyOpen ? "var(--selection-surface)" : "var(--surface-2)",
          boxShadow: historyOpen ? "inset 0 0 0 1px var(--selection-ring)" : undefined,
          border: 0,
          borderRadius: "var(--radius-chip)",
          padding: "8px 14px",
          cursor: "pointer",
        }}
      >
        <Icon name="list" size={16} color={historyOpen ? "var(--text-primary)" : "var(--text-secondary)"} />
        <span style={{ fontSize: 13, color: historyOpen ? "var(--text-primary)" : "var(--text-secondary)" }}>{t("transactions.list.history")}</span>
      </button>
      {/* #133 — gasto por categoría de lo que dejan los filtros; mismo toggle de vista que los dos de al lado. */}
      <button
        type="button"
        aria-pressed={categoriesOpen}
        onClick={() => (categoriesOpen ? categoriesView.closeCategories() : categoriesView.openCategories())}
        className={`flex cursor-pointer items-center gap-1.5 rounded-chip border-0 px-3.5 py-2 ${categoriesOpen ? "bg-[var(--selection-surface)] shadow-[inset_0_0_0_1px_var(--selection-ring)]" : "bg-surface-2"}`}
      >
        <Icon name="pie" size={16} color={categoriesOpen ? "var(--text-primary)" : "var(--text-secondary)"} />
        <span className={`text-[13px] ${categoriesOpen ? "text-text-primary" : "text-text-secondary"}`}>{t("transactions.list.byCategory")}</span>
      </button>
      {focusLabel !== null ? (
        <button
          type="button"
          aria-label={t("transactions.history.removeFilter", { name: focusLabel })}
          onClick={categoriesView.clearFocus}
          className="flex max-w-full cursor-pointer items-center gap-1.5 rounded-chip border-0 bg-surface-2 px-3.5 py-2 text-[13px] text-text-secondary"
        >
          <span className="truncate">{focusLabel}</span>
          <Icon name="close" size={14} color="var(--text-secondary)" />
        </button>
      ) : null}
      {/* El alcance del día vive acá y no en la franja de totales: en
          escritorio la franja está en la otra columna, y el chip tiene que
          quedar donde se lo ve mientras se recorre la lista. Es además la
          traducción del viejo chip "todo el mes". */}
      {calendar.scope.day && !customRange ? (
        <button
          type="button"
          aria-label={t("transactions.calendar.wholeMonth")}
          onClick={() => calendar.selectDay(null)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            background: "var(--surface-2)",
            border: 0,
            borderRadius: "var(--radius-chip)",
            padding: "8px 14px",
            cursor: "pointer",
            color: "var(--text-secondary)",
            fontSize: 13,
            // Una sola línea, siempre. Con la fecha larga el chip se partía
            // en dos renglones y quedaba más alto que los de al lado; en un
            // iPhone SE directamente roto. `flexShrink: 0` para que la fila
            // de chips no lo apriete cuando no hay ancho: si algo tiene que
            // ceder, es el espacio libre de la derecha.
            whiteSpace: "nowrap",
            flexShrink: 0,
          }}
        >
          {formatDateMedium(locale, noonUtc(calendar.scope.day))}
          <Icon name="close" size={14} color="var(--text-secondary)" />
        </button>
      ) : null}
      {/* Período aplicado desde el historial — separado del chip de día de
          arriba a propósito: ese vive MIENTRAS el calendario gobierna el
          rango y desaparece si se cambia de mes; este sobrevive a CERRAR
          el panel de historial (decisión de producto: elegir un mes es una
          acción, no un modo de exploración transitorio — ver
          `useHistoryView`). Los dos nunca coexisten: `calendar.scope.day`
          solo es no-nulo cuando el rango vino del calendario, y
          `history.selectedPeriod` solo cuando vino del historial. */}
      {!calendar.scope.day && !customRange && history.selectedPeriod ? (
        <button
          type="button"
          aria-label={t("transactions.list.clearPeriod")}
          onClick={() => {
            const next = new URLSearchParams(searchParams);
            next.delete("from");
            next.delete("to");
            const query = next.toString();
            router.push(query ? `/transactions?${query}` : "/transactions", { scroll: false });
          }}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            background: "var(--surface-2)",
            border: 0,
            borderRadius: "var(--radius-chip)",
            padding: "8px 14px",
            cursor: "pointer",
            color: "var(--text-secondary)",
            fontSize: 13,
            whiteSpace: "nowrap",
            flexShrink: 0,
          }}
        >
          {periodLabel(locale, history.selectedPeriod, history.periodStartDay)}
          <Icon name="close" size={14} color="var(--text-secondary)" />
        </button>
      ) : null}
      {/* Rango personalizado: quitarlo borra `from`/`to`/`range` y la lista vuelve a mandar con su preset. */}
      {customRange || foreignRange ? (
        <button
          type="button"
          aria-label={t("transactions.list.clearPeriod")}
          onClick={clearRange}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            background: "var(--surface-2)",
            border: 0,
            borderRadius: "var(--radius-chip)",
            padding: "8px 14px",
            cursor: "pointer",
            color: "var(--text-secondary)",
            fontSize: 13,
            whiteSpace: "nowrap",
            flexShrink: 0,
          }}
        >
          {rangeChipLabel}
          <Icon name="close" size={14} color="var(--text-secondary)" />
        </button>
      ) : null}
      <div style={{ flex: 1 }} />
      {selection ? (
        <button type="button" onClick={() => setSelection(null)} style={{ background: "none", border: 0, color: "var(--primary-ink)", fontSize: 13, cursor: "pointer" }}>
          {t("transactions.list.cancel")}
        </button>
      ) : null}
    </div>
    </>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, paddingTop: isDesktop ? 12 : 0 }}>
      {isDesktop ? topControls : null}

      {/* Wrapper propio para el fade: el scroller de abajo ya usa su
          `position:relative` para el virtualizador (anclar las filas
          absolutas), así que `scroll-fade-bottom` no puede ir ahí — necesita
          un contenedor no-scrolleable distinto. No puede ir en el root de la
          página tampoco: la barra de selección múltiple y el sheet de
          filtros son hermanos posteriores, y el fade no debe taparlos. */}
      <div className="scroll-fade-bottom" data-scroll-overflow={overflowing} style={{ "--scroll-fade-inset-right": "8px", flex: 1, minHeight: 0 } as CSSProperties}>
          <div
            // Un solo nodo, tres consumidores: el virtualizador necesita
            // `parentRef` para medir el scroll, `useScrollOverflow` necesita
            // el mismo nodo para comparar `scrollHeight`/`clientHeight`, y la
            // medición de `scrollMargin` necesita saber cuándo aparece. Un
            // `ref` de React solo acepta un valor, así que un callback ref
            // reparte — y tiene que ser `useCallback`, ver su definición.
            ref={scrollerRefCallback}
            className="pb-[calc(var(--chrome-bottom)_+_var(--block-gap)_+_18px)] lg:pb-8"
            // `paddingRight`: separa el texto/monto de la barra de scroll,
            // que si no queda pegada contra el borde del contenido en
            // desktop. `lg:pb-8` (32px, no 0): aire real al final de la
            // lista para el fade de arriba, igual que en `/accounts`.
            //
            // `marginInline: -SELECTION_BLEED` + el mismo valor sumado al
            // padding: el contenido queda EXACTAMENTE donde estaba (el borde
            // de contenido no se mueve ni un píxel), pero la caja de scroll
            // se ensancha hacia afuera. Eso es lo que le da lugar al resalte
            // de la fila seleccionada para sangrar sin que `overflowX:
            // hidden` lo recorte: el overflow recorta contra la caja de
            // PADDING, no contra la de contenido. El lugar sale del
            // `--screen-padding` (20px) de `<main>`, mismo truco que ya usan
            // los banners de esta pantalla con `calc(-1 * var(--screen-padding))`.
            style={{
              height: "100%",
              minHeight: 0,
              overflowY: "auto",
              overflowX: "hidden",
              overscrollBehavior: "contain",
              position: "relative",
              marginInline: -SELECTION_BLEED,
              paddingLeft: SELECTION_BLEED,
              paddingRight: SELECTION_BLEED + 8,
              paddingTop: isDesktop ? 0 : "calc(var(--chrome-top) + 12px)",
            }}
          >
            {!isDesktop ? topControls : null}
            {/* El calendario y el historial scrollean CON la lista: en un
                teléfono chico no entran los dos a la vez, y fijarlo dejaba a
                la lista con la altura sobrante, que a 568px de alto es cero.
                No se arregla achicando el panel — cualquier techo que deje
                lugar a tres filas de lista pone las celdas o las filas del
                panel por debajo del mínimo táctil de 44px. Ninguno de los
                dos es un encabezado fijo, son contenido. Nunca coexisten
                (`view` es un solo param), así que no hace falta decidir
                orden entre ellos. */}
            {calendarSlot ? <div style={{ paddingBottom: 16 }}>{calendarSlot}</div> : null}
            {historySlot ? <div style={{ paddingBottom: 16 }}>{historySlot}</div> : null}
            {categoriesSlot ? <div className="pb-4">{categoriesSlot}</div> : null}
            {/* #087 — "N por revisar": entrada a la bandeja de borradores; sin borradores no dibuja nada. */}
            <ReviewEntry style={{ paddingBottom: 12 }} />

            {/* La franja de totales sí queda pegada: es una línea, sobrevive
                en cualquier alto y mantiene visible a qué corresponden los
                números mientras se recorre la lista. Va DENTRO del scroller
                para pegarse a su borde y no a un punto de la página. El
                sangrado compensa el `marginInline` negativo del scroller: sin
                eso el fondo no llega al canal de selección y se ven pasar las
                filas por los costados. */}
            <div
              style={{
                // #120: pegada solo en desktop; en mobile scrollea con la lista (una franja sticky tapaba las primeras filas).
                position: isDesktop ? "sticky" : "static",
                top: 0,
                zIndex: 1,
                background: "var(--page)",
                marginInline: -SELECTION_BLEED,
                paddingInline: SELECTION_BLEED,
              }}
            >
              <TransactionsSummaryStrip
                income={periodIncome}
                expense={periodExpense}
                balance={periodBalance}
                excludedCount={periodExcluded}
                onResolve={() => router.push("/accounts/resolve-fx")}
              />
            </div>

            {/* El wrapper se renderiza SIEMPRE, con lista o vacío: es el nodo
                contra el que se mide `scrollMargin` y tiene que ser hijo
                directo del scroller para que el `ResizeObserver` pueda
                distinguirlo de sus hermanos. Y el estado vacío va acá adentro
                y no en lugar del scroller: si no, un día sin movimientos
                borraría el calendario de la pantalla y no habría forma de
                elegir otro día. */}
            <div ref={setListNode}>
              {items.length === 0 ? (
                calendarOpen && calendar.scope.day ? (
                  <EmptyState
                    message={t("transactions.calendar.empty")}
                    actionLabel={t("transactions.calendar.wholeMonth")}
                    onAction={() => calendar.selectDay(null)}
                  />
                ) : calendarOpen ? (
                  <EmptyState message={t("transactions.calendar.emptyMonth")} />
                ) : (
                  <EmptyState
                    message={t("transactions.list.emptyFiltered")}
                    actionLabel={t("transactions.list.clearFilters")}
                    onAction={() => {
                      onFiltersChange(defaultMovementsFilters());
                      if (focus) categoriesView.clearFocus();
                    }}
                  />
                )
              ) : (
                <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
              {virtualizer.getVirtualItems().map((virtualRow) => {
              const item = items[virtualRow.index];
              if (!item) return null;
              return (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={virtualizer.measureElement}
                  // El resalte de la fila seleccionada vive ACÁ y no adentro
                  // de `SwipeableRow`, que tiene `overflow: hidden` y lo
                  // recortaría. Dibujarlo por detrás además es lo correcto
                  // durante el swipe: `SwipeableRow` es transparente en
                  // reposo y solo se vuelve opaco mientras se arrastra, así
                  // que la fila se despega del resalte con el gesto en vez de
                  // llevárselo puesto.
                  //
                  // `left`/`width`/`paddingInline` compensados: la caja crece
                  // `SELECTION_BLEED` hacia cada lado y el contenido queda en
                  // el mismo x de siempre, alineado con las cabeceras de día
                  // y con el resto de las filas. Sin esto, el anillo pasaba
                  // justo por el borde del ícono y del monto.
                  style={{
                    position: "absolute",
                    top: 0,
                    left: -SELECTION_BLEED,
                    width: `calc(100% + ${SELECTION_BLEED * 2}px)`,
                    paddingInline: SELECTION_BLEED,
                    // `virtualRow.start` está medido desde el origen del
                    // SCROLLER; este `transform` posiciona desde el origen de
                    // la LISTA. Restar `scrollMargin` traduce de uno al otro
                    // (vale 0 cuando la lista arranca en el tope).
                    transform: `translateY(${virtualRow.start - scrollMargin}px)`,
                    ...(!selection && isActiveItem(item)
                      ? { background: "var(--selection-surface)", boxShadow: "inset 0 0 0 1px var(--selection-ring)", borderRadius: "var(--radius-card)" }
                      : null),
                  }}
                  // Codificación no visual, para que la fila activa se
                  // anuncie como tal y no dependa solo del color.
                  {...(!selection && isActiveItem(item) ? { "aria-current": true as const } : {})}
                >
                  {item.type === "header" ? (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "16px 0 6px", background: "var(--page)" }}>
                      <span className="t-label" style={{ color: "var(--text-secondary)" }}>
                        {formatDateMedium(locale, noonUtc(item.date))}
                        {/* El conteo solo con el calendario abierto: ahí el
                            día es el alcance elegido y saber cuántos son
                            informa. En la lista normal, repetido en cada
                            cabecera, es ruido. */}
                        {calendarOpen ? (
                          <span style={{ color: "var(--text-muted)" }}> · {t("transactions.list.dayCount", { count: item.count })}</span>
                        ) : null}
                      </span>
                      <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: !item.onlyExcluded && item.total >= 0n ? "var(--money-positive)" : "var(--text-muted)" }}>
                        {/* Todo el día sin cotización: el neto no es 0, es "sin dato". */}
                        {item.onlyExcluded ? "—" : formatAmountCompact(money(item.total, item.currency), { showSign: true })}
                      </span>
                    </div>
                  ) : item.type === "collection" ? (
                    // #113 — no se edita ni se borra desde la lista: el swipe izquierdo explica que se cambia desde la
                    // factura; sin swipe derecho ni selección múltiple.
                    <SwipeableRow
                      disabled={!!selection}
                      onSwipeLeftCommit={() => void noticeIfGenerated(new GeneratedTransactionLockedError(item.collection.anchor.id, item.collection.invoiceId))}
                      confirmLabel={t("transactions.list.confirmDelete")}
                      confirmActionLabel={t("transactions.list.confirmDeleteAction")}
                    >
                      <CollectionRow
                        collection={item.collection}
                        amount="own"
                        clientName={collectionClientName(item.collection, tagNamesByTx)}
                        accountName={accountById.get(item.collection.accountId)?.name}
                        categoryLabel={categoryLabelOf(item.collection.categoryId)}
                        icon={(categoryById.get(item.collection.categoryId ?? "")?.icon as IconName | undefined) ?? "cart"}
                        baseCurrency={baseCurrency}
                        onClick={() => (selection ? undefined : openTransaction(item.collection.anchor.id))}
                      />
                    </SwipeableRow>
                  ) : (
                    <SwipeableRow
                      disabled={!!selection}
                      // `investing`: ni editar ni borrar suceden acá — las
                      // dos viven en Inversiones, sobre el trade (ver el
                      // detalle de la transacción). Sin los dos callbacks,
                      // el swipe en cualquier dirección no hace nada.
                      onSwipeLeftCommit={item.tx.kind === "investing" ? undefined : () => handleDelete(item.tx)}
                      onSwipeRightCommit={isEditableKind(item.tx.kind) ? () => router.push(`/transactions/${item.tx.id}/edit`) : undefined}
                      onLongPress={() => setSelection(new Set([item.tx.id]))}
                      confirmLabel={t("transactions.list.confirmDelete")}
                      confirmActionLabel={t("transactions.list.confirmDeleteAction")}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {selection ? (
                          <input
                            type="checkbox"
                            checked={selection.has(item.tx.id)}
                            onChange={() => toggleSelected(item.tx.id)}
                            style={{ width: 20, height: 20, flexShrink: 0, accentColor: "var(--primary-fill)" }}
                          />
                        ) : null}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <TransactionRow
                            icon={(categoryById.get(item.tx.categoryId ?? "")?.icon as IconName) ?? (item.tx.kind === "investing" ? "trend" : item.tx.kind === "adjustment" ? "circle-half-tilt" : isCardPayment(item.tx) ? "credit-card" : item.tx.kind === "transfer" ? "refresh" : "cart")}
                            merchant={
                              (item.tx.categoryId ? categoryById.get(item.tx.categoryId) : undefined)
                                ? categoryLabel(categoryById.get(item.tx.categoryId!)!)
                                : item.tx.kind === "investing"
                                  ? (item.tx.note ?? t("transactions.list.investing"))
                                  : item.tx.kind === "adjustment"
                                    ? t("transactions.list.reconciliation")
                                    : isCardPayment(item.tx)
                                      ? t("transactions.list.cardPayment")
                                      : item.tx.kind === "transfer"
                                        ? t("transactions.list.transfer")
                                        : t("transactions.list.movement")
                            }
                            meta={buildMeta(
                              item.tx,
                              accountById.get(item.tx.accountId),
                              item.tx.categoryId ? (categoryById.has(item.tx.categoryId) ? categoryLabel(categoryById.get(item.tx.categoryId)!) : undefined) : undefined,
                              isCardPayment(item.tx) ? t("transactions.list.cardPayment") : t("transactions.list.transfer"),
                              tagNamesByTx.get(item.tx.id) ?? [],
                              t("transactions.list.reconciliation"),
                              item.tx.recurringId ? recurringRuleById.get(item.tx.recurringId)?.name : undefined
                            )}
                            value={transactionRowRate(item.tx).value}
                            noRate={transactionRowRate(item.tx).noRate}
                            secondary={
                              item.tx.currencyCode !== baseCurrency && item.tx.amountBase !== null
                                ? formatAmountCompact(money(item.tx.amountBase, baseCurrency), { showSign: false })
                                : undefined
                            }
                            polarity={item.tx.kind === "income" ? "positive" : item.tx.kind === "transfer" || item.tx.kind === "adjustment" || item.tx.kind === "investing" ? "neutral" : "negative"}
                            syncIssue={item.tx.syncState === "ok" ? undefined : item.tx.syncState}
                            onClick={() => (selection ? toggleSelected(item.tx.id) : openTransaction(item.tx.id))}
                          />
                        </div>
                      </div>
                    </SwipeableRow>
                  )}
                </div>
              );
            })}
                </div>
              )}
            </div>
          </div>
        </div>

      {selection && selection.size > 0 ? (
        <div className="chrome-follow-bottom sticky bottom-0 flex gap-3 py-3 [--follow-gap:12px]">
          <Button variant="danger" fullWidth={false} onClick={handleBulkDelete} style={{ flex: 1 }}>
            {t("transactions.list.deleteCount", { count: selection.size })}
          </Button>
          <Button
            variant="secondary"
            fullWidth={false}
            onClick={() => toast(t("transactions.list.categorizeComingSoon"))}
            style={{ flex: 1 }}
          >
            {t("transactions.list.categorize")}
          </Button>
        </div>
      ) : null}

      <MovementsFiltersSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={filters}
        onChange={onFiltersChange}
        accounts={accounts}
        categories={categories}
        tags={tags}
        rules={rules}
        resultCount={filtered.length}
        baseCurrency={baseCurrency}
        dateOwnedByCalendar={dateOwnedByView}
        customRange={customRange}
        onCustomRange={writeCustomRange}
        onClearRange={clearRange}
        urlRangeActive={foreignRange}
        {...(datePresetLabels && { datePresetLabels })}
      />
    </div>
  );
}
