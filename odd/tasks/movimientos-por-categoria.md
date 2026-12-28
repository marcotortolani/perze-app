# Movimientos: vista "Por categoría" (#133)

Una vista de gasto por categoría en `/transactions`, junto a Calendario e Historial, que respeta los filtros activos.
Rama: `ticket-133-feat-perze-movimientos-vista-por-categor`. Entrega: una sola rama/PR contra `test`.

## Specs

- S1 "En la página de Movimientos, además de Calendario e Historial, una vista de gastos por categoría para analizar lo que dejan los filtros activos."
- S2 "La vista respeta todos los filtros activos y se ve en 375 y 1440". Los filtros: "período, rango custom, cuentas por moneda, categorías por padre con sus hijas desde #128", más etiquetas, recurrentes, pendientes, tipo, `?payee=` y el scope Personal/Compartido.
- S3 "consumo con `classifyConsumption`, no inline"; "excluir `needs_fx` y mostrar el conteo"; "Agregados sin `needs_fx`, con el conteo visible".
- S4 "gráficos en SVG propio (`src/design-system/charts/`), con paleta de 5 slots más "Otros" y el toggle "ver como tabla"."
- S5 "Ranking por categoría padre con monto y % del total, y entrada a las subcategorías."
- S6 "Al tocar una categoría se filtra la lista de movimientos (search param)."
- S7 Solo gasto (Marco, 1A). Con el filtro Tipo en algo que no es gasto, la vista avisa que no hay gastos para mostrar.
- S8 "Mínimo de historial: 1 período cerrado", medido sobre el historial del hogar (Marco, 2A): con uno cerrado funciona con cualquier filtro, incluido el mes en curso; antes muestra cuánto falta.
- S9 "Tests unitarios del agregado y e2e en demo".

## Design

### URL

- `?view=categories` abre la vista (mismo param que calendario e historial, así que son excluyentes).
- `?cat=<id de categoría padre | none>` enfoca una categoría (`none` = sin categoría). `?sub=<id>` enfoca una categoría exacta dentro de `cat`; si `sub === cat` es el gasto cargado directo en el padre.
- Se usan params propios y NO `?category=`: ese es el deep link del buscador, siembra `filters` y fuerza `datePreset: "all"`, lo que cambiaría el período que se está analizando.
- `useCategoriesView()` en `use-calendar-view.ts`, `push` con `{ scroll: false }` y conservando los demás params. Abrir: `view=categories`, borra `tx`, no toca `from`/`to`. Cerrar: borra solo `view`; el foco queda aplicado con su chip removible en la lista (mismo criterio que el período del Historial). Tocar un padre: set `cat`, borra `sub` y `tx`. Tocar una sub: set `sub` (tocarla otra vez la quita), borra `tx`. Volver a todas: borra `cat` y `sub`.
- `openCalendar` y `openHistory` borran `cat`/`sub`: el heatmap y el historial no conocen el foco y mostrarían otra cosa que la lista.

### Rango de fecha compartido

El rango efectivo de la lista (rango custom > `from`/`to` > preset) se calcula hoy inline en `TransactionsListContent`. Extraerlo a una función pura en `src/features/movements/` y usarla en la lista y en el panel, sin cambiar el comportamiento de la lista.

### Agregado: `src/lib/analytics/category-breakdown.ts`

- `categoryBreakdown(transactions, parentById)`: reutiliza `expenseByCategory` (extraer lo mínimo si los límites de fecha estorban) y agrupa por padre. Devuelve total, `excludedCount` y raíces ordenadas de mayor a menor, cada una con sus partes (hijas y gasto directo del padre). Todo en `bigint`.
- Un `categoryId` nulo o que no resuelve a ninguna fila va a "Sin categoría" (`none`): cuenta en el total y en los porcentajes.
- Porcentaje con aritmética `bigint`, entero, y "<1 %" cuando es mayor que cero y redondea a 0. Sin `toFixed`.
- `matchesCategoryFocus(tx, focus, parentById)`: solo `kind === "expense"` (también los que no tienen cotización, que la lista muestra como pendientes), para que el total de la lista coincida con la fila tocada. Se aplica en la lista además de `filters`.
- `parentById` incluye archivadas y borradas (`categoriesRepo.listForLabels`, misma query key que `useCategoryDirectory`).

