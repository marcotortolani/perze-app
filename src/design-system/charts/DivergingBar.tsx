"use client";

import type { CSSProperties } from "react";
import { BarTooltip, useBarTooltip } from "./bar-tooltip";

export interface DivergingBarDatum {
  label: string;
  /** Positivo = aqua, negativo = naranja — nunca eje dual, un solo valor por barra. */
  value: number;
  /** Valor ya formateado para el tooltip (`formatAmountCompact`) — el tooltip nunca formatea plata a mano. */
  display?: string | undefined;
  /** Período completo para el tooltip; por defecto `label`. */
  tooltipLabel?: string | undefined;
}

export interface DivergingBarProps {
  data: DivergingBarDatum[];
  height?: number | undefined;
  /** `zero` = línea base al medio (variación %); `center` reservado para casos con otro punto de referencia. */
  baseline?: "zero" | "center" | undefined;
  /** D12/auditoría — ver el mismo comentario en `BarChart.tsx`. */
  ariaLabel?: string | undefined;
  /** Opt-in: tooltip con período y valor (hover, tap, foco por teclado; Escape o tap afuera cierra). */
  tooltip?: boolean | undefined;
  style?: CSSProperties | undefined;
}

/** LIB-18: barras divergentes — aqua/naranja desde una baseline central, para variación % o efecto FX. */
export function DivergingBar({ data, height = 140, ariaLabel, tooltip = false, style }: DivergingBarProps) {
  const w = 320;
  const midY = height / 2;
  const max = Math.max(...data.map((d) => Math.abs(d.value)), 1);
  const slot = w / Math.max(data.length, 1);
  const barW = Math.min(30, slot - 9);
  const halfHeight = midY - 10;
  const summary = ariaLabel ?? data.map((d) => `${d.label}: ${d.value}`).join(", ");

  const { activeIdx: activeBar, setWrapperEl, setTipEl, sizes, handlers } = useBarTooltip(data.map((d) => `${d.label}:${d.value}`).join("|"));
  const active = tooltip && activeBar !== null ? data[activeBar] : undefined;
  const activeIdx = activeBar ?? 0;
  const activeH = active ? (Math.abs(active.value) / max) * halfHeight : 0;
  // Los negativos cuelgan de la baseline: el tooltip va arriba de ella, no encima de la barra.
  const anchorY = active && active.value >= 0 ? midY - activeH : midY;

  const svg = (
    <svg role={tooltip ? "group" : "img"} aria-label={summary} viewBox={`0 0 ${w} ${height}`} style={{ width: "100%", height: "auto", display: "block", ...style }}>
      <line x1="0" y1={midY} x2={w} y2={midY} stroke="var(--border)" strokeWidth="2" />
      {data.map((d, i) => {
        const h = (Math.abs(d.value) / max) * halfHeight;
        const positive = d.value >= 0;
        const y = positive ? midY - h : midY;
        const color = positive ? "var(--diverge-aqua-2)" : "var(--diverge-orange-2)";
        return <rect key={d.label} x={i * slot + (slot - barW) / 2} y={y} width={barW} height={Math.max(h, 0)} rx="var(--bar-radius)" fill={color} />;
      })}
      {data.map((d, i) => (
        <text key={`label-${d.label}`} x={i * slot + slot / 2} y={height - 2} fontSize="9" fill="var(--text-muted)" textAnchor="middle" fontFamily="var(--font-sans)">
          {d.label}
        </text>
      ))}
      {tooltip && active ? <rect x={activeIdx * slot} y={0} width={slot} height={height} rx="4" fill="none" stroke="var(--primary-ink)" strokeWidth="2" pointerEvents="none" /> : null}
      {tooltip
        ? data.map((d, i) => (
            <rect
              key={`hit-${d.label}`}
              role="img"
              tabIndex={0}
              aria-label={`${d.tooltipLabel ?? d.label}: ${d.display ?? d.value}`}
              x={i * slot}
              y={0}
              width={slot}
              height={height}
              fill="transparent"
              style={{ outline: "none" }}
              {...handlers(i)}
            />
          ))
        : null}
    </svg>
  );

  if (!tooltip) return svg;
  return (
    <div ref={setWrapperEl} style={{ position: "relative" }}>
      {svg}
      {active ? (
        <BarTooltip
          text={`${active.tooltipLabel ?? active.label} · ${active.display ?? active.value}`}
          centerX={activeIdx * slot + slot / 2}
          barWidth={barW}
          anchorY={anchorY}
          viewWidth={w}
          containerWidth={sizes.container}
          tipWidth={sizes.tip}
          tipHeight={sizes.tipHeight}
          setTipEl={setTipEl}
        />
      ) : null}
    </div>
  );
}
