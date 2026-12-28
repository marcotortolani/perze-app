"use client";

import { useCallback, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CUSTOM_RANGE_PARAM } from "@/features/movements/custom-range";
import { dayRange, monthRange, periodKeyFromParams, scopeFromParams, type CalendarScope, type DateRange } from "@/features/movements/calendar-scope";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import type { CategoryFocus } from "@/lib/analytics/category-breakdown";
import { periodBoundsAt } from "@/lib/analytics/history";
import { parseHistoryView, type HistoryPeriod, type HistoryViewMode } from "@/lib/analytics/history-series";

/** El foco de "Por categoría" (#133): calendario e historial no lo conocen y mostrarían otra cosa que la lista. */
function deleteCategoryFocus(params: URLSearchParams) {
  params.delete("cat");
  params.delete("sub");
}

/**
 * La vista de calendario de `/transactions`, leída y escrita desde la URL.
 *
 * Existe para que las DOS puntas que la necesitan —la lista, que dibuja el
 * chip y el alcance, y `page.tsx`, que decide en qué columna va la grilla—
 * hablen exactamente el mismo idioma sin pasarse nada por props. Las dos
 * derivan el alcance del mismo lugar (`from`/`to`), así que no existe el estado
 * intermedio que podría desincronizarlas.
 *
 * **Toda navegación es `push`, nunca `replace`.** Abrir el calendario, elegir
 * un día y cambiar de mes son pasos que el botón atrás —el del navegador y el
 * de Android en la PWA— tiene que poder deshacer, igual que abrir el detalle
 * de un movimiento. `{ scroll: false }` para que la lista no salte al tope.
 *
 * Y siempre se conservan los demás params: acá se llega con filtros puestos
 * desde el home (`?kind=`, `?pending=`) y desde el buscador (`?category=`,
 * `?payee=`). Armar la URL de cero los borraría.
 */
export interface CalendarView {
  /** `true` si la vista de calendario está activa. */
  open: boolean;
  /** Mes visible y día elegido, derivados de `from`/`to`. */
  scope: CalendarScope;
  openCalendar: () => void;
  closeCalendar: () => void;
  /** `null` deselecciona el día y vuelve al mes entero. */
  selectDay: (day: string | null) => void;
  changeMonth: (month: string) => void;
}

