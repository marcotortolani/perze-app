"use client";

import type { CSSProperties, ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "../core/Icon";

export interface BannerProps {
  /** Cambios encolados localmente — solo tiene sentido con `status="offline"`. */
  pending?: number | undefined;
  /**
   * CON-18: un solo `Banner` para los tres casos — `offline` es el uso
   * original (sync encolado, no bloqueante), `warning`/`error` son para
   * cualquier otro aviso discreto (antes vivían fuera de este componente).
   */
  status?: "offline" | "warning" | "error" | undefined;
  /** Por defecto usa `ds.banner.<status>` (resuelto internamente). */
  message?: ReactNode | undefined;
  action?: { label: string; onClick: () => void } | undefined;
  /**
   * #031 — varias acciones. A diferencia de `action` (una, 32 px, a la
   * derecha), el mensaje queda arriba y las acciones debajo, con wrap, cada
   * una con target táctil de `--touch-min` (44 px). Máximo 3 por diseño.
   * Si se pasan las dos, `actions` manda y `action` se ignora.
   */
  actions?: { label: string; onClick: () => void }[] | undefined;
  style?: CSSProperties | undefined;
}

const STATUS_COLOR: Record<NonNullable<BannerProps["status"]>, string> = {
  offline: "var(--text-secondary)",
  warning: "var(--warning)",
  error: "var(--critical)",
};

/**
 * D4/auditoría: `--warning` (`#fab219`) da 1,76:1 contra `--page` en modo
 * claro — muy por debajo de AA (4,5:1) para texto. `--warning` va SOLO en
 * ícono/tinte de fondo; el texto (label del mensaje y del botón de acción)
 * usa `--text-primary`, que sí pasa AA en los dos modos. `offline`/`error`
 * no tenían este problema (`--text-secondary`/`--critical` ya pasaban) y
 * siguen coloreando su propio texto.
 */
const STATUS_TEXT_COLOR: Record<NonNullable<BannerProps["status"]>, string> = {
  offline: "var(--text-secondary)",
  warning: "var(--text-primary)",
  error: "var(--critical)",
};

const STATUS_ICON: Record<NonNullable<BannerProps["status"]>, "wifi" | "alert"> = {
  offline: "wifi",
  warning: "alert",
  error: "alert",
};

/** Banner discreto de offline/aviso/falla. La app sigue funcionando debajo. */
export function Banner({ pending = 0, status = "offline", message, action, actions, style }: BannerProps) {
  const t = useTranslations();
  const color = STATUS_COLOR[status];
  const textColor = STATUS_TEXT_COLOR[status];
  const multi = actions && actions.length > 0 ? actions : null;
  const singleAction = multi ? undefined : action;
  return (
    <div
      role="status"
      style={{
        display: "flex",
        // Con `actions` el mensaje y las acciones se apilan; el ícono queda
        // junto al mensaje (fila de arriba).
        flexWrap: multi ? "wrap" : undefined,
        alignItems: "center",
        gap: 8,
        padding: "10px var(--screen-padding)",
        background: `color-mix(in srgb, ${color} 12%, transparent)`,
        color: textColor,
        fontFamily: "var(--font-sans)",
        fontSize: 13,
        fontWeight: 500,
        ...style,
      }}
    >
      <Icon name={STATUS_ICON[status]} size={15} strokeWidth={2} color={color} />
      {/* `flex: 1, minWidth: 0`: sin esto, un `<span>` dentro de un flex
          container no encoge ni hace wrap — su `min-width` default es el
          ancho de su propio contenido, así que un mensaje largo (p. ej.
          el de conflictos, que lleva un conteo) desbordaba el banner en
          vez de pasar a una segunda línea en una pantalla angosta. */}
      <span style={{ flex: 1, minWidth: 0 }}>{message ?? t(`ds.banner.${status}`)}</span>
      {pending > 0 ? (
        <span
          style={{
            marginLeft: singleAction ? undefined : "auto",
            flexShrink: 0,
            whiteSpace: "nowrap",
            fontFamily: "var(--font-mono)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {t("ds.banner.pending", { count: pending })}
        </span>
      ) : null}
      {multi ? (
        <div style={{ flexBasis: "calc(100% + 12px)", marginLeft: -12, display: "flex", flexWrap: "wrap" }}>
          {multi.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={a.onClick}
              style={{
                whiteSpace: "nowrap",
                minHeight: "var(--touch-min)",
                background: "none",
                border: 0,
                cursor: "pointer",
                color: textColor,
                fontFamily: "var(--font-sans)",
                fontSize: 13,
                fontWeight: 700,
                // Padding horizontal: suma área táctil sin depender del texto.
                padding: "0 12px",
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
      {singleAction ? (
        <button
          type="button"
          onClick={singleAction.onClick}
          style={{
            marginLeft: "auto",
            flexShrink: 0,
            whiteSpace: "nowrap",
            minHeight: 32,
            background: "none",
            border: 0,
            cursor: "pointer",
            color: textColor,
            fontFamily: "var(--font-sans)",
            fontSize: 13,
            fontWeight: 700,
            padding: "0 4px",
          }}
        >
          {singleAction.label}
        </button>
      ) : null}
    </div>
  );
}
