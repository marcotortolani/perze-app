"use client";

import { useId, useState } from "react";
import type { ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useTranslations } from "next-intl";
import { Icon } from "@/design-system";
import { useMotionIntensity } from "@/components/motion/use-motion-intensity";
import { toggleAll } from "./group-filter-options";

/** Un padre con hijas o una moneda (aunque tenga una sola cuenta): encabezado desplegable con "Todas" y sus filas. */
export interface FilterAccordionGroup {
  id: string;
  header: string;
  /** Ids que agrega "Todas": el padre y sus hijas, o todas las cuentas de la moneda. */
  allIds: string[];
  rows: Array<{ id: string; label: string }>;
}

/** Elemento sin hijas: fila simple con check, sin desplegable. */
export interface FilterSimpleRow {
  id: string;
  label: string;
  meta?: string;
}

export interface FilterAccordionProps {
  /** Título de la sección ("Categorías", "Cuentas"). */
  label: string;
  groups: FilterAccordionGroup[];
  simpleRows: FilterSimpleRow[];
  selected: string[];
  onChange: (ids: string[]) => void;
}

// `--ease-standard` (globals.css) en forma de curva para `motion`; el techo del DS es 320 ms (§ 5.1).
const EASE_STANDARD = [0.4, 0, 0.2, 1] as const;

/**
 * Fila de selección múltiple con la caja siempre visible (#128): vacía = sin marcar, así se lee como
 * multi-selección. Check en tinta neutra (`--text-primary`); el violeta queda para la acción primaria.
 * Mismos tokens de selección que `SelectableRow`, que solo dibuja el check al marcar.
 */
function CheckRow({ label, meta, selected, indent = false, onChange }: { label: string; meta?: ReactNode; selected: boolean; indent?: boolean; onChange: () => void }) {
  return (
    <div
      role="checkbox"
      aria-checked={selected}
      tabIndex={0}
      onClick={onChange}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          onChange();
        }
      }}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        minHeight: 56,
        padding: "10px 14px",
        marginLeft: indent ? 16 : 0,
        borderRadius: "var(--radius-input)",
        border: `1px solid ${selected ? "var(--selection-ring)" : "transparent"}`,
        background: selected ? "var(--selection-surface)" : "var(--surface-2)",
        cursor: "pointer",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 22,
          height: 22,
          borderRadius: 6,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          border: `1.5px solid ${selected ? "var(--text-primary)" : "var(--text-muted)"}`,
          background: selected ? "var(--text-primary)" : "transparent",
        }}
      >
        {selected ? <Icon name="check" size={14} strokeWidth={2} color="var(--surface-1)" /> : null}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", font: "400 16px/22px var(--font-sans)", color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
        {meta ? <span style={{ display: "block", font: "500 13px/18px var(--font-sans)", color: "var(--text-muted)", marginTop: 1 }}>{meta}</span> : null}
      </span>
    </div>
  );
}

/**
 * Sección de selección múltiple del sheet de Filtros (#128): un desplegable inline por grupo (varios
 * pueden estar abiertos a la vez). Reemplaza al selector en otro Sheet de #124. La selección sigue siendo
 * una lista plana de ids (`toggleAll` para "Todas"), así que los params de la URL no cambian.
 * Intensidad de motion (§ 5.4): completa 240 ms de altura; reducida 120 ms; mínima solo fundido, sin transform.
 */
export function FilterAccordion({ label, groups, simpleRows, selected, onChange }: FilterAccordionProps) {
  const t = useTranslations();
  const baseId = useId();
  const intensity = useMotionIntensity();
  const [openIds, setOpenIds] = useState<string[]>([]);
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const toggleOpen = (id: string) => setOpenIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const minimal = intensity === "minimal";
  const duration = minimal ? 0.1 : intensity === "reduced" ? 0.12 : 0.24;
  const transition = { duration, ease: EASE_STANDARD };

  return (
    <div role="group" aria-label={label}>
      <p className="t-label" style={{ color: "var(--text-secondary)", marginBottom: 8 }}>
        {label}
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {groups.map((g) => {
          const open = openIds.includes(g.id);
          const panelId = `${baseId}-${g.id}`;
          const allSelected = g.allIds.every((id) => selected.includes(id));
          const count = g.rows.filter((r) => selected.includes(r.id)).length;
          const anySelected = g.allIds.some((id) => selected.includes(id));
          // Parcial: las hijas marcadas; si solo está el padre cuenta como una.
          const summary = allSelected ? t("movements.filters.summary.all") : anySelected ? t("movements.filters.summary.selectedCount", { count: Math.max(count, 1) }) : null;
          return (
            <div key={g.id}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                onClick={() => toggleOpen(g.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  width: "100%",
                  minHeight: 56,
                  padding: "8px 0",
                  background: "none",
                  border: 0,
                  textAlign: "left",
                  cursor: "pointer",
                  color: "var(--text-primary)",
                }}
              >
                <span style={{ flex: 1, minWidth: 0, font: "400 16px/22px var(--font-sans)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.header}</span>
                {summary ? <span style={{ font: "500 14px/20px var(--font-sans)", color: "var(--text-secondary)", flexShrink: 0 }}>{summary}</span> : null}
                <m.span animate={{ rotate: open && !minimal ? 180 : 0 }} transition={transition} style={{ display: "flex", flexShrink: 0 }}>
                  <Icon name="chevron-down" size={18} color="var(--text-muted)" />
                </m.span>
              </button>
              <AnimatePresence initial={false}>
                {open ? (
                  <m.div
                    id={panelId}
                    role="group"
                    aria-label={g.header}
                    initial={minimal ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    animate={minimal ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                    exit={minimal ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={transition}
                    style={{ overflow: "hidden" }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, paddingBottom: 8 }}>
                      <CheckRow label={t("movements.filters.allOfGroup")} indent selected={allSelected} onChange={() => onChange(toggleAll(selected, g.allIds))} />
                      {g.rows.map((r) => (
                        <CheckRow key={r.id} label={r.label} indent selected={selected.includes(r.id)} onChange={() => toggle(r.id)} />
                      ))}
                    </div>
                  </m.div>
                ) : null}
              </AnimatePresence>
            </div>
          );
        })}
        {simpleRows.map((r) => (
          <CheckRow key={r.id} label={r.label} meta={r.meta} selected={selected.includes(r.id)} onChange={() => toggle(r.id)} />
        ))}
      </div>
    </div>
  );
}