### Panel: `TransactionsCategoriesPanel.tsx`

- Mismo lugar, ancho y estados que `TransactionsHistoryPanel`: columna derecha en desktop, dentro del scroller en mobile.
- Orden: chips de filtros activos (`TransactionsHistoryFilterChips`), `NeedsFxBanner` (`variant="excluded"`), `ChartCard` con `Donut` (total al centro) y tabla `DataList` (categoría, monto, %), y las filas.
- El gráfico muestra las 5 mayores más "Otros". Las filas muestran TODAS las categorías: `ListRow` con el ícono sobre el color de su slot (de la sexta en adelante, `--data-other`), % en `meta`, `<Amount>` en `value` y chevron. Las filas son la leyenda.
- Con `cat`: encabezado para volver a todas, nombre y total de la categoría, y el mismo gráfico, tabla y filas para sus partes, con % sobre esa categoría y conteo `needs_fx` de esa categoría. El ranking de base se calcula sin el foco, así que los porcentajes no se mueven al tocar. La sub elegida se resalta como la fila elegida del Historial y lleva `aria-current`.
- Con una sola entrada no se dibuja el gráfico.
- Estados: cargando, error, sin gastos con estos filtros (con acción para quitar filtros), tipo distinto de gasto (con acción para ver gastos), foco sin gastos y mínimo de historial (`closedPeriodsCount` + `daysUntilPeriodCloses`).
- Sin violeta de selección, sin verde/rojo, targets de 44 px o más, textos en es/en/pt.

### Lista

Tercer chip "Por categoría" (ícono `pie`) igual a los otros dos; chip removible con el nombre de la categoría enfocada; la acción "limpiar" del estado vacío también quita el foco.

## Tasks

- [x] T1 (S1-S9) Vista completa con tests unitarios, e2e en demo, textos, `CHANGELOG.md`, `CHANGELOG-PUBLIC.md` y versión 0.66.0 — ruta: worker (el contexto del padre pasó el límite).
- [x] T2 (S2, S4) Capturas en demo a 375×812 y 1440×900 revisadas — ruta: inline.

## Log

- L1 Pedido original: tarjeta #133, https://trello.com/c/30GboKKw. "En la página de Movimientos, además de Calendario e Historial, una vista de gastos por categoría para analizar lo que dejan los filtros activos."
- L2 Marco, en la tarjeta: "1. opcion A y 2. opcion A" (1A solo gasto; 2A mínimo sobre el historial del hogar).
- L3 Entrega: una sola rama; la factory abre el PR.
- L4 Checks: `pnpm lint` 0 errores, `tsc` limpio, 2926 tests, `pnpm build` ok; e2e de las tres vistas de `/transactions` en demo, 26 de 27. El que falla (`transactions-history.spec.ts` › Categorías se despliegan inline, #128) también falla en la base `c938b22`: su selector `/^Supermercado/` coincide con filas de la lista.
- L5 Capturas revisadas a 375×812 y 1440×900, claro y oscuro, sin desborde horizontal. Ajuste: el nombre de la fila usa hasta dos líneas y las subcategorías no llevan chevron.
- L6 Verificador independiente (ítem 3, código compartido): 5.400 combinaciones de rango y 75 de `expenseByCategory` contra la base, sin diferencias. Marcó tres puntos que se dejan como están: un rango custom sin gastos no ofrece "Quitar filtros" (el rango ya tiene su chip removible); el toggle de `ChartCard` mide 32 px (componente compartido, anterior a este ticket); un hogar sin ningún movimiento muestra en mobile la bienvenida, igual que en Calendario e Historial.
- L7 Commits: `7ef07d0` (vista completa, T1 y T2) y `14d48bf` (corrección de la revisión nativa: si falla la lectura de categorías, el panel y la lista ofrecen reintentar o quitar el foco). Revisión nativa aprobada. Unas 1.150 líneas en un solo PR: la vista, sus tests y sus textos son un único comportamiento, y la factory abre un PR por tarjeta.
