import type { CaptureKind } from "@/stores/capture-draft-store";

/**
 * Fase de la oferta de instalar la PWA (decisión cerrada de CLAUDE.md:
 * "se ofrece después del primer gasto, una sola vez; si dice que no,
 * vuelve recién al décimo gasto").
 *
 * - `pending`: todavía no se resolvió la primera oferta.
 * - `declined`: dijo que no; queda pendiente la segunda y última.
 * - `done`: aceptó, o la segunda oferta ya se mostró. No vuelve nunca.
 */
export type PwaOfferPhase = "pending" | "declined" | "done";

/** Gastos guardados (total) a partir de los cuales vuelve la oferta tras un rechazo. */
export const SECOND_OFFER_EXPENSE_COUNT = 10;

export interface PwaInstallOfferInput {
  standalone: boolean;
  /** Hay `beforeinstallprompt` guardado, o la plataforma usa el flujo manual de iOS. */
  canInstall: boolean;
  /** `kind` del movimiento que se acaba de guardar. */
  savedKind: CaptureKind;
  /** Total de gastos guardados, ya contando el que se acaba de guardar. */
  expensesSaved: number;
  phase: PwaOfferPhase;
  /** Valor de `expensesSaved` en el momento del rechazo. */
  declinedAtCount: number;
}

/**
 * Qué oferta toca después de guardar un movimiento, si alguna. Pura: el
 * estado y el entorno entran por parámetro para poder probar cada regla.
 * Solo los gastos cuentan — ingresos y transferencias nunca disparan nada.
 * `declinedAtCount` evita que un rechazo tardío (ya pasado el décimo)
 * vuelva a ofrecer en el mismo gasto.
 */
export function decidePwaInstallOffer(input: PwaInstallOfferInput): "first" | "second" | null {
  if (input.standalone || !input.canInstall) return null;
  if (input.savedKind !== "expense") return null;

  if (input.phase === "pending") return input.expensesSaved >= 1 ? "first" : null;
  if (input.phase === "declined") {
    return input.expensesSaved >= SECOND_OFFER_EXPENSE_COUNT && input.expensesSaved > input.declinedAtCount ? "second" : null;
  }
  return null;
}

/**
 * La captura (`/add`) se abre tanto como pantalla como interceptada en
 * modal, y en los dos casos el pathname es `/add`. En modo ráfaga
 * (`burstMode`) sigue abierta después de guardar, así que la oferta espera
 * a que se cierre.
 */
export function isCapturePath(pathname: string | null): boolean {
  return pathname === "/add" || (pathname?.startsWith("/add/") ?? false);
}
