"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { isInTopLayer } from "../core/Overlay";

/** Cuánto dura el estado "presionada" de la tecla cuando la tocó el teclado físico. */
const FLASH_MS = 100;

/** Keypads montados, en orden de montaje: con dos visibles en la misma capa, solo el último escucha. */
const registry: { id: symbol; ref: RefObject<HTMLElement | null> }[] = [];

export interface UseKeypadKeyboardOptions {
  /** Contenedor del keypad: sirve para saber si está visible y en la capa de arriba. */
  containerRef: RefObject<HTMLElement | null>;
  /** La MISMA función que el tap: recibe '0'-'9', el separador, o 'backspace'. */
  onKey: (key: string) => void;
  /**
   * Tecla que mapean `,` y `.` (el separador del ajuste de Formato). Sin
   * esto, ambas se ignoran — el `PinKeypad` no tiene coma.
   */
  decimalSeparator?: string | undefined;
  /** Enter. El caller lo pasa solo cuando la acción primaria está habilitada. */
  onSubmit?: (() => void) | undefined;
  /** `false` en el PIN: mantener una tecla apretada no tiene que tipear dígitos en serie. */
  allowRepeat?: boolean | undefined;
}

function isEditable(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return (el as HTMLElement).isContentEditable === true || el.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]') !== null;
}

function isVisible(el: HTMLElement): boolean {
  return el.getClientRects().length > 0;
}

/**
 * Teclado físico para `Keypad` y `PinKeypad` (#130). Un único listener en
 * `window` que llama a la misma `onKey` que el tap — sin lógica duplicada.
 * Devuelve la tecla a mostrar presionada ~100 ms.
 *
 * Esc no se maneja acá: lo resuelve el contenedor (`Overlay` o la pantalla).
 */
export function useKeypadKeyboard({ containerRef, onKey, decimalSeparator, onSubmit, allowRepeat = true }: UseKeypadKeyboardOptions): string | null {
  const [flashKey, setFlashKey] = useState<string | null>(null);
  // Refs para que el listener se registre una vez por montaje: los callers
  // pasan closures nuevas en cada render.
  const latest = useRef({ onKey, onSubmit, decimalSeparator, allowRepeat });
  useEffect(() => {
    latest.current = { onKey, onSubmit, decimalSeparator, allowRepeat };
  });
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(flashTimer.current), []);

  useEffect(() => {
    const id = Symbol("keypad");
    registry.push({ id, ref: containerRef });

    const flash = (key: string) => {
      setFlashKey(key);
      clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setFlashKey(null), FLASH_MS);
    };

    function isOwner(): boolean {
      for (let i = registry.length - 1; i >= 0; i--) {
        const entry = registry[i]!;
        const el = entry.ref.current;
        if (el && isVisible(el) && isInTopLayer(el)) return entry.id === id;
      }
      return false;
    }

    function onKeyDown(e: KeyboardEvent) {
      // IME en composición (`isComposing` o `key === "Process"`): la tecla pertenece al
      // editor de entrada, no al keypad — sin esto un dígito a medio componer se colaba.
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.key === "Process") return;
      if (isEditable(document.activeElement)) return;
      const { onKey: press, onSubmit: submit, decimalSeparator: sep, allowRepeat: repeatOk } = latest.current;

      let key: string | null = null;
      if (/^[0-9]$/.test(e.key)) key = e.key;
      else if (e.key === "Backspace") key = "backspace";
      else if ((e.key === "," || e.key === ".") && sep !== undefined) key = sep;
      const isSubmit = key === null && e.key === "Enter" && submit !== undefined;
      if (key === null && !isSubmit) return;
      if (e.repeat && (!repeatOk || isSubmit)) return;
      if (!isOwner()) return;

      if (isSubmit) {
        // Un botón o link enfocado fuera del keypad (Chip, Cancelar) conserva
        // su Enter. Radios y tabs no se activan con Enter, así que tocar
        // "Transferencia" y apretar Enter sigue guardando.
        const active = document.activeElement;
        if (active?.closest('button:not([role="radio"]):not([role="tab"]), a[href], summary, [role="button"]') && !containerRef.current?.contains(active)) return;
        e.preventDefault();
        submit?.();
        return;
      }
      // Evita que Enter/espacio sobre la tecla enfocada la vuelva a "tocar",
      // y que Backspace navegue hacia atrás en algunos navegadores.
      e.preventDefault();
      flash(key!);
      press(key!);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      const at = registry.findIndex((r) => r.id === id);
      if (at !== -1) registry.splice(at, 1);
    };
  }, [containerRef]);

  return flashKey;
}
