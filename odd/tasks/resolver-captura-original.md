# Resolver cotización original → cuenta (#055)

Cierra los dos pendientes de #053: resolver desde el detalle la conversión de captura (original → cuenta) y que el mail del resumen excluya y cuente esas capturas.
Rama: `ticket-55-feat-perze-resolver-cotizacion-original`. Tarjeta: <https://trello.com/c/LS9gqN6B>.

## Specs

- S1 "un flujo que escriba `originalRate`, recalcule `amount` y ajuste el saldo de la cuenta. Tiene que ir por el outbox y con Deshacer."
- S2 "Resolver desde el detalle acredita el monto correcto y el saldo, con tests en bigint."
- S3 "sumar `fxRate` y `original*` al schema y a la consulta, para que el mail use `isMissingRate`."
- S4 "El mail excluye y cuenta las capturas sin tasa (test)."
- S5 "**No:** cambiar el esquema de la base." Sin migraciones: tampoco cambia la RPC `summary_transactions`. "la Edge Function la despliega Marco."
- S6 "Build, lint, tipos y tests en verde."

## Diseño

### T1: cliente

- `src/features/movements/resolve-pending-fx.ts`:
  - `canResolveCaptureFx(tx)`: `hasMissingCaptureRate(tx)` y `kind` `expense` o `income`. En una transferencia habría que recalcular también el destino: queda como hoy, solo con el aviso.
  - `resolvePendingCaptureFx({ transactionId, baseCurrency, rate })`: si no se puede resolver devuelve la fila sin tocar (nunca pisa un `originalRate`). `amount = convert(money(originalAmount, originalCurrency), currencyCode, rate)`. `amountBase = fxRate === null ? null : convert(amount, baseCurrency, fxRate)`: `fxRate` está congelado y no se toca (misma regla que `update-transaction.ts`). Escribe `{ amount, originalRate, amountBase }` con `transactionsRepo.update`. Si el monto da 0 lanza error y no escribe: el CHECK `amount_sign` solo acepta `amount = 0` con `original_rate` NULL y el outbox quedaría trabado.
  - `buildCaptureFxUndoPatch(tx)`: patch con los valores previos de `amount`, `originalRate`, `amountBase` y todos los `fx*`. Incluye los `fx*` porque si en el medio se resuelve la otra conversión, restaurar solo `amountBase: null` violaría el CHECK `fx_pair`.
- `src/features/movements/ResolveCaptureFxSheet.tsx`: hoja propia, para no tocar el flujo cuenta → base del detalle. Copia el patrón de `/accounts/resolve-fx` (E8): `Sheet`, `SegmentedControl` de dirección, `FxEditor`, `Keypad`. Diferencias:
  - Pide la tasa con `fxRepo.resolve({ base: originalCurrency, quote: currencyCode, date: occurredAt.slice(0, 10), scope })`, con `scope` de `captureScopeFor(account, { captureRateScope: "card" })`: igual que la captura y la edición.
  - Si `shouldInvertRateForDisplay(rate)`, abre en la dirección invertida (1 UYU = 38 ARS).
  - Sin cotización arranca en `0n`, nunca en 1 (`CLAUDE.md` § needs_fx). Cambiar la dirección con `0n` no invierte (`invertRate` lanza).
  - Muestra el monto resultante en la moneda de la cuenta con `<Amount>`; Confirmar queda deshabilitado si da 0.
  - Al confirmar: `resolvePendingCaptureFx`, invalidar, cerrar y `showUndoToast` con el patch inverso (`common.undo`, `common.undoFailed`).
- `TransactionDetailContent.tsx`: en la tarjeta "Tipo de cambio usado", botón `transactions.detail.resolveFx` debajo del aviso cuando `canResolveCaptureFx(transaction)`. Se reusan los textos existentes; no hacen falta claves nuevas.
- Tests: unitarios en `resolve-pending-fx.test.ts` con fake-indexeddb y bigint exacto (gasto, ingreso, cuenta en otra moneda que la base con y sin `fxRate`, saldo, outbox, deshacer, no pisa, monto 0 no escribe, transferencia no). E2E `e2e/resolve-capture-fx.spec.ts` en modo demo.

