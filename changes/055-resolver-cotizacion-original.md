---
bump: minor
---

## Técnico

### Resolver la cotización original → cuenta desde el detalle, y el mail con el mismo criterio (#055)

Sin migración ni dependencias nuevas. **La Edge Function `monthly-summary` la despliega Marco** (`supabase functions deploy monthly-summary`); el orden con el deploy de la web no importa.

- **Problema**: un gasto en otra moneda sin tasa quedaba con `amount` en 0 y `originalRate` null, y el detalle no ofrecía cómo resolverlo: "Resolver tipo de cambio" solo cubre cuenta → base.
- **`resolvePendingCaptureFx`**: escribe `originalRate`, recalcula `amount` y, si `fxRate` ya estaba congelado, `amountBase`. Va por `transactionsRepo.update` (saldo y outbox). Nunca pisa un `originalRate` y rechaza una tasa que deje el monto en 0. Solo gastos e ingresos.
- **`ResolveCaptureFxSheet`** en el detalle: tasa del día del movimiento (la de tarjeta si la cuenta es una tarjeta), en las dos direcciones y con el monto resultante a la vista. Sin cotización arranca en 0, nunca en 1. Con Deshacer.
- **Mail del resumen mensual y anual**: las capturas sin tasa quedan fuera de los totales y entran en el conteo de excluidos. La Edge Function las lee aparte y completa las filas de `summary_transactions` (`_shared/summary-captures.ts`); la RPC no cambia. Cierra `TODO(#053-mail)`.
- **Tests**: unitarios en bigint del monto, el saldo y el deshacer; del emparejado y de la ruta del mail; e2e `resolve-capture-fx.spec.ts` en demo.

## Público

### Nuevo

- Si cargaste un gasto o un ingreso en otra moneda y no había cotización, ahora podés ponerle el tipo de cambio desde su detalle: se completa el monto y se ajusta el saldo de la cuenta. Si te equivocás, lo deshacés.

### Arreglado

- El resumen por mail ya no toma como cero los movimientos en otra moneda sin cotización: los deja afuera de los totales y te dice cuántos son.
