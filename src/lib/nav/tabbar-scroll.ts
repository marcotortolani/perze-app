import type { MotionIntensity } from "@/stores/motion-store";

/**
 * Lógica pura (sin DOM ni React) de "el tab bar mobile se oculta al bajar y
 * vuelve al subir" (#112). Vive aparte del hook para poder testear la
 * histéresis y, sobre todo, la anti-oscilación sin un navegador.
 *
 * El riesgo central: ocultar/mostrar la barra cambia el alto del scroller, y
 * eso puede disparar otro `scroll` (el navegador recorta `scrollTop` al crecer
 * el scroller cerca del final) que se leería como un gesto nuevo. Se cubre
 * con tres defensas: bloqueo tras cada cambio, no ocultar cerca del final y
 * recorte del rebote de iOS.
 */

/** Scroll acumulado hacia abajo que oculta la barra. */
export const HIDE_AFTER_PX = 12;
/** Scroll acumulado hacia arriba que la muestra (menos que al ocultar: la captura vuelve rápido). */
export const SHOW_AFTER_PX = 8;
/** Arriba de todo: dentro de esta franja la barra siempre se ve. */
export const TOP_ZONE_PX = 64;
/** Distancia al final que cuenta como "llegué al final". */
export const END_EPSILON_PX = 2;
/** Margen extra sobre la duración de la animación antes de volver a escuchar el scroll. */
export const LOCK_MARGIN_MS = 80;

export type TabBarVisibility = "visible" | "hidden";

/** Duración efectiva de la animación por intensidad (ver `.tabbar-slot` en `globals.css`). */
const ANIMATION_MS: Record<MotionIntensity, number> = {
  full: 240,
  reduced: 120,
  // Fundido de 100 ms, sin desplazamiento.
  minimal: 100,
};

/** Tiempo de bloqueo tras un cambio: duración de la animación + margen. */
export function tabBarLockMs(intensity: MotionIntensity): number {
  return ANIMATION_MS[intensity] + LOCK_MARGIN_MS;
}

export interface TabBarScrollSample {
  /** `scrollTop` crudo del scroller (puede venir negativo o pasado del final por el rebote de iOS). */
  top: number;
  clientHeight: number;
  scrollHeight: number;
  /** Alto total de la barra (con safe area): define "contenido corto" y la zona de no-ocultar al final. */
  tabBarHeight: number;
  /** Reloj en ms (`performance.now()`), inyectado para testear el bloqueo. */
  now: number;
  /** Duración del bloqueo posterior a un cambio, en ms (ver `tabBarLockMs`). */
  lockMs: number;
  /** Scroller de origen: cada uno tiene su propia posición previa (`/` y `/transactions` no comparten). */
  source?: object;
  /** Un campo editable tiene el foco (teclado abierto): la barra no cambia de estado. */
  frozen?: boolean;
}

export interface TabBarScrollController {
  /** Devuelve el estado nuevo si cambió, `null` si no. */
  update(sample: TabBarScrollSample): TabBarVisibility | null;
  /** Fuerza un estado (foco en la barra, cambio de ruta) y bloquea como si hubiera cambiado por scroll. */
  force(state: TabBarVisibility, now: number, lockMs: number): void;
  /** Vuelve a visible, sin bloqueo y sin posiciones previas. */
  reset(): void;
  readonly state: TabBarVisibility;
}

const NO_SOURCE = {};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function createTabBarScrollController(): TabBarScrollController {
  let state: TabBarVisibility = "visible";
  let accumulated = 0;
  let lockedUntil = 0;
  let lastTops = new WeakMap<object, number>();

  function change(next: TabBarVisibility, now: number, lockMs: number): TabBarVisibility {
    state = next;
    accumulated = 0;
    lockedUntil = now + lockMs;
    return next;
  }

  return {
    get state() {
      return state;
    },

    update({ top: rawTop, clientHeight, scrollHeight, tabBarHeight, now, lockMs, source = NO_SOURCE, frozen = false }) {
      const maxTop = Math.max(0, scrollHeight - clientHeight);
      // Recorte del rebote de iOS: valores negativos o pasados del final no son scroll real.
      const top = clamp(rawTop, 0, maxTop);
      const previous = lastTops.get(source);
      lastTops.set(source, top);

      if (frozen) {
        accumulated = 0;
        return null;
      }
      // Primera lectura de este scroller, o scroller horizontal (el carrusel de
      // cuentas): sin movimiento vertical no hay nada que decidir. Va antes de la
      // zona superior: un scroller horizontal tiene `top = 0` y no debe revelar la barra.
      const delta = previous === undefined ? 0 : top - previous;
      if (delta === 0) return null;

      // Arriba de todo, al final y contenido corto mandan SIEMPRE, también durante el
      // bloqueo: un salto único hasta el tope (sin más eventos después) no puede dejar
      // la barra oculta ahí. No reintroduce oscilación: ocultar exige estar a más de
      // `tabBarHeight + HIDE_AFTER_PX` del final, así que el recorte del navegador al
      // crecer el scroller nunca cae en estas zonas.
      const atTop = top <= TOP_ZONE_PX;
      const atEnd = maxTop - top <= END_EPSILON_PX;
      const shortContent = maxTop < tabBarHeight * 2;
      if (atTop || atEnd || shortContent) {
        accumulated = 0;
        return state === "hidden" ? change("visible", now, lockMs) : null;
      }

      // Durante el bloqueo se sigue la posición (para no leer el ajuste del
      // navegador como un gesto) pero no se decide nada más.
      if (now < lockedUntil) {
        accumulated = 0;
        return null;
      }

      // Histéresis: el acumulador se reinicia al cambiar de dirección.
      accumulated = Math.sign(delta) === Math.sign(accumulated) ? accumulated + delta : delta;

      if (state === "visible" && accumulated >= HIDE_AFTER_PX) {
        // Ocultar achica el final del scroller en ~tabBarHeight: cerca del final
        // la barra volvería a mostrarse sola y oscilaría.
        if (maxTop - top < tabBarHeight + HIDE_AFTER_PX) return null;
        return change("hidden", now, lockMs);
      }
      if (state === "hidden" && accumulated <= -SHOW_AFTER_PX) {
        return change("visible", now, lockMs);
      }
      return null;
    },

    force(next, now, lockMs) {
      if (state === next) return;
      change(next, now, lockMs);
    },

    reset() {
      state = "visible";
      accumulated = 0;
      lockedUntil = 0;
      lastTops = new WeakMap();
    },
  };
}
