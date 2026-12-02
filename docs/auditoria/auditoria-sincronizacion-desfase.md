Los tres puntos están implementados y validados; el review corre en background y reporto sus hallazgos cuando termine. Resumen de lo que cambió:

1. liveRecalc completado — investments-trend.ts, allocation/page.tsx y net-worth-value.ts ahora pasan liveRecalc: true, igual que los hooks de patrimonio neto.

2. Los dos gaps del descarte, cerrados:

   - transactionsRepo.adoptServerRow(row) (nuevo): pone la fila del servidor y aplica su efecto de saldo optimistamente. discardOutboxEntry lo usa vía un re-fetch puntual best-effort cuando op !== 'insert' — descartar un update atascado ya no hace desaparecer la transacción del dispositivo.
   - Descartar una entrada conflict ahora borra también su fila espejo de db.conflicts, así no queda una card de resolución cuyo keepLocal resucitaría lo descartado.

3. Tests nuevos — 4 en outbox-actions.test.ts (insert dead sin round-trip, update dead re-adopta la versión remota, update dead sin fila remota, conflict limpia el espejo) y 3 en fx-repo.test.ts para la rama TTL (revalida a los >15 min, sirve cache fresco, captura sin liveRecalc intacta).

Bonus: el primer test de TTL destapó un bug preexistente en resolve() — tras un refetch, la re-resolución corría sobre cache viejo + records frescos juntos, y ante la misma identidad (asOf+provider+quoteKind) ganaba el viejo: el caller recibía el rate desactualizado aunque Dexie ya tuviera el corregido. Afectaba también al botón "Actualizar" de E6. Lo arreglé deduplicando a favor del record fresco.

Validación: suite completa 960/962 — las 2 que fallan son de /api/prices y reproducen en el árbol limpio sin mis cambios (preexistentes, parecen sensibles a la hora del snapshot; vale la pena mirarlas aparte). Lint limpio (solo warnings preexistentes ajenos), pnpm build sin errores.

Cuando llegue el resultado del review te paso los hallazgos verificados.

✻ Waiting for 1 dynamic workflow to finish

⏺ Dynamic workflow "Workflow-backed code review — one finder per correctness angle plus one finder covering all cleanup angles, an independent verifier for every distinct (file, line) location across the pooled candidates, then a ranked, capped findings report." completed · 12m 2s

Read 1 file
Invalid tool parameters

