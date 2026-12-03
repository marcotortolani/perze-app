"use client";

import { useEffect, useRef } from "react";
import type { ClipboardEvent, CSSProperties, KeyboardEvent } from "react";
import { useTranslations } from "next-intl";

export interface OtpInputProps {
  length?: number | undefined;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean | undefined;
  /** Mientras se verifica el código contra el servidor — no bloquea visualmente, solo evita doble submit. */
  disabled?: boolean | undefined;
  /** Enfoca la primera casilla al montar (pantalla dedicada al código, como A3). */
  autoFocus?: boolean | undefined;
  /** Cada cambio de valor refoca la primera casilla y selecciona su contenido (p. ej. tras un error). */
  focusKey?: number | undefined;
  style?: CSSProperties | undefined;
}

/**
 * Seis casillas de un dígito con autofill — código de verificación de A3.
 *
 * D9/auditoría: cada casilla era un `<input>` sin `aria-label` — un lector
 * de pantalla las anunciaba como seis campos de texto sin contexto ("editar
 * texto", sin más). Ahora cada una anuncia "dígito N de M" y el conjunto
 * lleva `role="group"` con un label que identifica el campo completo.
 *
 * Pegar el código: `onPaste` en cada casilla ya lo distribuye si el
 * usuario pega manualmente ahí (Ctrl+V o mantener presionado → Pegar),
 * pero eso no es descubrible — nada en pantalla sugiere que se puede pegar
 * en una casilla de un solo dígito. El botón "Pegar código" de abajo hace
 * lo mismo con un solo tap, vía `navigator.clipboard.readText()` — no
 * reemplaza el paste nativo (que sigue andando), lo hace visible.
 */
export function OtpInput({ length = 6, value, onChange, invalid = false, disabled = false, autoFocus = false, focusKey = 0, style }: OtpInputProps) {
  const t = useTranslations();
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");
  const canPasteFromClipboard = typeof navigator !== "undefined" && !!navigator.clipboard?.readText;

  // UX-16: tras un error el input estuvo `disabled` (verificando) y perdió el
  // foco; sin esto cada reintento pedía un tap extra. Si sigue deshabilitado
  // se espera al próximo render (la dependencia `disabled` lo reintenta).
  const handledFocusKey = useRef(focusKey);
  useEffect(() => {
    if (disabled || handledFocusKey.current === focusKey) return;
    handledFocusKey.current = focusKey;
    const first = refs.current[0];
    first?.focus();
    first?.select();
  }, [focusKey, disabled]);

  const applyPasted = (raw: string) => {
    const pasted = raw.replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    refs.current[Math.min(pasted.length, length - 1)]?.focus();
  };

  const setDigit = (i: number, d: string) => {
    const next = digits.slice();
    next[i] = d;
    onChange(next.join(""));
    if (d && i < length - 1) refs.current[i + 1]?.focus();
  };

  // UX-16: el autofill de iOS/Android entrega el código completo a una sola
  // casilla. Con varios dígitos se distribuye; el caso de 2 dígitos sobre una
  // casilla ya llena es el usuario tipeando encima, y gana el último.
  const onInputChange = (i: number, raw: string) => {
    const onlyDigits = raw.replace(/\D/g, "");
    if (onlyDigits.length > 1 && !(onlyDigits.length === 2 && digits[i])) {
      applyPasted(onlyDigits);
      return;
    }
    setDigit(i, onlyDigits.slice(-1));
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[i] && i > 0) refs.current[i - 1]?.focus();
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    applyPasted(e.clipboardData.getData("text"));
  };

  const handlePasteButton = async () => {
    try {
      const text = await navigator.clipboard.readText();
      applyPasted(text);
    } catch {
      // Permiso denegado o portapapeles vacío/no textual — el usuario
      // siempre puede seguir pegando a mano en una casilla.
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, ...style }}>
      <div role="group" aria-label={t("ds.otpInput.groupLabel")} style={{ display: "flex", gap: 8 }}>
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            value={d}
            aria-label={t("ds.otpInput.digitLabel", { index: i + 1, total: length })}
            aria-invalid={invalid || undefined}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            // Sin `maxLength`: con 1 el navegador descarta el autofill de 6 dígitos.
            autoFocus={i === 0 && autoFocus}
            disabled={disabled}
            onChange={(e) => onInputChange(i, e.target.value)}
            onKeyDown={(e) => onKeyDown(i, e)}
            onPaste={onPaste}
            style={{
              width: 44,
              height: 56,
              textAlign: "center",
              background: "var(--surface-3)",
              color: "var(--text-primary)",
              border: `1px solid ${invalid ? "var(--critical)" : "var(--border)"}`,
              borderRadius: "var(--radius-input)",
              fontFamily: "var(--font-mono)",
              fontVariantNumeric: "tabular-nums",
              fontSize: 22,
              fontWeight: 600,
              outline: "none",
            }}
          />
        ))}
      </div>
      {canPasteFromClipboard ? (
        <button
          type="button"
          onClick={handlePasteButton}
          disabled={disabled}
          style={{
            background: "none",
            border: 0,
            // UX-06: 44 px de alto; el margen negativo conserva el layout de antes.
            display: "inline-flex",
            alignItems: "center",
            minHeight: 44,
            padding: "0 8px",
            margin: "-10px -8px",
            cursor: disabled ? "default" : "pointer",
            color: "var(--primary-ink)",
            fontFamily: "var(--font-sans)",
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          {t("ds.otpInput.pasteCode")}
        </button>
      ) : null}
    </div>
  );
}
