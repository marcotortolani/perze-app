"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/design-system";
import { useHaptics } from "@/components/motion";
import { closestSlot, slotOffset, type Slot } from "@/lib/reference/drag-slots";
import type { AccountRow } from "@/lib/db/schema";

const LONG_PRESS_MS = 400;
/** Moverse más que esto antes de `LONG_PRESS_MS` es scroll; soltar habiéndose movido menos es "abrir el menú", no "arrastré y volví". */
const TOLERANCE_PX = 8;

interface Drag {
  from: number;
  to: number;
  dx: number;
  dy: number;
  slots: Slot[];
}

export interface SortableAccountGroupProps {
  /** Cuentas de UNA moneda: `sortOrder` solo tiene sentido dentro del grupo (`account-order.ts`). */
  accounts: AccountRow[];
  layout: "list" | "grid";
  renderAccount: (account: AccountRow, index: number) => ReactNode;
  onReorder: (fromIndex: number, toIndex: number) => void;
  /** Alternativa sin arrastre. Sin esto (la grilla, que ya tiene flechas visibles) no hay menú ni botón de teclado. */
  onOpenMenu?: ((accountId: string) => void) | undefined;
  /** Último ítem del grupo, fuera del reordenamiento. */
  trailing?: ReactNode;
}

/**
 * #137 — reordenar manteniendo presionada la fila (sin asa: se comía el
 * ancho del nombre a 375). A mano y no con `@dnd-kit`, que por regla de lint
 * no sale del editor del home para no llegar a mobile.
 */
export function SortableAccountGroup({ accounts, layout, renderAccount, onReorder, onOpenMenu, trailing }: SortableAccountGroupProps) {
  const t = useTranslations();
  const haptic = useHaptics();
  const containerRef = useRef<HTMLDivElement>(null);
  /** Suelta los listeners del gesto en curso; `null` si no hay ninguno. */
  const endGesture = useRef<(() => void) | null>(null);
  const lifted = useRef(false);
  const [drag, setDrag] = useState<Drag | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    // Con la fila levantada el dedo arrastra, no scrollea. Tiene que ser un
    // listener nativo no pasivo y estar puesto ANTES del toque: cambiar
    // `touch-action` a mitad del gesto no tiene efecto.
    const blockScroll = (e: TouchEvent) => {
      if (lifted.current && e.cancelable) e.preventDefault();
    };
    container?.addEventListener("touchmove", blockScroll, { passive: false });
    return () => {
      container?.removeEventListener("touchmove", blockScroll);
      endGesture.current?.();
    };
  }, []);

  const onPointerDown = (e: ReactPointerEvent, from: number) => {
    if (e.button !== 0 || !e.isPrimary) return;
    endGesture.current?.();
    const start = { x: e.clientX, y: e.clientY };
    let current: Drag | null = null;

    const lift = () => {
      const slots = [...(containerRef.current?.querySelectorAll("[data-account-sortable]") ?? [])].map((el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return { left, top, width, height };
      });
      current = { from, to: from, dx: 0, dy: 0, slots };
      lifted.current = true;
      haptic("select");
      setDrag(current);
    };
    const timer = window.setTimeout(lift, LONG_PRESS_MS);

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!current) {
        if (Math.hypot(dx, dy) > TOLERANCE_PX) end();
        return;
      }
      const offset = { dx: layout === "list" ? 0 : dx, dy };
      current = { ...current, ...offset, to: closestSlot(current.slots, from, offset) };
      setDrag(current);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const dropped = current;
      end();
      if (!dropped) return;
      swallowNextClick();
      if (dropped.to !== from) onReorder(from, dropped.to);
      else if (Math.hypot(dropped.dx, dropped.dy) <= TOLERANCE_PX) onOpenMenu?.(accounts[from]!.id);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId === e.pointerId) end();
    };
    // En Android mantener presionado dispara el menú contextual.
    const onContextMenu = (ev: Event) => ev.preventDefault();

    const end = () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("contextmenu", onContextMenu);
      endGesture.current = null;
      lifted.current = false;
      setDrag(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("contextmenu", onContextMenu);
    endGesture.current = end;
  };

  const styleFor = (index: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    if (index === drag.from) return { transform: `translate(${drag.dx}px, ${drag.dy}px)`, zIndex: 1 };
    const { dx, dy } = slotOffset(drag.slots, index, drag.from, drag.to, layout);
    return { transform: `translate(${dx}px, ${dy}px)`, transition: "transform var(--duration-fast) var(--ease-spring-snappy)" };
  };

  return (
    <div ref={containerRef} data-account-group style={layout === "grid" ? { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16 } : undefined}>
      {accounts.map((account, i) => {
        const isLifted = drag?.from === i;
        return (
          <div key={account.id} data-account-sortable={account.name} className="relative" style={styleFor(i)}>
            <div
              {...(isLifted ? { "data-lifted": true } : {})}
              onPointerDown={(e) => onPointerDown(e, i)}
              // Sin esto iOS abre su menú o la lupa de selección al mantener presionado.
              className="h-full rounded-card select-none [-webkit-touch-callout:none]"
              style={{
                transition: "transform var(--duration-fast) var(--ease-spring-snappy), box-shadow var(--duration-fast)",
                // Achica en vez de agrandar: el scroller recorta en el borde izquierdo, que es donde empieza la fila.
                ...(isLifted ? { transform: "scale(0.98)", background: "var(--surface-2)", boxShadow: "var(--shadow-sheet)" } : null),
              }}
            >
              {renderAccount(account, i)}
            </div>
            {onOpenMenu ? (
              // Visible solo con foco de teclado; el lector de pantalla lo recorre siempre.
              <button
                type="button"
                aria-label={t("accountsPage.list.reorder", { name: account.name })}
                onClick={() => onOpenMenu(account.id)}
                className="sr-only right-0 top-1/2 focus:not-sr-only focus:absolute focus:flex focus:size-11 focus:-translate-y-1/2 focus:items-center focus:justify-center focus:rounded-chip focus:bg-surface-2"
              >
                <Icon name="list" size={18} color="var(--text-secondary)" />
              </button>
            ) : null}
          </div>
        );
      })}
      {trailing}
    </div>
  );
}

/** El `click` que el navegador emite al soltar no debe abrir el detalle. Llega enseguida o no llega. */
function swallowNextClick() {
  const swallow = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 50);
}