export function useCalendarView(): CalendarView {
  const router = useRouter();
  const searchParams = useSearchParams();

  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");
  const open = searchParams.get("view") === "calendar";

  // `useMemo` con `searchParams`: `new Date()` en cada render daría una
  // referencia nueva, pero el alcance solo depende de los params salvo cuando
  // NO hay `from`, y ahí lo único que se usa del reloj es el mes corriente.
  const scope = useMemo(() => scopeFromParams(fromParam, toParam, new Date()), [fromParam, toParam]);

  const push = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const next = new URLSearchParams(searchParams);
      mutate(next);
      const query = next.toString();
      router.push(query ? `/transactions?${query}` : "/transactions", { scroll: false });
    },
    [router, searchParams]
  );

  // Elegir un día/mes del calendario reemplaza el rango personalizado (#123): sin borrar `range`, el rango viejo seguiría mandando.
  const applyRange = (params: URLSearchParams, range: DateRange) => {
    params.delete(CUSTOM_RANGE_PARAM);
    params.set("from", range.from);
    params.set("to", range.to);
  };

  /**
   * Abrir el calendario DESELECCIONA el movimiento abierto.
   *
   * La segunda columna del split tiene un solo ocupante y gana la última
   * acción explícita del usuario. Antes el detalle ganaba siempre: con un
   * movimiento abierto, tocar el chip no mostraba nada —el calendario
   * quedaba tapado— y no había forma de salir, porque el chip ya estaba
   * "encendido" y volver a tocarlo lo apagaba sin devolver el calendario.
   *
   * Esto no rompe el camino inverso, que es el que motivaba la regla vieja:
   * llegar a un movimiento DESDE un día del calendario sigue mostrando el
   * detalle, y el rango del día sigue filtrando la lista de la izquierda.
   *
   * **Arranca SIEMPRE en el mes real de hoy, nunca en `scope.month`.** El
   * calendario es un explorador mes a mes libre — la gracia de tocar
   * "Calendario" es poder recorrer cualquier mes sin quedar atado a nada.
   * Si tomara `scope.month` (derivado de `from`/`to`), heredaría el período
   * que haya dejado aplicado el historial: `closeHistory()` deja `from`/`to`
   * puestos a propósito (el chip de período tiene que sobrevivir a cerrar el
   * panel), así que abrir el calendario después de haber elegido "agosto"
   * en el historial abría el calendario YA acotado a agosto — el mismo
   * `from`/`to` que el chip mostraba, pero ahora gobernando el calendario en
   * vez de solo la lista. Arrancar siempre en el mes de hoy es además el
   * mismo comportamiento que ya tenía cualquier apertura de calendario antes
   * de que existiera el historial: `closeCalendar()` borra `from`/`to`, así
   * que reabrirlo siempre caía en el mes real por la misma vía.
   */
  const openCalendar = useCallback(() => {
    push((params) => {
      params.set("view", "calendar");
      params.delete("tx");
      deleteCategoryFocus(params);
      applyRange(params, monthRange(scopeFromParams(null, null, new Date()).month));
    });
  }, [push]);

  // Cerrar borra también el rango: el calendario ES el selector de fecha
  // mientras está abierto, así que al salir la lista vuelve a mandar con su
  // preset, no con el mes que quedó puesto.
  const closeCalendar = useCallback(() => {
    push((params) => {
      params.delete("view");
      params.delete("from");
      params.delete("to");
      params.delete(CUSTOM_RANGE_PARAM);
    });
  }, [push]);

  const selectDay = useCallback(
    (day: string | null) => {
      push((params) => applyRange(params, day ? dayRange(day) : monthRange(scope.month)));
    },
    [push, scope.month]
  );

  // Cambiar de mes deselecciona el día por construcción: el rango pasa a ser
  // el del mes entero, y `scopeFromParams` lee eso como "sin día elegido".
  const changeMonth = useCallback(
    (month: string) => {
      push((params) => applyRange(params, monthRange(month)));
    },
    [push]
  );

  return { open, scope, openCalendar, closeCalendar, selectDay, changeMonth };
}

/**
 * La vista de historial de `/transactions` — mismo contrato de URL que
 * `useCalendarView` (un solo param `view`, que por eso solo puede valer
 * `"calendar"` O `"history"` nunca los dos), pero con una diferencia
 * deliberada: acá cerrar el panel NO borra `from`/`to`.
 *
 * El calendario ES el selector de fecha mientras está abierto (cerrarlo sin
 * limpiar el rango dejaría un mes "fantasma" gobernando la lista sin
 * ninguna UI que lo explique). El historial es distinto: elegir un mes es
 * una ACCIÓN — "aplicá este período a mis filtros" — no un modo de
 * exploración transitorio. Cerrar el panel es solo dejar de mirar la lista
 * de meses; el período elegido se queda aplicado, con su propio chip
 * removible en la lista (ver `TransactionsListContent`).
 */
export interface HistoryView {
  /** `true` si el panel de historial está activo. */
  open: boolean;
  /**
   * El período del household (día de cierre) que `from`/`to` representan, SOLO si son
   * exactamente sus límites — un día suelto o un rango arbitrario no cuentan. Con cierre 1
   * es el mes calendario, como antes.
   */
  selectedPeriod: HistoryPeriod | null;
  /** Día de cierre del household, para nombrar los períodos. */
  periodStartDay: number;
  /** Vista del gráfico (`?hview=`, sin param = balance). No filtra la lista. */
  view: HistoryViewMode;
  setView: (view: HistoryViewMode) => void;
  openHistory: () => void;
  closeHistory: () => void;
  selectPeriod: (period: HistoryPeriod) => void;
}

