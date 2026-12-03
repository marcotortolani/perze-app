"use client";

import type { ReactNode } from "react";
import { Button, Keypad, Sheet } from "@/design-system";

export interface KeypadSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  /** La cifra que se está escribiendo (un `<Amount>` o un porcentaje). */
  hero: ReactNode;
  /** Línea de apoyo bajo la cifra (el calculado, el total en vivo). */
  caption?: string | undefined;
  /** Error que propone la corrección; no reemplaza a `caption`. */
  error?: string | null | undefined;
  /** Lo que va arriba de la cifra (por ejemplo, las tasas ya usadas). */
  above?: ReactNode;
  /** Para anunciar la cifra por `aria-live` en cada tecla. */
  announceValue?: string | undefined;
  onKey: (key: string) => void;
  onClear: () => void;
  confirmLabel: string;
  confirmDisabled?: boolean | undefined;
  onConfirm: () => void;
  secondaryLabel?: string | undefined;
  onSecondary?: (() => void) | undefined;
}

/**
 * Sheet con `<Keypad>` sin operadores: el patrón de M2 para el neto, la tasa a medida, el impuesto
 * corregido y el % del socio. Nunca un `<input type="number">` (CLAUDE.md). El caller decide cómo se
 * arma el texto con cada tecla; acá solo vive la superficie.
 */
export function KeypadSheet({ open, title, onClose, hero, caption, error, above, announceValue, onKey, onClear, confirmLabel, confirmDisabled, onConfirm, secondaryLabel, onSecondary }: KeypadSheetProps) {
  return (
    <Sheet open={open} title={title} onClose={onClose} height="auto">
      <div className="flex flex-col gap-4">
        {above}
        <div className="flex flex-col items-center gap-1 text-center">
          {hero}
          {caption ? <div role="status" className="t-label text-text-muted">{caption}</div> : null}
          {error ? <div role="alert" className="t-label text-text-secondary">{error}</div> : null}
        </div>
        <Keypad operators={false} onKey={onKey} onClear={onClear} {...(announceValue !== undefined ? { announceValue } : {})} />
        <div className="flex flex-col gap-2">
          <Button size="lg" disabled={confirmDisabled} onClick={onConfirm}>
            {confirmLabel}
          </Button>
          {secondaryLabel && onSecondary ? (
            <Button variant="ghost" onClick={onSecondary}>
              {secondaryLabel}
            </Button>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}
