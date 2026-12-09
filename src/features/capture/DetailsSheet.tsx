"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AccountCarousel, Banner, Chip, DateStrip, Icon, Input, ListRow, Sheet, Switch } from "@/design-system";
import { MonthCalendar } from "@/design-system/charts";
import { formatDateShort, formatMonthYearHeading, type Locale } from "@/i18n/formatting";
import { isFutureDate, maxAllowedIso, shiftMonth, stripDays, toNoonUtcIso } from "@/lib/dates/capture-date";
import { todayIso as todayIsoLocal } from "@/lib/dates/today";
import { useWeekStartsOn } from "@/stores/format-preferences-store";
import { isSpendableAccount } from "@/lib/analytics/balances";
import type { AccountRow, PayeeRow, TagRow } from "@/lib/db/schema";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { findExistingTagByName } from "./create-tag";
import { usePinUnlocked } from "@/components/pin-gate";

export interface DetailsSheetProps {
  open: boolean;
  onClose: () => void;
  draft: CaptureDraft;
  accounts: AccountRow[];
  onSetField: <K extends keyof CaptureDraft>(key: K, value: CaptureDraft[K]) => void;
  /** Cambio de cuenta de origen: limpia overrides de tasa y aplica la moneda de la cuenta (ver `CaptureFlow`). Opcional: la edición de un movimiento (`EditTransactionFlow`) conserva el cambio directo del campo, fuera del alcance de este ticket. */
  onSelectAccount?: ((account: AccountRow) => void) | undefined;
  /** Ítem 7 — todas las etiquetas del household, para la grilla completa detrás de "Otras". */
  tags: TagRow[];
  /** Top-5 por uso real (`useFrequentTags`, calculado en el caller igual que las categorías). */
  frequentTags: TagRow[];
  onCreateTag: (name: string) => Promise<TagRow>;
  /** Catálogo de comercios del household — para el autocompletado de "Comercio". */
  payees: PayeeRow[];
  /** Top-5 por uso real (`useFrequentPayees`), sugeridos con el campo vacío. */
  frequentPayees: PayeeRow[];
}

function dayLabel(iso: string, todayIso: string, labels: { today: string; yesterday: string }): string | undefined {
  if (iso === todayIso) return labels.today;
  const [y, m, d] = todayIso.split("-").map(Number);
  const yesterday = new Date(Date.UTC(y!, m! - 1, d!));
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (iso === yesterday.toISOString().slice(0, 10)) return labels.yesterday;
  return undefined;
}

/**
 * "Otra fecha": calendario de mes en un `Sheet` propio, para fechas fuera de
 * la tira. Pasado sin límite; futuro hasta `maxIso` (en la captura, hoy + 31,
 * `capture-date`). Los días no elegibles van `disabled` y la flecha de mes
 * siguiente se apaga al llegar al tope.
 *
 * Se exporta para el filtro de rango de Movimientos (#123), que le pasa su
 * propio título y un tope en hoy. Sin `title` conserva el de la captura.
 */