export function useHistoryView(): HistoryView {
  const router = useRouter();
  const searchParams = useSearchParams();

  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");
  const open = searchParams.get("view") === "history";
  const { data: household } = useCurrentHousehold();
  const periodStartDay = household?.periodStartDay || 1;
  const view = parseHistoryView(searchParams.get("hview"));
  const selectedPeriod = useMemo<HistoryPeriod | null>(() => {
    const key = periodKeyFromParams(fromParam, toParam, periodStartDay);
    if (key === null || !fromParam) return null;
    const { start, end } = periodBoundsAt(periodStartDay, new Date(fromParam), 0);
    return { key, start, end };
  }, [fromParam, toParam, periodStartDay]);

  const push = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const next = new URLSearchParams(searchParams);
      mutate(next);
      const query = next.toString();
      router.push(query ? `/transactions?${query}` : "/transactions", { scroll: false });
    },
    [router, searchParams]
  );

  // A diferencia de `openCalendar`, NO toca `from`/`to`: abrir el panel es
  // solo elegir QUÉ se ve en la columna derecha, no un alcance nuevo. Sigue
  // deseleccionando el movimiento abierto por la misma razón que el
  // calendario — la columna tiene un solo ocupante.
  const openHistory = useCallback(() => {
    push((params) => {
      params.set("view", "history");
      params.delete("tx");
      deleteCategoryFocus(params);
    });
  }, [push]);

  // Solo borra `view` y `hview` — el período elegido (si lo hay) se queda
  // aplicado a la lista. Ver la nota del tipo.
  const closeHistory = useCallback(() => {
    push((params) => {
      params.delete("view");
      params.delete("hview");
    });
  }, [push]);

  const setView = useCallback(
    (mode: HistoryViewMode) => {
      push((params) => {
        if (mode === "balance") params.delete("hview");
        else params.set("hview", mode);
      });
    },
    [push]
  );

  const selectPeriod = useCallback(
    (period: HistoryPeriod) => {
      push((params) => {
        params.set("view", "history");
        params.delete(CUSTOM_RANGE_PARAM);
        params.set("from", period.start.toISOString());
        params.set("to", period.end.toISOString());
      });
    },
    [push]
  );

  return { open, selectedPeriod, periodStartDay, view, setView, openHistory, closeHistory, selectPeriod };
}

/**
 * La vista "Por categoría" (#133): `?view=categories`, con el foco en `?cat=<padre | none>` y
 * `?sub=<categoría exacta>`. No toca `from`/`to` (analiza lo que la lista ya muestra) y usa params
 * propios, no `?category=`, que es el deep link del buscador y fuerza el período a "todo".
 */
export interface CategoriesView {
  open: boolean;
  focus: CategoryFocus | null;
  openCategories: () => void;
  /** Solo cierra el panel: el foco queda aplicado a la lista, con su chip. */
  closeCategories: () => void;
  selectCategory: (id: string) => void;
  /** Tocar la subcategoría ya elegida la quita. */
  toggleSubcategory: (id: string) => void;
  clearFocus: () => void;
}

export function useCategoriesView(): CategoriesView {
  const router = useRouter();
  const searchParams = useSearchParams();

  const open = searchParams.get("view") === "categories";
  const cat = searchParams.get("cat");
  const sub = searchParams.get("sub");
  const focus = useMemo<CategoryFocus | null>(() => (cat ? { cat, sub } : null), [cat, sub]);

  const push = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const next = new URLSearchParams(searchParams);
      mutate(next);
      const query = next.toString();
      router.push(query ? `/transactions?${query}` : "/transactions", { scroll: false });
    },
    [router, searchParams]
  );

  const openCategories = useCallback(() => {
    push((params) => {
      params.set("view", "categories");
      params.delete("tx");
    });
  }, [push]);

  const closeCategories = useCallback(() => push((params) => params.delete("view")), [push]);

  const selectCategory = useCallback(
    (id: string) => {
      push((params) => {
        params.set("cat", id);
        params.delete("sub");
        params.delete("tx");
      });
    },
    [push]
  );

  const toggleSubcategory = useCallback(
    (id: string) => {
      push((params) => {
        if (params.get("sub") === id) params.delete("sub");
        else params.set("sub", id);
        params.delete("tx");
      });
    },
    [push]
  );

  const clearFocus = useCallback(() => push(deleteCategoryFocus), [push]);

  return { open, focus, openCategories, closeCategories, selectCategory, toggleSubcategory, clearFocus };
}
