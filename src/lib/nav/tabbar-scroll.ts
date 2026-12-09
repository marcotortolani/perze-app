import type { MotionIntensity } from "@/stores/motion-store";

/**
 * Lógica pura (sin DOM ni React) de "las barras mobile (tab bar y header) se
 * ocultan al bajar y vuelven al subir" (#112, #115, #120). Vive aparte del hook
 * para poder testear la histéresis sin un navegador.
 *
 * Desde #120 las barras van SUPERPUESTAS al contenido: ocultarlas no cambia el
 * alto del scroller ni mueve nada, así que ya no hay oscilación por layout. Lo
 * que queda: umbrales con histéresis (un temblor del dedo no la muestra), un
 * bloqueo corto tras cada cambio (no reaccionar a la inercia mientras la barra
 * está en movimiento) y el recorte del rebote de iOS.
 */

/** Scroll acumulado hacia abajo que oculta las barras (#120: antes 12, se ocultaban "de un golpe"). */
export const HIDE_AFTER_PX = 48;
/** Scroll acumulado hacia arriba que las muestra: menos que al ocultar, pero no tan poco como para que un temblor las traiga. */
export const SHOW_AFTER_PX = 24;
/** Arriba de todo: dentro de esta franja la barra siempre se ve. */
export const TOP_ZONE_PX = 64;

export type TabBarVisibility = "visible" | "hidden";

/** Duración efectiva de la animación por intensidad (ver `.tabbar-slot-inner` en `globals.css`). */
const ANIMATION_MS: Record<MotionIntensity, number> = {
  // `--duration-slow`: el techo de 320 ms de CLAUDE.md.
  full: 320,
  reduced: 120,
  // Fundido de 100 ms, sin desplazamiento.
  minimal: 100,
};

/** Tiempo de bloqueo tras un cambio: lo que dura la animación (sin margen: ya no hay ajuste de layout que esperar). */
export function tabBarLockMs(intensity: MotionIntensity): number {
  return ANIMATION_MS[intensity];
}

export interface TabBarScrollSample {
  /** `scrollTop` crudo del scroller (puede venir negativo o pasado del final por el rebote de iOS). */
  top: number;
  clientHeight: number;
  scrollHeight: number;
  /** Alto que ocupan las barras (tab bar + header, con safe area): define "contenido corto". */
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
  let lastScrollHeights = new WeakMap<object, number>();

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
      const previousHeight = lastScrollHeights.get(source);
      lastScrollHeights.set(source, scrollHeight);

      if (frozen) {
        accumulated = 0;
        return null;
      }
      // Primera lectura de este scroller, o scroller horizontal (el carrusel de
      // cuentas): sin movimiento vertical no hay nada que decidir. Va antes de la
      // zona superior: un scroller horizontal tiene `top = 0` y no debe revelar la barra.
      const delta = previous === undefined ? 0 : top - previous;
      if (delta === 0) return null;

      // Arriba de todo y contenido corto mandan SIEMPRE, también durante el bloqueo: un
      // salto único hasta el tope (sin más eventos después) no puede dejar la barra
      // oculta ahí. Al final NO hay regla (#120): bajar hasta el final la deja oculta.
      const atTop = top <= TOP_ZONE_PX;
      const shortContent = maxTop < tabBarHeight;
      if (atTop || shortContent) {
        accumulated = 0;
        return state === "hidden" ? change("visible", now, lockMs) : null;
      }

      // Un recorte por contenido que se achica (el virtualizador mide filas más bajas que su estimación y el
      // navegador baja `scrollTop` al nuevo máximo) no es un gesto hacia arriba: sin esto, bajar hasta el final de
      // /transactions volvía a mostrar las barras (#120).
      if (delta < 0 && previousHeight !== undefined && scrollHeight < previousHeight) {
        accumulated = 0;
        return null;
      }

      // Durante el bloqueo se sigue la posición (para que la inercia de un gesto que
      // ya cambió el estado no cuente como uno nuevo) pero no se decide nada más.
      if (now < lockedUntil) {
        accumulated = 0;
        return null;
      }

      // Histéresis: el acumulador se reinicia al cambiar de dirección.
      accumulated = Math.sign(delta) === Math.sign(accumulated) ? accumulated + delta : delta;

      if (state === "visible" && accumulated >= HIDE_AFTER_PX) {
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
      lastScrollHeights = new WeakMap();
    },
  };
}
