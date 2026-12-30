"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { getDb } from "@/lib/db/client";
import { outbox } from "./outbox";
import { drainOutbox } from "./sync-worker";
import { pullFromRemote } from "./pull";
import { useSyncActivityStore } from "@/stores/sync-activity-store";
import { invalidateAfterFailedPull, invalidateAfterPull } from "./invalidate-after-pull";
import { retryPendingPurgeFinish } from "@/lib/repos/purge-household-repo";
import { processPendingCardLinks } from "@/features/cards/pending-card-links";
import { processPendingDebtLinks } from "@/features/debts/pending-debt-links";
import { clearDemoOutboxLeftovers, hasDemoCookieWithoutSession, isLocalDemoData, refreshDemoDbFlag } from "@/lib/demo/demo-session";

const POLL_INTERVAL_MS = 30_000;
const CURRENT_HOUSEHOLD_META_KEY = "currentHouseholdId";

/** Suma un pull al store y devuelve su `release`, que resta una sola vez. */
function beginTrackedPull(): () => void {
  const { beginPull, endPull } = useSyncActivityStore.getState();
  beginPull();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    endPull();
  };
}

/**
 * Dispara el ciclo de sync (BASE-05 + AC-14, `docs/plan-sync-incremental.md`):
 * al montar, cuando vuelve la conexión, y cada 30s. Push primero, pull
 * después, siempre en ese orden — lo local pendiente sube antes de que
 * el pull traiga la foto del servidor, así el merge del pull ve el outbox
 * más al día.
 *
 * El pull corre SIEMPRE que hay household activo, sin importar si el
 * outbox tiene algo pendiente — a diferencia del push. Un dispositivo que
 * solo lee (nunca escribió nada) tiene el outbox vacío por definición: si
 * el pull quedara adentro del `if (pending > 0)` del push, nunca vería lo
 * que otro dispositivo cargó. Es exactamente el caso de uso que este ciclo
 * existe para cubrir.
 *
 * Un fallo en cualquiera de los dos pasos nunca tira la app ni pierde una
 * mutación: `drainOutbox()` deja cada entrada fallida en la cola con su
 * error (`markFailed`), y un pull fallido simplemente reintenta en el
 * próximo tick con el mismo watermark.
 */
export function useSyncLoop(): void {
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);
  if (supabaseRef.current === null) supabaseRef.current = createClient();
  const queryClient = useQueryClient();

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const inFlight = new Set<() => void>();

    async function tick() {
      if (cancelled) return;
      try {
        // #052 — en demo no hay a dónde sincronizar: se limpian restos de un
        // demo viejo y se sale sin drenar ni hacer pull. Solo con la señal fuerte.
        if (hasDemoCookieWithoutSession()) {
          await refreshDemoDbFlag();
          if (isLocalDemoData()) {
            await clearDemoOutboxLeftovers();
            // En demo los datos locales son la única verdad: no hay pull que
            // esperar para que el motor de recurrentes pueda correr.
            const demoHouseholdId = (await getDb().meta.get(CURRENT_HOUSEHOLD_META_KEY))?.value as string | undefined;
            if (demoHouseholdId) useSyncActivityStore.getState().markPulled(demoHouseholdId);
            return;
          }
        }
        const online = typeof navigator === "undefined" || navigator.onLine;
        if (online) {
          const pending = await outbox.count();
          if (pending > 0) {
            const drained = await drainOutbox(supabaseRef.current!);
            // `drainOutbox` puede crear conflictos sin que el pull de abajo
            // vea una sola fila nueva (el conflicto es sobre algo que YA
            // estaba en Dexie) — esa key se invalida acá, aparte de la
            // invalidación scopeada del pull.
            const householdIdForConflicts = (await getDb().meta.get(CURRENT_HOUSEHOLD_META_KEY))?.value as string | undefined;
            if (!cancelled && drained.conflicts > 0 && householdIdForConflicts) {
              queryClient.invalidateQueries({ queryKey: ["conflicts", householdIdForConflicts] });
            }
          }

          // Vínculos de pago de tarjeta que esperaban a que la transferencia
          // subiera (FK a `transactions`): recién ahora, con el outbox
          // drenado, se pueden completar. Best-effort e idempotente; en demo
          // no hay servidor al que escribir.
          if (!isLocalDemoData()) await processPendingCardLinks().catch(() => {});
          if (!isLocalDemoData()) await processPendingDebtLinks().catch(() => {});

          const householdId = (await getDb().meta.get(CURRENT_HOUSEHOLD_META_KEY))?.value as string | undefined;
          if (householdId) {
            // Best-effort, sin bloquear el pull si falla — ver el comentario
            // de `markPurgeFinishPending` (`purge-household-repo.ts`): sin
            // marcador pendiente esto no hace nada, así que en régimen
            // normal es un `meta.get()` de más, no una llamada de red.
            await retryPendingPurgeFinish(householdId).catch(() => {});
            // #104 — el header pulsa mientras baja datos; `finally` lo apaga
            // también si el pull falla (si no, quedaría "sincronizando" para siempre).
            // Cada pull resta solo lo suyo, una vez (`release` es idempotente y
            // el cleanup del efecto también lo llama si el pull sigue en vuelo).
            const release = beginTrackedPull();
            inFlight.add(release);
            try {
              const result = await pullFromRemote(householdId);
              useSyncActivityStore.getState().markPulled(householdId);
              // Sin mirar `cancelled`: lo que este pull escribió no vuelve a contar como novedad.
              invalidateAfterPull(queryClient, result, { pushed: pending > 0 });
            } catch (error) {
              invalidateAfterFailedPull(queryClient);
              throw error;
            } finally {
              release();
              inFlight.delete(release);
            }
          }
        }
      } catch {
        // AC-17b (`docs/auditoria-acceso.md`) — antes `outbox.count()`
        // corría FUERA de todo catch: un rechazo suyo (típico:
        // DatabaseClosedError, porque `DbOwnerSync` cierra/borra la base
        // Dexie justo en el login) mataba la promesa de tick ANTES de
        // re-armar el timer, y el loop de sync quedaba muerto en silencio
        // para toda la sesión — nada volvía a drenar hasta recargar la
        // página. Mismo tratamiento para el pull: el próximo tick
        // reintenta lo que sea que haya fallado, con el watermark que
        // haya quedado guardado.
      } finally {
        if (!cancelled) timer = setTimeout(tick, POLL_INTERVAL_MS);
      }
    }

    void tick();

    const onOnline = () => void tick();
    window.addEventListener("online", onOnline);

    return () => {
      cancelled = true;
      for (const release of inFlight) release();
      inFlight.clear();
      if (timer) clearTimeout(timer);
      window.removeEventListener("online", onOnline);
    };
  }, [queryClient]);
}
