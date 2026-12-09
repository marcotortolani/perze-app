"use client";

import { Fragment, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button, Chip, Icon, ListRow, Sheet, Switch } from "@/design-system";
import { MonthCalendar } from "@/design-system/charts";
import { formatMonthYearHeading, type Locale } from "@/i18n/formatting";
import { shiftMonth } from "@/lib/dates/capture-date";
import { todayIso } from "@/lib/dates/today";
import { useWeekStartsOn } from "@/stores/format-preferences-store";
import type { AccountRow, CategoryRow, RecurringRuleRow, TagRow } from "@/lib/db/schema";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { formatDayWithYear, orderDayRange, type DayRange } from "./custom-range";
import { groupAccountsByCurrency, groupCategoriesByParent, groupCategoryIds, hasCategoryHierarchy, toggleAll } from "./group-filter-options";

export type DatePreset = "all" | "today" | "this-month" | "last-month" | "last-7" | "last-30" | "this-year" | "last-year";
export type KindFilter = "all" | "expense" | "income" | "investing" | "transfer" | "adjustment";

export interface MovementsFilters {
  datePreset: DatePreset;
  kind: KindFilter;
  accountIds: string[];
  categoryIds: string[];
  tagIds: string[];
  recurringIds: string[];
  onlyPending: boolean;
}

export function defaultMovementsFilters(): MovementsFilters {
  // "this-month", no "all": abrir `/transactions` sin acotar escaneaba y
  // filtraba TODO el historial de la household en cada visita, cuando la
  // gran mayoría de las aperturas solo quieren ver el mes en curso — ver
  // `/transactions/history` para navegar meses/años anteriores.
  return { datePreset: "this-month", kind: "all", accountIds: [], categoryIds: [], tagIds: [], recurringIds: [], onlyPending: false };
}

/**
 * `dateOwnedByCalendar`: con la vista de calendario abierta el rango lo manda
 * el mes o el día elegido en la grilla, que se escribe en los params
 * `from`/`to` y le gana al preset (ver `calendar-scope.ts`). Contar el preset
 * ahí sería contar un filtro que no está haciendo nada.
 *
 * El preset cuenta como activo cuando no es "this-month", que es el default
 * de `defaultMovementsFilters()` — no "all". Contar "all" como inactivo
 * mostraría el badge encendido apenas se abre la pantalla.
 */
export function countActiveFilters(f: MovementsFilters, dateOwnedByCalendar = false, customRangeActive = false): number {
  let n = 0;
  // Un rango personalizado vive en la URL y le gana al preset: cuenta como un filtro de fecha activo (#123).
  if (!dateOwnedByCalendar && (f.datePreset !== "this-month" || customRangeActive)) n += 1;
  if (f.kind !== "all") n += 1;
  if (f.accountIds.length > 0) n += 1;
  if (f.categoryIds.length > 0) n += 1;
  if (f.tagIds.length > 0) n += 1;
  if (f.recurringIds.length > 0) n += 1;
  if (f.onlyPending) n += 1;
  return n;
}

export interface MovementsFiltersSheetProps {
  open: boolean;
  onClose: () => void;
  filters: MovementsFilters;
  onChange: (filters: MovementsFilters) => void;
  accounts: AccountRow[];
  categories: CategoryRow[];
  tags: TagRow[];
  rules: RecurringRuleRow[];
  resultCount: number;
  /** Moneda base del hogar: su grupo de cuentas va primero. */
  baseCurrency?: string;
  /**
   * Oculta la sección de período. Con el calendario abierto el rango sale de
   * la grilla y le gana al preset, así que dejar los chips visibles sería una
   * mentira: se toca "último mes" y no pasa nada.
   */
  dateOwnedByCalendar?: boolean;
  /**
   * Con día de cierre distinto de 1, "Este mes"/"Mes pasado" son un rango que cruza meses: la
   * pantalla pasa el rango ya formateado ("25 nov – 24 dic") para mostrarlo en el chip (#117).
   */
  datePresetLabels?: Partial<Record<"this-month" | "last-month", string>>;
  /**
   * Rango personalizado vigente (días inclusivos), leído de `from`/`to` en la URL; `null` si no hay.
   * Con rango puesto ningún preset figura elegido, porque la URL le gana al preset.
   */
  customRange?: DayRange | null;
  /** Escribe (o con `null` borra) el rango personalizado en la URL. Lo llama también cualquier preset: elegir uno lo reemplaza. */
  onCustomRange?: (range: DayRange | null) => void;
}

