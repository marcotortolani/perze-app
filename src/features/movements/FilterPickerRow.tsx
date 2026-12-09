"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Button, ListRow, SelectableRow, Sheet } from "@/design-system";
import { toggleAll } from "./group-filter-options";

export interface FilterPickerGroup {
  id: string;
  /** Encabezado del grupo; `null` = sin encabezado (un solo grupo o sin jerarquía). */
  header: string | null;
  /** Ids que agrega la fila "Todas" del grupo; `null` = el grupo no la ofrece. */
  allIds: string[] | null;
  rows: Array<{ id: string; label: string; meta?: string }>;
}

export interface FilterPickerRowProps {
  /** Nombre del filtro: label de la fila y título del sheet. */
  label: string;
  /** Valor resumido, ya traducido ("Todas", "Comida · todas", "3 categorías"). */
  summary: string;
  groups: FilterPickerGroup[];
  selected: string[];
  onChange: (ids: string[]) => void;
}

/**
 * Selector de selección múltiple del sheet de Filtros (#124): una fila con el valor resumido que abre un
 * `Sheet` con un encabezado por grupo y filas seleccionables con check. Mismo patrón de picker que los
 * ajustes (`ListRow` + `Sheet`) — sin `<select>` nativo. "Todas" de un grupo agrega/quita todos sus ids
 * (`toggleAll`) y queda marcada cuando el grupo está completo.
 */
export function FilterPickerRow({ label, summary, groups, selected, onChange }: FilterPickerRowProps) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const baseId = useId();
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <>
      <ListRow label={label} variant="value" value={summary} onClick={() => setOpen(true)} />
      <Sheet open={open} title={label} onClose={() => setOpen(false)} height={620}>
        <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16, flex: 1, minHeight: 0, overflowY: "auto" }}>
            {groups.map((g) => {
              const headerId = `${baseId}-${g.id}`;
              return (
                <div key={g.id} role="group" aria-labelledby={g.header ? headerId : undefined} aria-label={g.header ? undefined : label} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {g.header ? (
                    <p id={headerId} className="t-caption" style={{ color: "var(--text-muted)", marginBottom: 2 }}>
                      {g.header}
                    </p>
                  ) : null}
                  {g.allIds ? <SelectableRow multiple label={t("movements.filters.allOfGroup")} selected={g.allIds.every((id) => selected.includes(id))} onChange={() => onChange(toggleAll(selected, g.allIds!))} /> : null}
                  {g.rows.map((r) => (
                    <SelectableRow key={r.id} multiple label={r.label} meta={r.meta} selected={selected.includes(r.id)} onChange={() => toggle(r.id)} />
                  ))}
                </div>
              );
            })}
          </div>
          <div style={{ marginTop: 16, flexShrink: 0 }}>
            <Button onClick={() => setOpen(false)}>{t("movements.filters.done")}</Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