export function DatePickerSheet({ open, onClose, value, maxIso, title, onSelect }: { open: boolean; onClose: () => void; value: string; maxIso: string; title?: string; onSelect: (date: string) => void }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const weekStartsOn = useWeekStartsOn();
  const [month, setMonth] = useState(value.slice(0, 7));
  // El mes visible arranca en el de la fecha elegida cada vez que se abre: si
  // el usuario navegó y cerró sin elegir, no hereda ese mes. Se resetea acá y
  // no con `key` en el caller para no desmontar el `Sheet` (perdería la
  // animación de salida).
  useEffect(() => {
    // Sincronización genuina con la apertura, no derivable del render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) setMonth(value.slice(0, 7));
    // `value` se lee solo al abrir: cambiarlo con el sheet abierto no debe mover el mes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const [y, m] = month.split("-").map(Number);
  const nextMonth = shiftMonth(month, 1);
  // Mismo criterio que `canGoToMonth`: el mes del tope todavía se puede visitar.
  const canNext = nextMonth <= maxIso.slice(0, 7);
  const arrowStyle = { minWidth: 44, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: 0, color: "var(--text-primary)" } as const;

  return (
    <Sheet open={open} title={title ?? t("capture.details_sheet.otherDateTitle")} onClose={onClose} height={520}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <button type="button" aria-label={t("capture.details_sheet.prevMonth")} onClick={() => setMonth(shiftMonth(month, -1))} style={{ ...arrowStyle, cursor: "pointer" }}>
          <Icon name="chevron-left" size={20} />
        </button>
        <span aria-live="polite" style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>
          {formatMonthYearHeading(locale, new Date(y!, m! - 1, 1))}
        </span>
        <button
          type="button"
          aria-label={t("capture.details_sheet.nextMonth")}
          disabled={!canNext}
          onClick={() => setMonth(nextMonth)}
          style={{ ...arrowStyle, cursor: canNext ? "pointer" : "not-allowed", opacity: canNext ? 1 : 0.35 }}
        >
          <Icon name="chevron" size={20} />
        </button>
      </div>
      <MonthCalendar month={month} value={value} weekStartsOn={weekStartsOn} isDisabled={(date) => date > maxIso} onSelect={onSelect} />
    </Sheet>
  );
}

/**
 * Etiquetas del movimiento — multi-select (`draft.tagIds`, a diferencia de
 * la categoría que es una sola), así que tocar una NUNCA cierra nada: solo
 * la prende/apaga. La fila normal muestra las 5 más usadas + un chip
 * final que cambia de sentido según haya algo más detrás:
 * - Con más de 5 etiquetas en total, dice "Otras" — hay algo real para
 *   descubrir — y abre la grilla completa (mismo patrón que `CategoryStep`,
 *   sin el long-press porque acá no hay jerarquía).
 * - Con 5 o menos, `frequentTags` YA muestra todas — "Otras" sería
 *   mentira, no hay nada más — así que dice "Crear etiqueta" y va directo
 *   a esa grilla (la misma) con el buscador enfocado, porque ahí la única
 *   acción que tiene sentido es escribir un nombre nuevo.
 */
function TagsField({ tags, frequentTags, selectedIds, onToggle, onCreate }: { tags: TagRow[]; frequentTags: TagRow[]; selectedIds: string[]; onToggle: (id: string) => void; onCreate: (name: string) => Promise<TagRow> }) {
  const t = useTranslations();
  const [allOpen, setAllOpen] = useState(false);
  const [focusSearchOnOpen, setFocusSearchOnOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const searchWrapperRef = useRef<HTMLDivElement>(null);
  const selected = new Set(selectedIds);
  const exactMatch = query.trim() !== "" && findExistingTagByName(query, tags) !== undefined;
  const hasMore = tags.length > frequentTags.length;

  useEffect(() => {
    if (allOpen && focusSearchOnOpen) {
      searchWrapperRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      // Consume la bandera — sincronización genuina con "ya enfoqué",
      // no derivable del render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFocusSearchOnOpen(false);
    }
  }, [allOpen, focusSearchOnOpen]);

  const handleCreate = async () => {
    const name = query.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const created = await onCreate(name);
      onToggle(created.id);
      setQuery("");
    } finally {
      setCreating(false);
    }
  };

  if (allOpen) {
    return (
      <div>
        <ListRow icon="chevron-left" label={t("capture.details_sheet.tagsBack")} chevron={false} onClick={() => setAllOpen(false)} style={{ marginTop: -4, marginBottom: 8 }} />
        <div ref={searchWrapperRef}>
          <Input placeholder={t("capture.details_sheet.tagsSearchPlaceholder")} value={query} onChange={(e) => setQuery(e.target.value)} maxLength={40} style={{ marginBottom: 12 }} />
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {tags.map((tag) => (
            <Chip key={tag.id} icon="tag" selected={selected.has(tag.id)} onClick={() => onToggle(tag.id)}>
              {tag.name}
            </Chip>
          ))}
        </div>
        {query.trim() !== "" && !exactMatch ? (
          <ListRow icon="plus" variant="action" label={t("capture.category.createNew", { name: query.trim() })} disabled={creating} onClick={handleCreate} style={{ marginTop: 8 }} />
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <p className="t-label" style={{ color: "var(--text-secondary)", marginBottom: 8 }}>
        {t("capture.details_sheet.tags")}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {frequentTags.map((tag) => (
          <Chip key={tag.id} icon="tag" selected={selected.has(tag.id)} onClick={() => onToggle(tag.id)}>
            {tag.name}
          </Chip>
        ))}
        <Chip
          icon={hasMore ? "more" : "plus"}
          onClick={() => {
            setAllOpen(true);
            if (!hasMore) setFocusSearchOnOpen(true);
          }}
        >
          {hasMore ? t("capture.details_sheet.tagsOther") : t("capture.details_sheet.tagsAddNew")}
        </Chip>
      </div>
    </div>
  );
}

/**
 * Comercio — autocompletado sobre el catálogo del household
 * (`payeesRepo`/`resolvePayeeId`). A diferencia de `TagsField` no hay
 * grilla completa detrás de un "Otras": es un solo campo de texto, y las
 * sugerencias son un atajo para no re-tipear un nombre ya usado, no un
 * selector obligatorio — el texto libre siempre es válido y se guarda
 * igual (`resolvePayeeId` crea el comercio si no existe).
 *
 * Con el campo vacío, muestra las 5 más usadas (`frequentPayees`); al
 * tipear, filtra por prefijo sobre nombre y aliases. Tocar un chip
 * completa el campo Y fija `payeeId` (evita una búsqueda redundante al
 * guardar y es inmune a que el nombre tipeado coincida por casualidad con
 * otro comercio) — escribir a mano siempre limpia `payeeId`, el texto deja
 * de ser necesariamente ESE comercio.
 */
function PayeeField({
  payees,
  frequentPayees,
  name,
  payeeId,
  onChange,
}: {
  payees: PayeeRow[];
  frequentPayees: PayeeRow[];
  name: string;
  payeeId: string | null;
  /** `defaultCategoryId` solo viaja al elegir un chip — el caller decide si le sirve (nunca pisa una categoría ya elegida a mano). */
  onChange: (next: { name: string; payeeId: string | null; defaultCategoryId?: string | null }) => void;
}) {
  const t = useTranslations();
  const query = name.trim().toLowerCase();
  const suggestions =
    query === ""
      ? frequentPayees
      : payees.filter((p) => p.name.toLowerCase().startsWith(query) || p.aliases.some((a) => a.toLowerCase().startsWith(query))).slice(0, 5);

  return (
    <div>
      <Input
        label={t("capture.details_sheet.payee")}
        value={name}
        onChange={(e) => onChange({ name: e.target.value, payeeId: null })}
        placeholder={t("capture.details_sheet.payeePlaceholder")}
      />
      {suggestions.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          {suggestions.map((p) => (
            <Chip key={p.id} icon="storefront" selected={payeeId === p.id} onClick={() => onChange({ name: p.name, payeeId: p.id, defaultCategoryId: p.defaultCategoryId })}>
              {p.name}
            </Chip>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** C3 — detalles colapsados: etiquetas, cuenta, fecha, comercio, nota. Todo con default, ninguna fila obligatoria. */
export function DetailsSheet({ open, onClose, draft, accounts, onSetField, onSelectAccount, tags, frequentTags, onCreateTag, payees, frequentPayees }: DetailsSheetProps) {
  const t = useTranslations();
  // UX-02 — la captura es pre-auth con el PIN activo: escribir no revela
  // nada, leer sí. Mismo criterio que `AccountPickerSheet` (C22): el saldo
  // va en privacidad y no se ofrecen cuentas archivadas como destino.
  const pinUnlocked = usePinUnlocked();
  const activeAccounts = accounts.filter((a) => a.archivedAt === null && isSpendableAccount(a));
  const todayIso = todayIsoLocal(); // D10 — día calendario local, no UTC
  const dateValue = draft.occurredAt.slice(0, 10);
  const dayLabels = { today: t("capture.details_sheet.today"), yesterday: t("capture.details_sheet.yesterday") };
  const locale = useLocale() as Locale;
  const baseDays = stripDays(todayIso, todayIso);
  // Una fecha fuera de la tira normal se muestra con el mes ("2 ene") para no confundirse con un día de la tira.
  const extraLabel = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return formatDateShort(locale, new Date(y!, m! - 1, d!));
  };
  const days = stripDays(dateValue, todayIso).map((date) => ({ date, label: dayLabel(date, todayIso, dayLabels) ?? (baseDays.includes(date) ? undefined : extraLabel(date)) }));
  const [pickerOpen, setPickerOpen] = useState(false);

  const toggleTag = (id: string) => {
    const current = draft.tagIds;
    onSetField("tagIds", current.includes(id) ? current.filter((t2) => t2 !== id) : [...current, id]);
  };

  return (
    <Sheet open={open} title={t("capture.details_sheet.title")} onClose={onClose} height={480}>
      <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
        <TagsField tags={tags} frequentTags={frequentTags} selectedIds={draft.tagIds} onToggle={toggleTag} onCreate={onCreateTag} />
        <div>
          <p className="t-label" style={{ color: "var(--text-secondary)", marginBottom: 8 }}>
            {t("capture.details_sheet.account")}
          </p>
          <AccountCarousel
            accounts={activeAccounts.map((a) => ({ id: a.id, institution: a.name, name: a.kind, balance: { amount: a.currentBalance, currency: a.currencyCode }, country: a.countryCode ?? undefined }))}
            activeId={draft.accountId ?? undefined}
            privacy={!pinUnlocked}
            onSelect={(id) => {
              const selected = activeAccounts.find((a) => a.id === id);
              if (!selected) return;
              if (onSelectAccount) onSelectAccount(selected);
              else onSetField("accountId", id);
            }}
          />
        </div>
        <div>
          <p className="t-label" style={{ color: "var(--text-secondary)", marginBottom: 8 }}>
            {t("capture.details_sheet.date")}
          </p>
          <DateStrip days={days} value={dateValue} onChange={(date) => onSetField("occurredAt", toNoonUtcIso(date))} />
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="t-label"
            style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, marginTop: 4, padding: "0 4px", background: "none", border: 0, cursor: "pointer", color: "var(--text-secondary)" }}
          >
            <Icon name="calendar" size={18} />
            {t("capture.details_sheet.otherDate")}
          </button>
          {isFutureDate(dateValue, todayIso) ? <Banner status="warning" message={t("capture.details_sheet.futureDateNotice")} style={{ padding: "10px 12px", borderRadius: "var(--radius-input)" }} /> : null}
        </div>
        <PayeeField
          payees={payees}
          frequentPayees={frequentPayees}
          name={draft.payeeName}
          payeeId={draft.payeeId}
          onChange={({ name, payeeId, defaultCategoryId }) => {
            onSetField("payeeName", name);
            onSetField("payeeId", payeeId);
            // Una elección explícita de categoría nunca se pisa — mismo
            // criterio que la auto-categorización por reglas.
            if (payeeId && defaultCategoryId && !draft.categoryId) {
              onSetField("categoryId", defaultCategoryId);
            }
          }}
        />
        <Input label={t("capture.details_sheet.note")} value={draft.note} onChange={(e) => onSetField("note", e.target.value)} multiline placeholder={t("capture.details_sheet.notePlaceholder")} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 15, color: "var(--text-primary)" }}>{t("capture.details_sheet.burstMode")}</span>
          <Switch checked={draft.burstMode} onChange={(checked) => onSetField("burstMode", checked)} id="burst-switch" />
        </div>
      </div>
      <DatePickerSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        value={dateValue}
        maxIso={maxAllowedIso(todayIso)}
        onSelect={(date) => {
          onSetField("occurredAt", toNoonUtcIso(date));
          setPickerOpen(false);
        }}
      />
    </Sheet>
  );
}