/**
 * "Desde"/"Hasta": calendario de mes en un `Sheet` propio, sin límite al pasado y hasta hoy (un rango
 * de reporte no mira el futuro). Mismo patrón que "Otra fecha" de `DetailsSheet`; no se reutiliza ese
 * componente porque está atado al tope de captura (hoy + 31) y a sus textos.
 */
function RangeDateSheet({ open, onClose, title, value, onSelect }: { open: boolean; onClose: () => void; title: string; value: string; onSelect: (day: string) => void }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const weekStartsOn = useWeekStartsOn();
  const today = todayIso();
  const [month, setMonth] = useState(value.slice(0, 7));
  // Cada apertura arranca en el mes de la fecha actual de la fila, no en el último que se navegó.
  useEffect(() => {
    // Sincronización genuina con la apertura, no derivable del render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) setMonth(value.slice(0, 7));
    // `value` se lee solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const [y, m] = month.split("-").map(Number);
  const nextMonth = shiftMonth(month, 1);
  const canNext = nextMonth <= today.slice(0, 7);
  const arrowStyle = { minWidth: 44, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: 0, color: "var(--text-primary)" } as const;
  return (
    <Sheet open={open} title={title} onClose={onClose} height={520}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <button type="button" aria-label={t("capture.details_sheet.prevMonth")} onClick={() => setMonth(shiftMonth(month, -1))} style={{ ...arrowStyle, cursor: "pointer" }}>
          <Icon name="chevron-left" size={20} />
        </button>
        <span aria-live="polite" style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>
          {formatMonthYearHeading(locale, new Date(y!, m! - 1, 1))}
        </span>
        <button type="button" aria-label={t("capture.details_sheet.nextMonth")} disabled={!canNext} onClick={() => setMonth(nextMonth)} style={{ ...arrowStyle, cursor: canNext ? "pointer" : "not-allowed", opacity: canNext ? 1 : 0.35 }}>
          <Icon name="chevron" size={20} />
        </button>
      </div>
      <MonthCalendar month={month} value={value} weekStartsOn={weekStartsOn} isDisabled={(day) => day > today} onSelect={onSelect} />
    </Sheet>
  );
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/**
 * D2 — recorte deliberado: quedan afuera el rango de monto (doble slider),
 * países, miembros y "con adjunto" — ninguno tiene datos reales para
 * ejercitar todavía en esta versión (household de un solo miembro, sin
 * adjuntos). Fecha, cuentas, categorías, etiquetas, tipo y pendientes sí,
 * porque son los que separan casos reales en el seed de demo. Etiquetas se
 * dibuja debajo de categorías, y solo si el household ya tiene alguna —
 * sin eso, la sección quedaría siempre vacía.
 */
export function MovementsFiltersSheet({ open, onClose, filters, onChange, accounts, categories, tags, rules, resultCount, baseCurrency, dateOwnedByCalendar = false, datePresetLabels, customRange = null, onCustomRange }: MovementsFiltersSheetProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const today = todayIso();
  const currentYear = Number(today.slice(0, 4));
  const [customOpen, setCustomOpen] = useState(false);
  const [editing, setEditing] = useState<"from" | "to" | null>(null);
  const categoryLabel = useCategoryLabel();
  const accountGroups = groupAccountsByCurrency(accounts, baseCurrency);
  const categoryGroups = groupCategoriesByParent(categories);
  const showAccountHeaders = accountGroups.length > 1;
  const showCategoryHeaders = hasCategoryHierarchy(categoryGroups);
  const subtitleStyle = { color: "var(--text-muted)", marginBottom: 6 } as const;
  const chipRow = { display: "flex", gap: 8, flexWrap: "wrap" } as const;

  const DATE_PRESETS: Array<{ id: DatePreset; label: string }> = [
    { id: "today", label: t("movements.filters.date.today") },
    { id: "this-month", label: datePresetLabels?.["this-month"] ?? t("movements.filters.date.thisMonth") },
    { id: "last-month", label: datePresetLabels?.["last-month"] ?? t("movements.filters.date.lastMonth") },
    { id: "last-7", label: t("movements.filters.date.last7") },
    { id: "last-30", label: t("movements.filters.date.last30") },
    { id: "this-year", label: t("movements.filters.date.thisYear") },
    { id: "last-year", label: t("movements.filters.date.lastYear") },
    { id: "all", label: t("movements.filters.date.all") },
  ];

  const showCustom = customOpen || customRange !== null;
  const pickPreset = (id: DatePreset) => {
    setCustomOpen(false);
    onCustomRange?.(null);
    onChange({ ...filters, datePreset: id });
  };
  const pickEdge = (edge: "from" | "to", day: string) => {
    // Sin rango todavía, el primer día toca ambos extremos (un día): la URL siempre queda completa.
    const base = customRange ?? { from: day, to: day };
    onCustomRange?.(edge === "from" ? orderDayRange(day, base.to) : orderDayRange(base.from, day));
    setEditing(null);
  };

  const KIND_PRESETS: Array<{ id: KindFilter; label: string }> = [
    { id: "all", label: t("movements.filters.kindAll") },
    { id: "expense", label: t("capture.kind.expense") },
    { id: "income", label: t("capture.kind.income") },
    { id: "investing", label: t("transactions.list.investing") },
    { id: "transfer", label: t("capture.kind.transfer") },
    { id: "adjustment", label: t("transactions.list.reconciliation") },
  ];

  return (
    <Sheet open={open} title={t("movements.filters.title")} onClose={onClose} height={620}>
      {/* `height: "100%"` llena exacto el contenedor de scroll que ya pone
          `Sheet` — así el único scroll real queda en el hijo de abajo
          (`flex: 1; overflowY: auto`), y los botones (`flexShrink: 0`)
          quedan siempre visibles como footer, sin un segundo scrollbar
          anidado compitiendo con el de `Sheet`. */}
      <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 20, flex: 1, minHeight: 0, overflowY: "auto" }}>
        {dateOwnedByCalendar ? null : (
          <div>
            <p className="t-label" style={{ color: "var(--text-secondary)", marginBottom: 8 }}>
              {t("movements.filters.period")}
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {DATE_PRESETS.map((p) => (
                <Fragment key={p.id}>
                  {/* Personalizado va antes de "Todo": los rangos acotados juntos y el "sin límite" al final. */}
                  {p.id === "all" && onCustomRange ? (
                    <Chip selected={showCustom} onClick={() => setCustomOpen(true)}>
                      {t("movements.filters.date.custom")}
                    </Chip>
                  ) : null}
                  <Chip selected={!showCustom && filters.datePreset === p.id} onClick={() => pickPreset(p.id)}>
                    {p.label}
                  </Chip>
                </Fragment>
              ))}
            </div>
            {showCustom && onCustomRange ? (
              <div style={{ marginTop: 8 }}>
                <ListRow
                  label={t("movements.filters.date.from")}
                  variant="value"
                  value={customRange ? formatDayWithYear(locale, customRange.from, currentYear) : t("movements.filters.date.pick")}
                  onClick={() => setEditing("from")}
                />
                <ListRow
                  label={t("movements.filters.date.to")}
                  variant="value"
                  value={customRange ? formatDayWithYear(locale, customRange.to, currentYear) : t("movements.filters.date.pick")}
                  onClick={() => setEditing("to")}
                />
              </div>
            ) : null}
          </div>
        )}

        <div>
          <p className="t-label" style={{ color: "var(--text-secondary)", marginBottom: 8 }}>
            {t("movements.filters.type")}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {KIND_PRESETS.map((k) => (
              <Chip key={k.id} selected={filters.kind === k.id} onClick={() => onChange({ ...filters, kind: k.id })}>
                {k.label}
              </Chip>
            ))}
          </div>
        </div>

        <div>
          <p className="t-label" style={{ color: "var(--text-secondary)", marginBottom: 8 }}>
            {t("movements.filters.accounts")}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {accountGroups.map((g) => (
              <div key={g.currency} role={showAccountHeaders ? "group" : undefined} aria-labelledby={showAccountHeaders ? `filter-acc-${g.currency}` : undefined}>
                {showAccountHeaders ? (
                  <p id={`filter-acc-${g.currency}`} className="t-caption" style={subtitleStyle}>
                    {g.currency}
                  </p>
                ) : null}
                <div style={chipRow}>
                  {g.accounts.map((a) => (
                    <Chip key={a.id} selected={filters.accountIds.includes(a.id)} onClick={() => onChange({ ...filters, accountIds: toggle(filters.accountIds, a.id) })}>
                      {a.name} · {a.currencyCode}
                    </Chip>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <p className="t-label" style={{ color: "var(--text-secondary)", marginBottom: 8 }}>
            {t("movements.filters.categories")}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {categoryGroups.map((g) => {
              const headerId = g.parent ? `filter-cat-${g.parent.id}` : "filter-cat-loose";
              const ids = groupCategoryIds(g);
              const parent = g.parent;
              const allSelected = ids.every((id) => filters.categoryIds.includes(id));
              return (
                <div key={headerId} role={showCategoryHeaders ? "group" : undefined} aria-labelledby={showCategoryHeaders ? headerId : undefined}>
                  {showCategoryHeaders ? (
                    <p id={headerId} className="t-caption" style={subtitleStyle}>
                      {g.parent ? categoryLabel(g.parent) : t("movements.filters.noSubcategories")}
                    </p>
                  ) : null}
                  <div style={chipRow}>
                    {g.parent ? (
                      <Chip selected={allSelected} onClick={() => onChange({ ...filters, categoryIds: toggleAll(filters.categoryIds, ids) })}>
                        {t("movements.filters.allOfGroup")}
                      </Chip>
                    ) : null}
                    {parent ? (
                      <Chip selected={filters.categoryIds.includes(parent.id)} onClick={() => onChange({ ...filters, categoryIds: toggle(filters.categoryIds, parent.id) })}>
                        {categoryLabel(parent)}
                      </Chip>
                    ) : null}
                    {g.children.map((c) => (
                      <Chip key={c.id} selected={filters.categoryIds.includes(c.id)} onClick={() => onChange({ ...filters, categoryIds: toggle(filters.categoryIds, c.id) })}>
                        {categoryLabel(c)}
                      </Chip>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {tags.length > 0 ? (
          <div>
            <p className="t-label" style={{ color: "var(--text-secondary)", marginBottom: 8 }}>
              {t("movements.filters.tags")}
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {tags.map((tag) => (
                <Chip key={tag.id} icon="tag" selected={filters.tagIds.includes(tag.id)} onClick={() => onChange({ ...filters, tagIds: toggle(filters.tagIds, tag.id) })}>
                  {tag.name}
                </Chip>
              ))}
            </div>
          </div>
        ) : null}

        {rules.length > 0 ? (
          <div>
            <p className="t-label" style={{ color: "var(--text-secondary)", marginBottom: 8 }}>
              {t("movements.filters.recurring")}
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {rules.map((rule) => (
                <Chip key={rule.id} icon="clock" selected={filters.recurringIds.includes(rule.id)} onClick={() => onChange({ ...filters, recurringIds: toggle(filters.recurringIds, rule.id) })}>
                  {rule.name}
                </Chip>
              ))}
            </div>
          </div>
        ) : null}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 15, color: "var(--text-primary)" }}>{t("movements.filters.onlyPending")}</span>
            <Switch checked={filters.onlyPending} onChange={(checked) => onChange({ ...filters, onlyPending: checked })} id="only-pending-switch" />
          </div>
        </div>

        <div style={{ display: "flex", gap: 12, marginTop: 20, flexShrink: 0 }}>
          <Button
            variant="secondary"
            onClick={() => {
              setCustomOpen(false);
              onCustomRange?.(null);
              onChange(defaultMovementsFilters());
            }} style={{ flex: 1 }}
          >
            {t("movements.filters.clearAll")}
          </Button>
          <Button onClick={onClose} style={{ flex: 2 }}>
            {t("movements.filters.seeResults", { count: resultCount })}
          </Button>
        </div>
      </div>
      <RangeDateSheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "to" ? t("movements.filters.date.toTitle") : t("movements.filters.date.fromTitle")}
        value={(editing === "to" ? customRange?.to : customRange?.from) ?? today}
        onSelect={(day) => editing && pickEdge(editing, day)}
      />
    </Sheet>
  );
}
