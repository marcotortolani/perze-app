# Saldo insuficiente con salida en transferencias, PayCardSheet y gasto sin cotización (#057)

Lleva el aviso con salidas de #031 (`FundsShortfallNotice`, `insufficient-funds.ts`) a los flujos que todavía muestran solo "Saldo insuficiente en {cuenta}".
Rama: `ticket-57-fix-perze-saldo-insuficiente-con-salida`. Entrega: una sola rama/PR contra `test`.

## Specs

- S1 "Transferencias desde una cuenta de liquidez sin saldo." En la captura, una transferencia que supera el saldo del origen muestra `FundsShortfallNotice` con Cargar ingreso, Ajustar saldo y Usar {cuenta}. "Cargar ingreso" estaciona la transferencia completa y al guardar el ingreso (o volver) la restaura. "Usar {cuenta}" nunca ofrece la cuenta destino.
- S2 "`PayCardSheet`: pagar la tarjeta sin saldo en la cuenta de origen." El paso del monto muestra el mismo aviso y las mismas salidas en vez de la línea crítica.
- S3 "Una cuenta en USD con un gasto en UYU sin cotización no se bloquea y puede quedar por debajo de 0." "En el caso 3, definir qué se compara cuando no hay tasa (nunca rate 1)." Definición:
  - Sin tasa no se convierte nada. Lo único que se compara es el saldo contra 0.
  - Saldo <= 0: no alcanza con ninguna tasa. Se bloquea, con aviso sin faltante y salidas (Cargar ingreso con monto vacío, Ajustar saldo, Usar {cuenta} en la moneda del gasto que lo cubra).
  - Saldo > 0: no se puede saber. **No se bloquea** (`CLAUDE.md`: "Nunca se bloquea el guardado" por falta de cotización); se muestra un aviso con salidas (Cargar tipo de cambio, Usar {cuenta} en la moneda del gasto).
  - Con la tasa cargada a mano se compara normalmente. La misma definición vale para una transferencia anclada al destino y para `PayCardSheet` cuando falta la tasa.
