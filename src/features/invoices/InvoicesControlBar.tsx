"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Icon, IconButton, Sheet } from "@/design-system";
import { SelectableRow } from "@/design-system/finance/SelectableRow";
import { DEFAULT_INVOICE_SORT, INVOICE_SORT_FIELDS, type InvoiceSort, type InvoiceSortDir, type InvoiceSortField } from "./invoice-list";

/** Texto de la dirección según lo que se ordena: números, fechas o texto. */
const DIR_KIND: Record<InvoiceSortField, "numeric" | "date" | "text"> = { number: "numeric", issuedOn: "date", collectedAt: "date", amount: "numeric", client: "text" };
const DIRS: readonly InvoiceSortDir[] = ["desc", "asc"];

export interface InvoicesControlBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  sort: InvoiceSort;
  onSortChange: (sort: InvoiceSort) => void;
}

/**
 * Buscador + orden de la lista de facturas. Vive fuera del scroller (`flexShrink: 0`) y en UNA fila de 44 px, también
 * en 375 px: la píldora de búsqueda se encoge y la de orden no, así que la barra no empuja el héroe fuera del pliegue.
 *
 * Composición de feature, copiada de `AdminUsersControlBar` (píldora de búsqueda con input nativo, `fontSize: 16` para
 * que iOS no haga zoom; pill de orden + `Sheet` con `SelectableRow`). Pill y no `Chip`/`SegmentedControl`: son 5 campos
 * (el segmentado admite 2-4) y `Chip` seleccionado pinta `--primary-fill`, que acá es solo "Nueva factura".
 */
export function InvoicesControlBar({ query, onQueryChange, sort, onSortChange }: InvoicesControlBarProps) {
  const t = useTranslations();
  const [sortOpen, setSortOpen] = useState(false);
  const customSort = sort.field !== DEFAULT_INVOICE_SORT.field || sort.dir !== DEFAULT_INVOICE_SORT.dir;
  const pillLabel = t("invoicing.list.sort.pill", { field: t(`invoicing.list.sort.fields.${sort.field}`), arrow: sort.dir === "desc" ? "↓" : "↑" });

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, paddingTop: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, height: 44, minWidth: 0, flex: 1, borderRadius: "var(--radius-chip)", background: "var(--surface-2)", padding: "0 12px" }}>
        <Icon name="search" size={16} color="var(--text-muted)" />
        <input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          inputMode="search"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={t("invoicing.list.search.placeholder")}
          aria-label={t("invoicing.list.search.placeholder")}
          style={{ minWidth: 0, flex: 1, border: 0, background: "transparent", fontSize: 16, color: "var(--text-primary)", outline: "none" }}
        />
        {query ? <IconButton icon="close" size={44} iconSize={16} ariaLabel={t("invoicing.list.search.clear")} onClick={() => onQueryChange("")} /> : null}
      </div>

      <button
        type="button"
        onClick={() => setSortOpen(true)}
        aria-label={pillLabel}
        style={{
          display: "flex",
          alignItems: "center",
          flexShrink: 0,
          height: 44,
          padding: "0 14px",
          border: 0,
          borderRadius: "var(--radius-chip)",
          cursor: "pointer",
          background: customSort ? "var(--selection-surface)" : "var(--surface-2)",
          boxShadow: customSort ? "inset 0 0 0 1px var(--selection-ring)" : undefined,
        }}
      >
        <span style={{ fontSize: 13, color: customSort ? "var(--text-primary)" : "var(--text-secondary)", whiteSpace: "nowrap" }}>{pillLabel}</span>
      </button>

      <Sheet open={sortOpen} title={t("invoicing.list.sort.title")} onClose={() => setSortOpen(false)}>
        <div role="radiogroup" aria-label={t("invoicing.list.sort.title")} style={{ display: "flex", flexDirection: "column" }}>
          {INVOICE_SORT_FIELDS.flatMap((field) =>
            DIRS.map((dir) => (
              <SelectableRow
                key={`${field}-${dir}`}
                label={t(`invoicing.list.sort.fields.${field}`)}
                meta={t(`invoicing.list.sort.dirs.${DIR_KIND[field]}.${dir}`)}
                selected={sort.field === field && sort.dir === dir}
                onChange={() => {
                  onSortChange({ field, dir });
                  setSortOpen(false);
                }}
              />
            )),
          )}
        </div>
      </Sheet>
    </div>
  );
}
