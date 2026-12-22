"use client";

import type { CSSProperties, ReactNode } from "react";
import { DetailPanelTransition } from "@/components/motion";
import { useScrollOverflow } from "@/hooks/use-scroll-overflow";

/**
 * Split desktop de un master-detail (lista a la izquierda, detalle a la derecha).
 * Una sola copia de la receta: antes vivía duplicada en `accounts`, `transactions`,
 * `invoices` y `more/admin/users`. La selección sigue siendo un search param
 * (CLAUDE.md: nunca slot paralelo); este componente solo dibuja el layout.
 *
 * - `size="default"`: detalle de 480–504px (cuentas, facturas, usuarios).
 * - `size="wide"`: 480–560px, para el split de movimientos, cuya columna también
 *   aloja el calendario. La geometría NO depende de quién ocupa la columna: un
 *   ancho que cambie al abrir un detalle produce un salto justo al abrirlo.
 * - `transitionKey`: si se pasa, el detalle se envuelve en `DetailPanelTransition`
 *   con esa key. Sin key (p. ej. usuarios, donde el split recién aparece al haber
 *   selección) no hay nada que animar.
 *
 * #135 — pisos de 360px (lista) y 480px (detalle): a 1024, con el riel de 72px,
 * quedan 880px útiles (376/504 y 360/520). Desde 1280 la geometría es la de antes.
 *
 * Las clases son literales a propósito: Tailwind solo genera las que ve enteras.
 */
const SIZES = {
  default: { grid: "grid-cols-[minmax(360px,1fr)_minmax(480px,504px)]", detail: "max-w-126" },
  wide: { grid: "grid-cols-[minmax(360px,1fr)_minmax(480px,560px)]", detail: "" },
} as const;

export interface MasterDetailSplitProps {
  left: ReactNode;
  right: ReactNode;
  size?: keyof typeof SIZES;
  transitionKey?: string;
}

export function MasterDetailSplit({ left, right, size = "default", transitionKey }: MasterDetailSplitProps) {
  // El hook vive acá: el scroller del detalle es de este componente, no de la página.
  const { ref: detailScrollerRef, overflowing } = useScrollOverflow<HTMLDivElement>();
  const { grid, detail } = SIZES[size];

  return (
    <div className={`grid h-full min-h-0 ${grid} gap-8`}>
      <div className="flex min-h-0 min-w-0 flex-col">{left}</div>
      {/* `pr-3`: sin esto la barra de scroll de esta columna queda pegada contra
          el borde del contenido (a diferencia de la lista de la izquierda, que
          hereda el `padding-inline` de `<main>`).
          `min-w-0`: sin esto el ítem de grid vale `min-width: auto` y su
          ancho intrínseco (una cifra héroe larga, el chart) podía forzarlo
          más ancho que el track — y `overflow-y: auto` sin un `overflow-x`
          explícito activa `overflow-x: auto` implícito por regla de CSSOM
          (spec de `overflow`), de ahí el scroll horizontal. `overflow-x-hidden`
          lo cierra del todo: el contenido de esta columna siempre
          tiene que entrar en su ancho. */}
      {/* `scroll-fade-bottom` en un wrapper propio (no en el scroller): el fade
          necesita un contenedor no-scrolleable como containing block.
          `pb-8` adentro del scroller: aire real al final para el fade. */}
      <div className={`scroll-fade-bottom min-h-0 min-w-0 ${detail}`.trimEnd()} data-scroll-overflow={overflowing} style={{ "--scroll-fade-inset-right": "12px" } as CSSProperties}>
        <div ref={detailScrollerRef} className="h-full min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain border-l border-border pb-8 pl-8 pr-3">
          {transitionKey === undefined ? right : <DetailPanelTransition transitionKey={transitionKey}>{right}</DetailPanelTransition>}
        </div>
      </div>
    </div>
  );
}
