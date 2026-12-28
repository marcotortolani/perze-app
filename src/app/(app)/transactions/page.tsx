"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { usePageHeader } from "@/design-system";
import { Modal } from "@/components/modal";
import { MasterDetailSplit } from "@/components/master-detail-split";
import { PageEnter } from "@/components/motion";
import { useIsDesktop, SPLIT_BREAKPOINT } from "@/hooks/use-is-desktop";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useScopedTransactions } from "@/hooks/use-scoped-transactions";
import { useTransactionTagsFor } from "@/hooks/use-transaction-tags";
import { defaultMovementsFilters, type MovementsFilters } from "@/features/movements/MovementsFiltersSheet";
import { matchesNonDateFilters } from "@/features/movements/filter-predicate";
import { monthRange } from "@/features/movements/calendar-scope";
import { MovementsListContent } from "./TransactionsListContent";
import { TransactionDetailContent } from "./TransactionDetailContent";
import { TransactionsDetailEmpty } from "./TransactionsDetailEmpty";
import { TransactionsMonthCalendar } from "./TransactionsMonthCalendar";
import { TransactionsHistoryPanel } from "./TransactionsHistoryPanel";
import { TransactionsCategoriesPanel } from "./TransactionsCategoriesPanel";
import { useCalendarView, useCategoriesView, useHistoryView } from "./use-calendar-view";

/**
 * Registra el header del shell para el detalle abierto en desktop (el botón
 * de volver, que deselecciona el movimiento).
 *
 * Vive en un componente propio, montado solo cuando corresponde, porque
 * `usePageHeader` no se puede llamar condicionalmente y porque
 * `MovementsListContent` también lo llama: los dos escriben el mismo config en
 * cada render, sin cleanup (ver `design-system/nav/page-header-context.tsx`),
 * así que gana el último efecto en correr. Montado DESPUÉS de la lista en el
 * JSX, ese último es este — que es lo que se quiere cuando hay un movimiento
 * seleccionado. En mobile no se monta: ahí el detalle va adentro de `Modal`,
 * que tapa el header del shell y dibuja su propio botón de volver.
 */
function DetailHeaderBridge({ backLabel, onClose }: { backLabel: string; onClose: () => void }) {
  usePageHeader({ onBack: onClose, backLabel });
  return null;
}

/**
 * D1/D2 + D3 — lista de movimientos y detalle del movimiento seleccionado.
 *
 * El detalle se selecciona con un search param (`/transactions?tx=<id>`), NO
 * con una ruta propia. Antes era `/transactions/[id]` interceptado por un slot
 * paralelo `@detail`, con los mismos dos problemas que ya se corrigieron en
 * `/accounts` (ver la nota larga en `accounts/page.tsx`):
 *
 * 1. Next.js 16 tiene un bug abierto (vercel/next.js#91265) por el que las
 *    rutas interceptoras acumulan un marcador `(.)` en cada actualización de
 *    HMR, hasta que el server tira `Invalid interception route` y fuerza una
 *    recarga completa de página.
 * 2. Y, con o sin ese bug, elegir un movimiento era una navegación de ruta
 *    —con el desmontaje de layout que eso implica— aunque visualmente solo
 *    cambiara una columna. Pasar de un movimiento a otro parpadeaba.
 *
 * Con un param, elegir un movimiento es un cambio de estado en la misma
 * pantalla: la lista nunca se desmonta (conserva su scroll y sus filtros) y no
 * hay ninguna ruta interceptora que pueda acumular nada.
 *
 * Editar sigue siendo una ruta de verdad (`/transactions/[id]/edit`), igual
 * que en cuentas: es una pantalla completa, no una selección.
 *
 * Se abre con `push` (no `replace`) para que el botón atrás del navegador —y
 * el de Android en la PWA— cierre el detalle. Cerrar es siempre
 * `router.back()`, simétrico.
 */