- S4 "No: cambiar la regla de saldo mínimo 0." Los pasivos siguen pudiendo ir en negativo en la captura; `PayCardSheet` conserva su gate actual para todas las cuentas de origen; la edición de un movimiento conserva la línea de siempre, sin salidas.
- S5 Con PIN bloqueado, ningún aviso muestra cifras ni ofrece Ajustar saldo o Usar {cuenta} (regla de #031).
- S6 Tests, textos en es/en/pt, `CHANGELOG.md` y `CHANGELOG-PUBLIC.md` con versión `0.63.1` (21 de diciembre de 2026), y capturas en demo a 375×812 y 1440×900.

## Design

### `src/features/capture/insufficient-funds.ts`

- `checkFunds({ debit, available, hasAmount })` devuelve `FundsCheck | null`:
  `{ status: "short", debit, shortfall: FundsShortfall }` (usa `computeFundsShortfall`) · `{ status: "emptyNoRate" }` · `{ status: "unknownNoRate" }` · `null` (alcanza, o no hay monto).
  `debit: null` con `hasAmount` significa "falta la tasa". No conoce el tipo de cuenta: los pasivos los filtra quien llama.
- `fundsCheckBlocks(check)`: `true` para `short` y `emptyNoRate`.
- `pickAlternativeAccount` suma `currency?` (default: la de `current`) para buscar en la moneda del monto cuando no hay tasa.
- `resolveFundsActions` / `resolveFundsMessage` cubren los estados nuevos (`emptyNoRate`, `unknownNoRate`).
- `buildIncomeDraftForShortfall` ya sirve para una transferencia (limpia destino, pin y tasas): agregar test.

### `src/features/capture/save-transaction.ts`

- `computeTransferDebitAmount`: en la rama no anclada, si la moneda capturada difiere de la de la cuenta hoy devuelve el número tipeado sin convertir (4.200 UYU contra un saldo en USD). Como ahora se muestran cifras, convertir con `draft.captureFxRateOverride ?? captureRate` (parámetro nuevo opcional al final, default `null`), `null` si no hay tasa. Nunca 1.

### `AmountStep` / `CaptureFlow`

- Un solo cálculo compartido del `FundsCheck` del borrador (función pura en `insufficient-funds.ts` o vecina, sin ciclo de imports), usado por el aviso y por `canSave`/`commitCategory`: gasto o transferencia, `null` para ingresos y pasivos.
- `AmountStep` pide la tasa de captura también para una transferencia no anclada en otra moneda. El bloque visual de conversión de captura sigue siendo solo para no-transferencias.
- `unknownNoRate` no se muestra mientras la tasa está cargando (`isLoading`); offline la query queda pausada y sí se muestra. `emptyNoRate` se muestra y bloquea siempre.
- `noticeVisible` (compacta y oculta Voz/Detalles) solo para estados que bloquean. Con `unknownNoRate` visible se oculta el botón suelto "Sin cotización — tocá…" (la acción del aviso abre el mismo teclado; en transferencia anclada, el de `counter`).
- Sin `onAddIncome` (edición): línea crítica de siempre, solo para `short`, igual que hoy.
- "Usar {cuenta}" en `CaptureFlow`: pasa por `handleSelectAccount` y después restaura el `draft.currency` previo, para no reinterpretar el monto tipeado en otra moneda.
- Candidatas de "Usar {cuenta}": `sourcePickerAccounts(accounts, draft.kind, draft.counterAccountId)`.
- `handleAddIncome`: marcar `appliedDefaultCurrencyRef.current = true`; si la captura abrió directo en transferencia, el default de moneda recordada se aplicaría al ingreso prellenado y reinterpretaría el faltante.
- `parkedHint` y `backToExpense` con variante de transferencia; el monto de una transferencia anclada se formatea en la moneda de su destino.

### `PayCardSheet`

- `source` se deriva de `accounts` por id (hoy es una copia: tras Ajustar saldo seguiría con el saldo viejo).
- Tasa efectiva = implícita del monto de origen mientras se edita ese campo (`rateFromAmounts`), si no `rateOverride`, si no la sugerida. Hoy confirmar con el campo de origen activo guarda con la tasa sugerida y no con lo tipeado, así que el gate se podía saltear. Un origen tipeado en 0 no cuenta como débito 0: se usa el derivado de la tasa, o `null` sin tasa.
- Salidas: Ajustar saldo (`AdjustBalanceSheet`, carga diferida como en `AmountStep`); Usar {cuenta} (de `sources`, conserva el monto de la tarjeta y resetea campo/tasa de origen); Cargar ingreso: cierra el sheet y va a `/add` con `prefillKind=income`, `prefillAccountId` (nuevo en `draftFromSearchParams`), `prefillCurrency` = moneda de la cuenta y `prefillAmountExpression` = faltante (sin monto con PIN bloqueado o sin tasa); sin tasa y con saldo: "Indicar cuánto sale" activa el campo de origen.
- La marca "Saldo insuficiente en X" bajo cada fila del selector de origen se queda: ahí la salida es elegir otra fila.

### `FundsShortfallNotice` / `AdjustBalanceSheet` / textos

- `FundsShortfallNotice` recibe `check` en vez de `shortfall` + `debit`, `purpose: "expense" | "transfer" | "cardPayment"` y la acción opcional de tasa (`{ label, onClick }`).
- Los textos de `capture.funds` que dicen "este gasto" usan ICU `{purpose, select, …}`: "este gasto" / "esta transferencia" / "este pago". Mismo trato en `adjustHint` y `adjustFailed`. `AdjustBalanceSheet` acepta `debit: null` (sin pista de monto) y `purpose`.

## Tasks

- T1 S1-S6 — código, tests, textos, changelog (worker, por context backstop) — commit: ver git log (v0.63.1) — hecho
- T2 S6 — e2e en demo y capturas (`docs/capturas/057-saldo-insuficiente/`) — commit: el mismo — hecho; revisión nativa y verificación independiente: ver Log

## Log

- L1 (tarjeta, verbatim): "Llevar el aviso con salidas de #031 a los flujos que todavía muestran solo "Saldo insuficiente en {cuenta}"." Casos: "1. Transferencias desde una cuenta de liquidez sin saldo. 2. `PayCardSheet`: pagar la tarjeta sin saldo en la cuenta de origen. 3. Una cuenta en USD con un gasto en UYU sin cotización no se bloquea y puede quedar por debajo de 0." Alcance: "Sí: reusar `FundsShortfallNotice` y `insufficient-funds.ts`. En el caso 3, definir qué se compara cuando no hay tasa (nunca rate 1)." "No: cambiar la regla de saldo mínimo 0." Criterios: "Los 3 casos con aviso y salida." "Tests." "Capturas en demo."
- L2 Entrega: `feature-branch-chain` por defecto (corrida sin humano); en la práctica, una sola rama con un PR.
- L3 Seguimiento fuera de alcance: `voiceBatchShortAccounts` (voz multi-gasto) sigue sin sumar un gasto en otra moneda.
- L4 Evidencia: `pnpm lint` 0 errores (6 warnings de la base), `tsc` limpio, 2850 tests, `pnpm build` ok, `e2e/insufficient-funds-exits.spec.ts` 5/5 a 375×812 y 5/5 a 1440×900 contra el build de producción y una URL ficticia de Supabase. `expense-foreign-currency.spec.ts` y `demo-no-supabase.spec.ts` fallan igual en la base (6ba38ee).
- L5 Ajustes tras ver las capturas: el aviso de `PayCardSheet` va arriba del teclado (debajo, las salidas quedaban fuera de la vista) y el aviso que no bloquea también compacta el espaciado.
- L6 Verificación independiente (gentle-ai-verify): S5 y S6 pasan; corregidos los hallazgos de S1 (moneda del monto estacionado), S2 (tasa implícita 0 rompía el sheet; origen que desaparece) y S3 (el teclado de tasa arrancaba en 1; ahora vacío, con "1 USD =" visible y anclado en USD), cada uno con test. S4 con monto 0 y saldo negativo: no se corrige, no hay nada que cubrir ni se puede guardar. Seguimiento preexistente: la conciliación de `PayCardSheet` no vuelve a chequear el saldo si cambia mientras está abierta.
