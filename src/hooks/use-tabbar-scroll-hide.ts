"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  createTabBarScrollController,
  type TabBarScrollController,
} from "@/lib/nav/tabbar-scroll";

interface Options {
  /** Solo mobile: en desktop el hook no escucha nada y la barra queda visible. */
  enabled: boolean;
  /** Bloqueo posterior a cada cambio (ver `tabBarLockMs`). */
  lockMs: number;
  /** Cambia con la ruta: vuelve a visible y descarta las posiciones previas. */
  resetKey: string;
  /** Alto total del tab bar en px (con safe area). */
  measureTabBar: () => number;
}

interface Result {
  hidden: boolean;
  /** Muestra la barra ya (el foco del teclado entró en ella). */
  reveal: () => void;
}

function isEditable(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return true;
  return el instanceof HTMLElement && el.isContentEditable;
}

/**
 * Oculta el tab bar mobile al scrollear hacia abajo y lo muestra al subir (#112).
 * La decisión es de `createTabBarScrollController` (pura); acá solo se cablea al
 * DOM. El evento `scroll` no burbujea pero sí se captura: hay un scroller por
 * pantalla (`<main>` o uno propio), así que se escucha una vez en la columna.
 * Una lectura de layout por frame (rAF) y un `setState` solo si hay cambio.
 */
export function useTabBarScrollHide(
  rootRef: RefObject<HTMLElement | null>,
  { enabled, lockMs, resetKey, measureTabBar }: Options,
): Result {
  const [hidden, setHidden] = useState(false);
  const controllerRef = useRef<TabBarScrollController | null>(null);
  const optionsRef = useRef({ lockMs, measureTabBar });

  // Volver a visible al cambiar de ruta o al pasar a desktop: ajuste de estado
  // durante el render (mismo patrón que `lastPathname` en el shell), sin efecto.
  const [lastKey, setLastKey] = useState(resetKey);
  const [lastEnabled, setLastEnabled] = useState(enabled);
  if (lastKey !== resetKey || lastEnabled !== enabled) {
    setLastKey(resetKey);
    setLastEnabled(enabled);
    if (hidden) setHidden(false);
  }

  useEffect(() => {
    optionsRef.current = { lockMs, measureTabBar };
  }, [lockMs, measureTabBar]);

  useEffect(() => {
    controllerRef.current ??= createTabBarScrollController();
    controllerRef.current.reset();
  }, [resetKey, enabled]);

  useEffect(() => {
    const root = rootRef.current;
    const controller = controllerRef.current;
    if (!enabled || !root || !controller) return;

    let pendingTarget: Element | null = null;
    let frame: number | null = null;

    function flush() {
      frame = null;
      const target = pendingTarget;
      pendingTarget = null;
      const main = root?.querySelector("main");
      if (!target || !main || !controller) return;
      const result = controller.update({
        top: target.scrollTop,
        clientHeight: target.clientHeight,
        scrollHeight: target.scrollHeight,
        tabBarHeight: optionsRef.current.measureTabBar(),
        lockMs: optionsRef.current.lockMs,
        now: performance.now(),
        source: target,
        frozen: isEditable(document.activeElement) && main.contains(document.activeElement),
      });
      if (result) setHidden(result === "hidden");
    }

    function onScroll(event: Event) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const main = root?.querySelector("main");
      // Solo scrollers de la pantalla: sheets, modales y búsqueda cuelgan de un portal.
      if (!main || !main.contains(target) || target.closest('[role="dialog"]')) return;
      pendingTarget = target;
      frame ??= requestAnimationFrame(flush);
    }

    root.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      root.removeEventListener("scroll", onScroll, { capture: true });
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [enabled, rootRef]);

  const reveal = useCallback(() => {
    controllerRef.current?.force("visible", performance.now(), optionsRef.current.lockMs);
    setHidden(false);
  }, []);

  return { hidden: enabled && hidden, reveal };
}