export default function MovementsPage() {
  const t = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isSplit = useIsDesktop(SPLIT_BREAKPOINT);
  const calendarView = useCalendarView();
  const historyView = useHistoryView();
  const categoriesView = useCategoriesView();
  const { data: household } = useCurrentHousehold();
  // Acotado al mes que el calendario está mostrando — es lo único que el
  // heatmap necesita (`heatmapTransactions` más abajo), no el historial
  // completo de la household. Se calcula siempre, esté el calendario
  // abierto o no: es barato (un mes) y evita agregar un toggle `enabled`.
  // `useScopedTransactions`, no `useTransactions` a secas: el heatmap tiene
  // que pintar exactamente el mismo conjunto que la lista, que además
  // filtra por el switch Personal/Compartido/Todo — si no, un movimiento
  // cuya cuenta no matchea el scope activo pinta el día pero no aparece al
  // tocarlo (visto como "actividad fantasma" cuando en realidad es un
  // desacople de filtros, no un caché sucio).
  const heatmapMonthRange = monthRange(calendarView.scope.month);
  const { data: transactions } = useScopedTransactions(household?.id, heatmapMonthRange);

  const txId = searchParams.get("tx");

  /**
   * Los filtros viven ACÁ y no adentro de la lista porque tienen dos
   * consumidores: la lista, que decide qué filas muestra, y el heatmap del
   * calendario, que pinta el gasto por día **bajo los filtros activos**. Con el
   * estado adentro de la lista, filtrar por una categoría listaba una cosa y
   * pintaba otra — el color decía "gastaste esto" cuando en realidad decía
   * "gastaste esto en todo".
   *
   * Solo sube el estado; la lista sigue derivando lo suyo. El criterio
   * compartido es `matchesNonDateFilters`, no una copia en cada lado.
   */
  const [filters, setFilters] = useState<MovementsFilters>(defaultMovementsFilters());

  // Prefiltros que llegan por deep link: del home (`?kind=`, `?pending=`) y del
  // buscador flotante (`?category=`/`?tag=`). Suben con el estado que sincronizan.
  const categoryIdParam = searchParams.get("category");
  const tagIdParam = searchParams.get("tag");
  const kindParam = searchParams.get("kind");
  const pendingFxParam = searchParams.get("pending");
  const payeeIdParam = searchParams.get("payee");
  useEffect(() => {
    if (!categoryIdParam && !tagIdParam && !kindParam && !pendingFxParam) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincronización genuina con el querystring de un deep link: el param SIEMBRA el filtro y después el usuario es dueño de él desde el sheet, así que no es derivable en el render. Mismo caso que el `?search=1` de `(app)/app-shell.tsx`.
    setFilters((f) => {
      const nextCategoryIds = categoryIdParam && !f.categoryIds.includes(categoryIdParam) ? [categoryIdParam] : f.categoryIds;
      const nextTagIds = tagIdParam && !f.tagIds.includes(tagIdParam) ? [tagIdParam] : f.tagIds;
      const nextKind = kindParam === "expense" || kindParam === "income" || kindParam === "investing" || kindParam === "transfer" || kindParam === "adjustment" ? kindParam : f.kind;
      const nextOnlyPending = pendingFxParam === "1" ? true : f.onlyPending;
      // El default de `/transactions` es "este mes" (evita traer el
      // historial completo en la apertura normal), pero un deep link a una
      // categoría/tag/pendientes específica desde el buscador o el home
      // quiere decir "mostrame TODO lo que coincide", no solo este mes —
      // si no, tocar una categoría desde el buscador global escondería sus
      // movimientos de otros meses sin ningún aviso.
      if (nextCategoryIds === f.categoryIds && nextTagIds === f.tagIds && nextKind === f.kind && nextOnlyPending === f.onlyPending && f.datePreset === "all") return f;
      return { ...f, categoryIds: nextCategoryIds, tagIds: nextTagIds, kind: nextKind, onlyPending: nextOnlyPending, datePreset: "all" };
    });
  }, [categoryIdParam, tagIdParam, kindParam, pendingFxParam]);

  const { data: transactionTagLinks } = useTransactionTagsFor((transactions ?? []).map((tx) => tx.id));
  const tagIdsByTx = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const link of transactionTagLinks ?? []) {
      map.set(link.transactionId, [...(map.get(link.transactionId) ?? []), link.tagId]);
    }
    return map;
  }, [transactionTagLinks]);

  /** Lo que alimenta el heatmap: todos los filtros MENOS la fecha. */
  const heatmapTransactions = useMemo(
    () => (transactions ?? []).filter((tx) => matchesNonDateFilters(tx, filters, tagIdsByTx, payeeIdParam)),
    [transactions, filters, tagIdsByTx, payeeIdParam]
  );

  /**
   * El heatmap respeta los filtros activos pero NO el rango de fecha: si se
   * filtrara por el rango, elegir un día apagaría el resto del mes y la
   * visualización se borraría a sí misma.
   */
  const calendar = calendarView.open ? (
    <TransactionsMonthCalendar
      month={calendarView.scope.month}
      selectedDay={calendarView.scope.day}
      transactions={heatmapTransactions}
      baseCurrency={household?.baseCurrency ?? "UYU"}
      onMonthChange={calendarView.changeMonth}
      onSelectDay={calendarView.selectDay}
    />
  ) : null;

  // `?payee=` no vive en `filters`: quitarlo es borrar el param, conservando los demás (mismo criterio que el resto de la URL).
  const clearPayee = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("payee");
    const query = next.toString();
    router.push(query ? `/transactions?${query}` : "/transactions", { scroll: false });
  };

  const historyPanel = historyView.open ? (
    <TransactionsHistoryPanel
      selectedPeriod={historyView.selectedPeriod}
      periodStartDay={historyView.periodStartDay}
      view={historyView.view}
      onViewChange={historyView.setView}
      onSelectPeriod={historyView.selectPeriod}
      filters={filters}
      onFiltersChange={setFilters}
      payeeId={payeeIdParam}
      onClearPayee={clearPayee}
    />
  ) : null;

  const categoriesPanel = categoriesView.open ? (
    <TransactionsCategoriesPanel
      focus={categoriesView.focus}
      onSelectCategory={categoriesView.selectCategory}
      onToggleSubcategory={categoriesView.toggleSubcategory}
      onClearFocus={categoriesView.clearFocus}
      filters={filters}
      onFiltersChange={setFilters}
      payeeId={payeeIdParam}
      onClearPayee={clearPayee}
    />
  ) : null;

  // Calendario e historial se pelean la misma columna que el detalle — y
  // entre ellos no hay pelea posible: `view` es UN param, así que abrir uno
  // cierra el otro por construcción (ver `use-calendar-view.ts`).
  const rightPanel = calendar ?? historyPanel ?? categoriesPanel;

  // En escritorio los dos viven en la segunda columna, así que no bajan
  // como slot; en mobile y tablet van adentro del scroller de la lista,
  // arriba de las filas.
  const list = (
    <MovementsListContent
      calendarOpen={calendarView.open}
      calendarSlot={isSplit ? undefined : calendar}
      historyOpen={historyView.open}
      historySlot={isSplit ? undefined : historyPanel}
      categoriesOpen={categoriesView.open}
      categoriesSlot={isSplit ? undefined : categoriesPanel}
      filters={filters}
      onFiltersChange={setFilters}
    />
  );
  // `key`: al cambiar de movimiento se remonta el detalle, así el estado local
  // (el sheet de resolver cotización) no se arrastra de uno al otro.
  const detail = txId ? <TransactionDetailContent key={txId} id={txId} /> : null;

  if (!isSplit) {
    return (
      <>
        {list}
        {detail ? <Modal contained>{detail}</Modal> : null}
      </>
    );
  }

  /**
   * La segunda columna la pelean el detalle, el calendario y el historial, y
   * gana el detalle: se llegó a ese movimiento DESDE el día del calendario o
   * un mes del historial, el alcance sigue aplicado a la lista de la
   * izquierda y esa lista sigue visible con la fila resaltada. Cerrar el
   * detalle es `router.back()`, que restaura `view=calendar`/`view=history`
   * sin ningún código extra porque el param nunca se perdió.
   *
   * El swap lo anima `DetailPanelTransition` con solo ampliar su
   * `transitionKey` a los valores que hagan falta — cero maquinaria nueva.
   */
  return (
    <>
      <MasterDetailSplit
        left={list}
        size="wide"
        transitionKey={txId ?? "__placeholder"}
        right={
          /**
           * `transitionKey` cambia solo cuando cambia el DETALLE, no cuando se
           * prende el calendario o el historial. No es una simplificación:
           * meter todos los estados en el mismo `AnimatePresence mode="wait"`
           * lo deja trabado — la salida del estado vacío no resuelve nunca y
           * el hijo nuevo no llega a montarse, así que el panel no aparecía.
           * `mode="wait"` está para que los paneles no se superpongan en el
           * mismo track del grid, y esa razón sigue valiendo para el detalle;
           * calendario e historial, que ocupan el mismo lugar que el estado
           * vacío, entran con su propia animación de montaje (`PageEnter`).
           */
          detail ?? (rightPanel ? <PageEnter style={{}}>{rightPanel}</PageEnter> : <TransactionsDetailEmpty />)
        }
      />
      {txId ? <DetailHeaderBridge backLabel={t("transactions.detail.back")} onClose={() => router.back()} /> : null}
    </>
  );
}
