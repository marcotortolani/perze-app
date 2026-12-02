"use client";

import { useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { radarGeometry } from "./radar-geometry";

export interface CategoryRadarDatum {
  label: string;
  value: number;
  /** Valor ya formateado (`formatAmountCompact`) — el tooltip nunca formatea plata a mano. */
  formatted: string;
}

export interface CategoryRadarChartProps {
  data: CategoryRadarDatum[];
  height?: number | undefined;
  color?: string | undefined;
  style?: CSSProperties | undefined;
}

const VIEW_WIDTH = 320;
const HIT_RADIUS = 20;
const TOOLTIP_OFFSET = 48;
const LABEL_FONT = 11;
const LABEL_CHAR_WIDTH = LABEL_FONT * 0.6;
const MAX_LABEL_CHARS = 14;
// Radio del marker: 5 px → 10 px de diámetro reales (el SVG se muestra 1:1, sin escalar).
const MARKER_RADIUS = 5;

const shortLabel = (label: string) => (label.length > MAX_LABEL_CHARS ? `${label.slice(0, MAX_LABEL_CHARS - 1)}…` : label);

/**
 * Radar de una sola serie (gasto por categoría, período cerrado) en SVG
 * propio, como el resto de `charts/`. La geometría vive en
 * `radar-geometry.ts` (pura, con tests). Grilla hairline, un solo color de
 * marca (`--data-1`), línea de 2 px, markers por vértice y texto en tokens
 * de tinta, nunca en el color de la serie (`docs/02-design-system.md` § 7).
 * El toggle "ver como tabla" lo da `ChartCard`, igual que en los demás.
 */
export function CategoryRadarChart({ data, height = 240, color = "var(--data-1)", style }: CategoryRadarChartProps) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const summary = data.map((d) => `${d.label}: ${d.formatted}`).join(", ");
  const shown = data.map((d) => shortLabel(d.label));
  const geo = radarGeometry(
    data.map((d, i) => ({ value: d.value, label: shown[i]! })),
    { width: VIEW_WIDTH, height, radiusRatio: 0.7, labelOffset: 14, rings: 4, charWidth: LABEL_CHAR_WIDTH, labelHeight: 14 },
  );

  // El vértice más cercano al puntero: el área táctil es todo el SVG, no solo el marker de 8 px.
  const onPointer = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    const scale = VIEW_WIDTH / rect.width;
    const px = (e.clientX - rect.left) * scale;
    const py = (e.clientY - rect.top) * scale;
    let best = -1;
    let bestDist = HIT_RADIUS * HIT_RADIUS;
    geo.points.forEach((p, i) => {
      const d = (p.x - px) ** 2 + (p.y - py) ** 2;
      if (d <= bestDist) {
        best = i;
        bestDist = d;
      }
    });
    setActiveIdx(best >= 0 ? best : null);
  };

  const active = activeIdx !== null ? data[activeIdx] : undefined;
  const activePoint = activeIdx !== null ? geo.points[activeIdx] : undefined;
  const tooltipLeft = activePoint ? Math.min(Math.max(activePoint.x / VIEW_WIDTH, 0.15), 0.85) : 0;

  return (
    <div style={{ position: "relative", width: "100%", maxWidth: VIEW_WIDTH, marginInline: "auto", ...style }}>
      <svg
        role="img"
        aria-label={summary}
        viewBox={`0 0 ${VIEW_WIDTH} ${height}`}
        style={{ width: "100%", height: "auto", display: "block", touchAction: "pan-y" }}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={() => setActiveIdx(null)}
      >
        {geo.rings.map((ring) => (
          <path key={ring.radius} d={ring.path} fill="none" stroke="var(--gridline)" strokeWidth="1" />
        ))}
        {geo.axes.map((axis, i) => (
          <line key={data[i]!.label} x1={geo.cx} y1={geo.cy} x2={axis.x} y2={axis.y} stroke="var(--gridline)" strokeWidth="1" />
        ))}
        {geo.polygonPath ? (
          <path d={geo.polygonPath} fill={color} fillOpacity={0.22} stroke={color} strokeWidth="var(--line-width)" strokeLinejoin="round" />
        ) : null}
        {geo.points.map((p, i) => (
          <circle key={data[i]!.label} cx={p.x} cy={p.y} r={MARKER_RADIUS} fill={color} stroke="var(--chart-separator)" strokeWidth="2" />
        ))}
        {geo.axes.map((axis, i) => (
      <text
            key={data[i]!.label}
            x={axis.labelX}
            y={axis.labelY}
            textAnchor={axis.anchor}
            dominantBaseline="middle"
            fontSize={LABEL_FONT}
            fill="var(--text-muted)"
            fontFamily="var(--font-sans)"
          >
            <title>{data[i]!.label}</title>
            {shown[i]}
          </text>
        ))}
      </svg>
      {active && activePoint ? (
        <div
          style={{
            position: "absolute",
            left: `${tooltipLeft * 100}%`,
            // Vértices de la mitad superior: su etiqueta está arriba, así que el tooltip va debajo.
            top: activePoint.y < geo.cy ? activePoint.y + 16 : Math.max(0, activePoint.y - TOOLTIP_OFFSET),
            transform: "translateX(-50%)",
            background: "var(--surface-3)",
            color: "var(--text-primary)",
            borderRadius: "var(--radius-input)",
            padding: "6px 10px",
            fontSize: 12,
            whiteSpace: "nowrap",
            pointerEvents: "none",
            boxShadow: "var(--shadow-sheet)",
          }}
        >
          {active.label} · {active.formatted}
        </div>
      ) : null}
    </div>
  );
}