### T2: mail

- La RPC `summary_transactions` no devuelve id ni `original_*`, y cambiar su firma es una migración (S5). La Edge Function hace una segunda consulta a `transactions` con los mismos filtros que la RPC (hogar, `deleted_at` null, `status <> 'draft'`, rango, `visibility = household` o `created_by` = miembro) más `needs_capture_fx = true`.
- Las filas de la RPC siguen siendo la autoridad de qué ve cada miembro (incluye la visibilidad de la cuenta): la consulta solo completa filas que la RPC ya devolvió, nunca agrega. Se emparejan las de `amount_base` `"0"` por `kind` + `occurred_at` + `category_id`, consumiendo cada captura una sola vez. Las de `amount_base` null ya se excluyen y se cuentan.
- Función pura `supabase/functions/_shared/summary-captures.ts` con test (vitest ya incluye `_shared`). `bigint` y `numeric` se piden como `::text`.
- Solo el período actual: en el anterior una captura vale 0 y no cambia la comparación.
- `route.ts`: `transactionSchema` suma `fxRate`, `originalAmount`, `originalCurrency`, `originalRate`, opcionales y nullables, así el orden de deploy no importa. `fxRate` ausente no se convierte en null: `isMissingRate` trata `null` como sin cotización y `undefined` como desconocido.
- Se quitan los dos `TODO(#053-mail)`; se actualiza `docs/resumen-mensual-por-mail.md`.

## Tasks

- [x] T1 S1, S2: cliente (worker)
- [x] T2 S3, S4, S5: mail (worker). Risk: item 6 (la consulta de la Edge Function no tiene test ni se corrió contra una base)
- [x] T3 S6: versión, changelogs, `CLAUDE.md`, checks, capturas y revisión (parent)

## Log

- L1 (tarjeta #055, verbatim): "Cerrar dos pendientes que dejó #053." "Un gasto capturado en ARS en una cuenta UYU sin tasa queda con `amount` en 0 y `originalRate` null." "\"Resolver tipo de cambio\" (`resolvePendingFx`) solo resuelve cuenta → base: escribe `fxRate` y `amountBase`." "`app/api/emails/monthly-summary/route.ts` y la Edge Function `supabase/functions/monthly-summary` solo traen `amountBase`."
- L2 Entrega: `feature-branch-chain`; corrida sin supervisión, un solo PR que abre la factory contra `test`.
- L3 Evidencia: suite 309 archivos / 2844 tests en verde, tipos y build bien, lint 0 errores (6 avisos previos). E2E `resolve-capture-fx.spec.ts` 4/4. Capturas a 375×812 y 1440×900 revisadas. Sin `deno` en la Mac: `monthly-summary/index.ts` no se verificó con tipos ni se ejecutó.
- L5 Verificación independiente, dos bloqueantes corregidos: (a) la consulta de capturas no filtraba por visibilidad de la cuenta y podía emparejar una captura privada con una fila visible: ahora pasa por `can_see_as`; de paso, una captura sin `fx_rate` ya no consume una fila ajena en 0; (b) cambiar la dirección de la tasa la redondeaba y cambiaba el monto: el estado guarda siempre la tasa canónica sin redondear, y el teclado solo la reemplaza si cambian los dígitos (la dirección se elige afuera del teclado).
- L4 Quedan afuera: resolver capturas en lote en `/accounts/resolve-fx`, transferencias capturadas sin tasa, y contar en el mail las transferencias pendientes (#020), que la app sí cuenta.
- L6 Recheck independiente sin bloqueantes. Revisión nativa aprobada (`review-8bed2fdeedb4943a`, lentes risk y reliability). Avisos no bloqueantes, para otra tarjeta: Deshacer con una hoja vieja abierta en dos pestañas (R1-1 y R3-001, refutados); avisar si falla la consulta de la tasa o la confirmación (R3-002, R3-003); test automático del filtro de visibilidad de la Edge Function (R3-004).
- L7 Commits: mail en `feat(emails)`, cliente y versión en `feat(movements)` (ver git log).
