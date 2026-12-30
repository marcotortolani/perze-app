# Spike #054 — Ajuste de la cotización de la API según las tasas reales

Propone cómo acercar la cotización de la API a la tasa con la que se paga de verdad, aprendiendo de las tasas que el usuario carga. Es un spike: compara modelos y recomienda uno, **sin implementar**. Marco elige antes de escribir código. Origen: comentario de Marco en #018 (2026-12-02). Tarjeta: <https://trello.com/c/tykWjKmb>.

## Resumen

- **Modelo recomendado:** un factor por **par y tipo de cuenta** (tarjeta de crédito / resto). Es la **mediana** de `tasa real ÷ tasa de la API del mismo día` sobre los últimos 5 días con dato, dentro de 90 días.
- **Cuándo se aplica:** desde **3 días distintos** con tasa real que coincidan entre sí (a menos de 3 % de la mediana). Antes, la API sin tocar.
- **La tasa real siempre gana.** El ajuste solo cambia la tasa *sugerida* por la API; nunca una tasa escrita, la tasa de tarjeta del día (#018), un override general ni un movimiento ya guardado.
- **Dónde se guarda:** tabla nueva `fx_rate_samples`, del hogar. Hoy no alcanza con lo guardado: no se sabe si una tasa la escribió el usuario ni qué decía la API ese día.
- **Cómo se ve:** "API 40,50 · ajuste +3,0 %" en la captura, con "Usar sin ajuste". En Monedas, un interruptor por par.
- **Primera etapa:** solo compras en otra moneda (tarjeta y no tarjeta). Transferencias y recurrentes quedan para después, con motivo más abajo.

## Decisiones para Marco

| # | Pregunta | Recomendación | Alternativa |
|---|---|---|---|
| 1 | ¿Ajuste por par, o por par y tipo de cuenta? | **Par y tipo** (tarjeta / resto): el banco cobra distinto por cada vía | Solo par: aprende antes, pero mezcla tarjeta con efectivo |
| 2 | ¿Cuántos datos para confiar? | **3 días distintos que coincidan**, de los últimos 5 en 90 días | 1 día: ajusta enseguida, pero un error de tipeo llega entero a la sugerencia |
| 3 | ¿Encendido por defecto? | **Sí**, siempre visible y reversible por movimiento y por par | Apagado hasta que se active en Monedas |
| 4 | ¿Se crea `fx_rate_samples`? | **Sí** (toca esquema y RLS: necesita tu OK) | Sin esquema, solo con `fx_overrides`: pierde lo que se corrige al editar |
| 5 | ¿Se aprovechan las tasas de tarjeta ya guardadas? | **Sí**, con una carga inicial que revisás y corrés vos en producción | Empezar de cero |

Responder "OK a todo" alcanza para pasar a las tarjetas del final.

## Cómo funciona hoy

- `fxRepo.resolve()` (`src/lib/repos/fx-repo.ts`) busca, en orden: tasa de tarjeta del día (solo si la cuenta es tarjeta), override general, API del día, última conocida (`inherited`), cruce por otra moneda y `pending`.
- La tasa que se escribe en una compra gana sobre todo eso y se congela en `original_rate` (`save-transaction.ts`).
- En una tarjeta, además, vale para ese par **ese día** en todo el hogar (`fx_overrides`, `scope = 'credit_card'`, #018). Al día siguiente la sugerencia vuelve a la API cruda: ese es el hueco que cubre esta tarjeta.
- Para Uruguay, `dolarapi-uy` trae solo `venta` del oficial. No hay un tipo "tarjeta", como sí hay para USD/ARS en Argentina.

Tres datos faltan para aprender:

1. **Quién puso la tasa.** `original_rate` se guarda igual si se escribió o si se aceptó la sugerida.
2. **Qué decía la API.** No se guarda junto al movimiento. `fx_source` y `fx_provider` no sirven: describen la otra conversión, de la cuenta a la moneda base.
3. **Las correcciones posteriores.** La tasa real suele conocerse después, al ver el movimiento liquidado, y editar un movimiento no escribe en `fx_overrides` (#018).

## Modelos comparados

| Modelo | A favor | En contra | Veredicto |
|---|---|---|---|
| A. Porcentaje fijo cargado a mano, por par | Mínimo; sin aprendizaje | No es lo pedido; envejece y hay que mantenerlo | Descartado |
| B. Última tasa real ÷ API de ese día | Simple, reacciona enseguida | Un error de tipeo se repite en cada sugerencia | Descartado |
| C. Promedio móvil | Es el ejemplo de la tarjeta | Un solo error de tipeo lo rompe (ver medición) | Descartado |
| **D. Mediana móvil con mínimo y coincidencia** | Aguanta errores; se explica en una frase | Tarda 3 días con dato en arrancar | **Recomendado** |

El ajuste es un **factor**, no una suma: "+3 %" sigue teniendo sentido cuando el dólar pasa de 40 a 45, y "+1,20 pesos" no.

### Por qué tipo de cuenta y no cada cuenta

Dos tarjetas de bancos distintos pueden cobrar distinto, así que por cuenta sería más fino. No se recomienda para empezar: reparte pocos datos entre más grupos y contradice la regla de #018, donde la tasa de tarjeta del día vale para todas las tarjetas del hogar. Si dos tarjetas difieren mucho, los datos no coinciden y el ajuste no se aplica: falla hacia la API, no hacia un número inventado.

## Cuántos datos hacen falta

`spike-ajuste-cotizacion/simular.mjs` simula una tasa real 3 % arriba de la API y mide el error medio de la sugerencia contra la siguiente tasa real (20.000 corridas por celda, semilla fija). "Con errores" significa que el 5 % de las tasas cargadas tiene la coma corrida.

**Son datos sintéticos:** el 3 %, el ruido y la frecuencia de errores son supuestos, no mediciones de movimientos reales.

Error medio con ruido diario de 0,5 %:

| Datos | Promedio | Promedio, con errores | Mediana, con errores | Regla propuesta, con errores |
|---|---|---|---|---|
| 0 (API cruda) | 2,91 % | 2,92 % | 2,91 % | 2,91 % |
| 1 | 0,56 % | 23,82 % | 25,35 % | 2,92 % |
| 2 | 0,49 % | 25,14 % | 26,18 % | 2,91 % |
| 3 | 0,46 % | 24,99 % | 2,22 % | **0,82 %** |
| 5 | 0,44 % | 24,60 % | 0,51 % | **0,57 %** |
| 10 | 0,42 % | 24,38 % | 0,43 % | 0,43 % |

- **Sin errores, promedio y mediana dan casi lo mismo.** La mediana se elige por lo que pasa cuando hay un error.
- **Con 1 o 2 datos no se puede detectar un error.** Con 3 que coinciden, sí.
- **Pasar de 5 a 10 mejora poco y reacciona tarde.** Si el recargo salta de 3 % a 8 %, una ventana de 5 se acomoda con 3 datos nuevos (error 0,60 %); una de 10 necesita 6.
- Con ruido de 1,5 % el orden no cambia: la regla propuesta da 1,82 % con 3 datos y 1,45 % con 5, contra 2,92 % de la API cruda.

Los 90 días no salen de la simulación: son un criterio para no arrastrar un recargo viejo.

```bash
node docs/spike-ajuste-cotizacion/simular.mjs
```

## Regla propuesta

1. **Dato válido:** una tasa que el usuario **escribió**, al crear o al editar, distinta de la sugerida, y una tasa de la API **cruda** de hasta 4 días antes de la fecha del movimiento (cubre fines de semana).
2. **Factor del dato:** `real ÷ API`, en una dirección fija por par (orden alfabético: USD→UYU). La otra dirección usa el inverso.
3. **Un dato por día**, par y tipo de cuenta: si hay varios, el último escrito.
4. **Factor vigente en una fecha:** mediana de los últimos 5 días con dato en los 90 días previos a esa fecha. Con cantidad par, el promedio de los dos del medio.
5. **Se aplica solo si** al menos 3 de esos datos están a menos de 3 % de la mediana.
6. **Sugerencia:** `API × factor`. Se congela en `original_rate` como cualquier otra tasa.

Ejemplo, tarjeta en UYU con compras en USD:

| Día | API | Real | Factor |
|---|---|---|---|
| 1 | 40,00 | 41,20 | 1,0300 |
| 2 | 40,20 | 41,50 | 1,0323 |
| 3 | 39,90 | 41,05 | 1,0288 |
| 4 | 40,50 | — | mediana 1,0300 → sugiere **41,715** |

### Dónde entra en la cadena

Tasa escrita → tasa de tarjeta del día → override general → **API × factor** → **última conocida × factor** → `pending`.

No es un quinto paso de la cadena: modifica la tasa de los pasos de API. Sin cotización no hay nada que ajustar y el movimiento sigue en `pending`; nunca se inventa una tasa.

El ajuste se pide con un parámetro explícito de `fxRepo.resolve()`, igual que `scope` en #018, y **solo en la conversión de captura** (moneda tipeada → cuenta). La misma función calcula patrimonio, inversiones y saldos, donde el recargo de una compra no corresponde.

### Trampas que la implementación tiene que cubrir

- **Aprender de sí mismo.** Aceptar la sugerencia ajustada no es un dato nuevo. Y el factor se calcula siempre contra la API cruda: si se usara la ajustada, el factor tendería a 1 y el ajuste se borraría solo.
- **La edición precarga la tasa guardada** como si estuviera escrita (`EditTransactionFlow.tsx`). Solo cuenta si la tasa cambió respecto de la guardada; si no, corregir una nota generaría un dato falso.
- **Tipo de cotización.** Un factor aprendido contra "oficial" no vale contra "blue" ni contra "tarjeta" en USD/ARS. Solo se usan datos del mismo proveedor y tipo que la tasa que se va a ajustar.
- **Deshacer, borrar o cambiar** la fecha, el par o la cuenta anula o recalcula el dato de ese movimiento.
- **Aritmética.** Factores y tasas en `ScaledRate` (`bigint` × 10¹²), nunca `number`.

## Dónde se guarda

| Opción | Problema |
|---|---|
| Calcularlo de `fx_overrides` + `fx_rates` | Sin cambio de esquema, pero solo ve tarjetas y capturas nuevas; pierde las ediciones |
| Columnas nuevas en `transactions` | Cada miembro ve distintas cuentas privadas: el factor daría distinto según quién mira |
| **Tabla `fx_rate_samples` del hogar** | Una tabla más para sincronizar |

Esquema tentativo, a revisar en su propia tarjeta:

| Columna | Para qué |
|---|---|
| `transaction_id` (PK) | Un dato por movimiento; editar actualiza el mismo |
| `household_id` | RLS, con el mismo criterio que `fx_overrides` |
| `base`, `quote` (`text`) | Par en orden alfabético |
| `account_class` | `credit_card` u `other` |
| `day` | Fecha del movimiento |
| `real_rate`, `reference_rate` (`numeric(24,12)`) | La escrita y la de la API cruda |
| `reference_provider`, `reference_quote_kind`, `reference_as_of` | Contra qué se comparó |
| `created_by`, `updated_at`, `voided_at` | Autoría, desempate del día y anulación |

- **El factor no se guarda:** se calcula al leer, así no queda desactualizado.
- **Sincronización:** escritura por el outbox y copia en Dexie, para que ande sin conexión.
- **Privacidad:** los miembros del hogar ven par, fecha, tasa e id del movimiento, incluso de una cuenta privada. No ven monto, comercio ni cuenta. Hoy `fx_overrides` ya comparte la tasa de tarjeta del día.
- **Interruptor:** una columna `spread_enabled` en `household_fx_preferences`, que ya es por hogar y par. Esa tabla distingue la dirección del par, así que el interruptor se lee y escribe siempre en la dirección alfabética.

## Cómo se muestra y se desactiva

| Lugar | Qué se ve | Acción |
|---|---|---|
| Captura, bajo la tasa | "API 40,50 · ajuste +3,0 %" | "Usar sin ajuste", solo para ese movimiento |
| Monedas, fila del par | "Ajuste con tarjeta: +3,0 %, según 5 días" | Interruptor por par |
| Monedas, datos insuficientes | "1 de 3 días con tasa real" o "Las tasas cargadas no coinciden" | — |

- El patrón es el de `CardRateNotice` ("Usar la habitual", #018): una línea y una acción, sin sumar un paso a la captura.
- Apagar el par **no borra** los datos; al prenderlo, sigue desde donde estaba.
- "Usar sin ajuste" no cuenta como tasa real.

## Límites conocidos

- **Tarjeta con saldo en dólares.** Una compra en USD en una cuenta USD no tiene conversión de captura: la tasa real aparece recién al pagar la tarjeta en pesos. Este modelo no la cubre.
- **Transferencias, fuera de la primera etapa.** Comprar y vender dólares tienen recargos opuestos y la API trae solo `venta`: mezclarlos daría un factor sin sentido. Necesitan un factor por dirección.
- **Recurrentes, fuera de la primera etapa, en el cliente y en el cron a la vez.** Los dos materializan la misma ocurrencia y tienen que congelar la misma tasa. Antes hay que resolver #059: el cron no mira el tipo de cotización elegido.
- **Fechas viejas.** `/api/fx` lee las 30 filas más nuevas sin filtrar por fecha; con varios tipos de cotización (USD/ARS) una fecha de hace una semana puede quedar afuera. Hay que filtrar por fecha para tener la referencia al editar.

## Propuesta de tarjetas siguientes

Crear recién cuando Marco elija el modelo.

| # | Tipo | Título | Alcance | Necesita OK de Marco |
|---|---|---|---|---|
| 1 | FIX | `/api/fx` encuentra la tasa de una fecha pasada | Filtrar `as_of <= fecha` en la consulta, con test | No |
| 2 | FEAT | Guardar cada tasa real junto a la de la API | `fx_rate_samples` con RLS, outbox y Dexie; captura, edición, deshacer y borrar. Sin cambio visible | Sí: esquema y RLS |
| 3 | FEAT | Sugerir la tasa ajustada en la captura | Función pura del factor, parámetro en `fxRepo.resolve()`, línea con "Usar sin ajuste", interruptor en Monedas, `CLAUDE.md` § FX | Sí: esquema (`spread_enabled`) |
| 4 | CHORE | Carga inicial desde las tasas de tarjeta guardadas | Movimientos cuya `original_rate` coincide con la tasa de tarjeta de ese día (`fx_overrides`, que no guarda el movimiento) × `fx_rates` de la fecha, con consulta previa de solo lectura | Sí: corre en producción |
| 5 | FEAT | Ajuste en recurrentes | La misma regla en SQL y en el cliente, probada con un fixture común. Después de #059 | Sí: migración |
| 6 | SPIKE | Ajuste en transferencias y pago de tarjeta | Factor por dirección; saldo de tarjeta en dólares | No |

Con la 2 en uso se puede medir el error real, con y sin ajuste, antes de encender la 3.
