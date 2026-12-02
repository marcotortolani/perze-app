/**
 * Serializa TODO el trabajo de sync (push del outbox y pull incremental) en
 * una sola cola por pestaña. Sin esto, `pullFromRemote` corre desde tres
 * lugares a la vez (tick de 30s, Realtime con debounce de 300ms, y los
 * repos que fuerzan un pull después de una operación grande) y puede
 * solaparse con `drainOutbox`. El solapamiento concreto que rompía:
 *
 *   1. El pull A manda el SELECT de `categories` (foto sin la subcategoría
 *      recién creada, porque todavía no se pushed).
 *   2. Mientras esa respuesta viaja, otro tick drena el outbox: el INSERT
 *      llega al servidor y `markSynced()` borra la entrada de la cola.
 *   3. El pull A retoma: la fila local existe, la foto vieja no la trae, y
 *      el outbox ya no la bloquea → `commitSimpleTable` la poda. La
 *      subcategoría "desaparece a los segundos" aunque esté bien guardada
 *      en Postgres.
 *
 * La cola es un encadenado de promesas, no un semáforo: cada trabajo corre
 * cuando terminó el anterior, los errores no cortan la cadena (cada caller
 * conserva su propio rechazo) y no hay riesgo de deadlock porque ni el push
 * ni el pull se llaman entre sí.
 *
 * TEC-07 — la cola en memoria es por pestaña: dos pestañas abiertas seguían
 * drenando el mismo outbox a la vez (tick de 30s + Realtime en cada una).
 * Por eso, cuando existe, además se toma un Web Lock del origen
 * (`navigator.locks`): el navegador serializa entre pestañas y lo suelta
 * solo si la pestaña muere. Sin la API (tests, navegadores viejos) queda el
 * comportamiento por pestaña de siempre.
 */
const SYNC_LOCK_NAME = "perze-sync";

let chain: Promise<unknown> = Promise.resolve();

async function withCrossTabLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks) return fn();
  return await locks.request(SYNC_LOCK_NAME, () => fn());
}

export function withSyncLock<T>(fn: () => Promise<T>): Promise<T> {
  const guarded = () => withCrossTabLock(fn);
  const run = chain.then(guarded, guarded);
  // La cadena traga el error para no envenenar al siguiente; `run` (lo que
  // recibe el caller) lo propaga intacto.
  chain = run.catch(() => {});
  return run;
}