⏺ Code review(high · 10 findings)
src/lib/offline/pull.ts
● 90 [correctness] blockingAccountIds only reads the payload's current accountId/counterAccountId, so a pending edit that moved a transaction to another account leaves the previous account unblocked and refremistically-corrected local balance with the stale server balance.
● 86 [correctness] Excluding 'conflict'/'dead' entries from balance blocking lets the server balance overwrite the local one while the dead entry's local transaction row is still displayed (pullTransactions never prunes it and blockedEntityIds still protects the row for any-status entries), so list and balance disagree until the entry is ma
● 327 [correctness] pullFromRemote now calls fxRepo.syncFromServer on every sync tick, and putManualOverrideLocal writes the server override over the same Dexie identity — clobbering a newer local manual override whose best-effort push failed (overrides don't go through the outbox).
src/lib/offline/outbox-actions.ts
● 55 [correctness] discardOutboxEntry only discards one outbox entry, but multiple entries can exist for the same transaction (every edit enqueues a new row); a surviving pending/failed sibling later pushes its full-row payload, resurrecting the state the user just discarded.
● 56 [correctness] Discarding a conflict-status transaction entry local row and the conflicts mirror without usingconflict.serverPayload — the locally-available server copy — so the transaction vanishes with no way back via pull.
src/lib/repos/conflicts-repo.ts
● 88 [correctness] keepServer replaces the local transaction row whout adjusting the account balance delta, and the new clearConflicttransaction row is still displayed (pullTransactions never prunes it and blockedEntityIds still protects the row for any-status entries), so list and balance disagree until the entry is manually discarded.
● 327 [correctness] pullFromRemote now calls fxRepo.syncFromServer on every sync tick, and putManualOverrideLocal writes the server override over the same Dexie
identity — clobbering a newer local manual overh failed (overrides don't go through the outbox).
src/lib/offline/outbox-actions.ts
● 55 [correctness] discardOutboxEntry only discards one outbox entan exist for the same transaction (every edit enqueues a new row); asurviving pending/failed sibling later pushes its full-row payload, resurrecting the state the user just discarded.
● 56 [correctness] Discarding a conflict-status transaction entry local row and the conflicts mirror without usingconflict.serverPayload — the locally-available server copy — so the transaction vanishes with no way back via pull.
src/lib/repos/conflicts-repo.ts
● 88 [correctness] keepServer replaces the local transaction row with the server version without adjusting the account balance delta, and the new clearConflict makes the discrepancy immediately visible by unblocking the account for the next pull.
src/app/(app)/more/sync/page.tsx
● 97 [correctness] handleDiscard never calls refresh(), so after discarding a conflict-status outbox entry the now-deleted conflict's card stays rendered (useConflicts is a plain useQuery, not a live query).
● 190 [correctness] Widening the action gate from dead-only to failce the sync-worker: failed entries are auto-retried by listPendingonce their backoff expires, and discardOutboxEntry never re-checks or claims the entry's status.
● 197 [correctness] Discard is a one-tap, permanent, no-undo destructive action, violating the project rule 'reversible, no confirmable'; for a dead insert it irrecoverably deletes a transaction that exists nowhere else.
src/lib/repos/fx-repo.ts
● 333 [correctness] The liveRecalc refetch path uses fetch() with nting an unbounded network round-trip on the critical path ofnet-worth/allocation/investments queries that previously served instantly from cache; a failed refetch never updates fetchedAt so every
recompute retries.

El review terminó: 29 agentes, 30 candidatos verificados adversarialment (ya reportados arriba en el panel de findings). El veredicto honesto: elfix original resolvió el bug reportado, pero el rediseño del bloqueo de saldos y el descarte introdujeron o destaparon problemas reales. Mi triage:

Bugs de la implementación nueva, arreglo directo (los haría ya):

- Descartar no descarta del todo — si la misma transacción tiene otra enada edición encola una fila nueva), esa hermana sobrevive y re-empuja lamutación descartada. Fix: el descarte de transactions limpia todas las entradas de ese entityId.
- Descarte offline de un conflicto pierde la fila teniendo la copia local — db.conflicts.serverPayload tiene la versión del servidor; hay que usarla como fallback cuando el re-fetch falla, antes de borrarla.
- handleDiscard no refresca la lista de conflictos — la card muerta queda en pantalla y su "conservar mío" resucita lo descartado. Una línea (refresh()).
- Race con el sync-worker al descartar una failed — el drain puede levanrrar la entrada del outbox condicionalmente primero (si sigue en estadodescartable) y solo entonces tocar la fila local.
- keepServer nunca ajustó el saldo (preexistente, pero ahora visible al aplicar el delta reverso-local + efecto-servidor, como adoptServerRow.
- liveRecalc sin timeout — AbortSignal.timeout(...) en el fetch + un cooldown en memoria para no repetir el round-trip en cada recálculo cuando /api/fx no resuelve.

Decisiones de diseño que te dejo a vos:

- Cuenta movida de A → B con edición pendiente (pull.ts:90): la cuenta vieja queda desprotegida un ciclo de pull. Mitigable uniendo los payloads de todas las entradas del mismo entityId, pero el caso "el insert ya sincronizó y solo queda el update" no tiene la cuenta vieja en ningún lado — cobertura parcial, ventana corta y autocorrectiva. Yo aplicaría la mitigación parcial y listo.
- Entrada dead: la fila sigue visible pero el saldo ya no la cuenta (pulia directa de la decisión correcta (los terminales no congelan saldos para siempre). La salida limpia no es revertir sino señalizar: la fila ya lleva syncState, falta que la lista la marque y que un banner explique el desfasaje. Es una mejora de
  UI aparte, no un revert.
- Descarte sin deshacer — viola "reversible, no confirmable" y para un insert dead borra la única copia que existe. O toast con "Deshacer" (snapshot de entrada + fila, como
  ya hace softDelete), o justificar la excepción con un diálogo de confirm.
- El pull pisa un override manual local cuyo push falló — preexistente (los overrides no van por outbox), amplificado por sincronizar FX en cada tick. El fix de fondo es encolar el push del override; el parche barato es que syncFromServer no pise un override local más nuevo.

Nada de esto invalida lo que ya está: tests 50/50 en los suites tocados, build y lint limpios. Decime si avanzo con el primer grupo (y cuáles del segundo) y lo cierro con sus tests.

✻ Churned for 24m 39s

❯ compacta que estamos al limite de quedarnos sin credito y no vas a poder

/compact es un comando tuyo, no mío — escribilo directo en el prompt y el resumen automático conserva el estado. Para que nada se pierda, el estado mínimo:

Hecho y validado (working tree, sin commit): fix original + liveRecalc en 3 agregados de investing + adoptServerRow/descarte + fix dedup en resolve() + 7 tests nuevos. Suite 960/962 (2 fallas preexistentes de /api/prices), lint y build limpios.

Pendiente — esperando tu decisión: aplicar los 10 hallazgos del review (e diseño, recomendaciones ya dadas). Con un "dale" los aplico con outputmínimo.
