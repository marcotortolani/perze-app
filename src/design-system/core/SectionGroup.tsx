import type { CSSProperties, ReactNode } from "react";

export interface SectionGroupProps {
  label: string;
  count?: number | undefined;
  onSeeAll?: (() => void) | undefined;
  /** Requerido cuando `onSeeAll` está presente — lo resuelve el caller vía `useTranslations`. */
  seeAllLabel?: string | undefined;
  /**
   * Nivel tipográfico del encabezado. `caption` (default) = 11px en mayúsculas;
   * `label` = 13px sin mayúsculas en `--text-secondary`, para pantallas con cifra héroe
   * que ya gastan su presupuesto de 3 niveles (Facturación, #079).
   */
  headerLevel?: "caption" | "label" | undefined;
  children: ReactNode;
  style?: CSSProperties | undefined;
}

/** Header de grupo con label, contador y "ver todos" — resultados de búsqueda (B8), secciones de lista (D1). */
export function SectionGroup({ label, count, onSeeAll, seeAllLabel, headerLevel = "caption", children, style }: SectionGroupProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, ...style }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", padding: "0 0 4px" }}>
        <span
          data-header-level={headerLevel}
          style={
            headerLevel === "label"
              ? { fontFamily: "var(--font-sans)", fontSize: 13, lineHeight: "18px", fontWeight: 500, color: "var(--text-secondary)" }
              : {
                  fontFamily: "var(--font-sans)",
                  fontSize: 11,
                  lineHeight: "16px",
                  fontWeight: 600,
                  letterSpacing: ".08em",
                  textTransform: "uppercase",
                  color: "var(--text-muted)",
                }
          }
        >
          {label}
          {count !== undefined ? ` · ${count}` : ""}
        </span>
        {onSeeAll ? (
          <button
            type="button"
            className="tap-44"
            onClick={onSeeAll}
            style={{ background: "none", border: 0, cursor: "pointer", padding: 0, color: "var(--primary-ink)", fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 500 }}
          >
            {seeAllLabel}
          </button>
        ) : null}
      </div>
      {children}
    </div>
  );
}
