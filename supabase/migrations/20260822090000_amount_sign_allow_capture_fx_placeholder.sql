-- `amount_sign` exigía `amount > 0` para gasto/ingreso, pero el estado
-- `needs_capture_fx` (A3, `20260801090000_fix_capture_fx_pending.sql`)
-- guarda EXACTAMENTE `amount = 0` como placeholder no-corruptor cuando la
-- conversión de captura (moneda tipeada → moneda de la cuenta) no tiene
-- cotización: lo tipeado se preserva en `original_amount`/`original_currency`
-- con `original_rate` en NULL, y el 0 evita reinterpretar el número como si
-- ya estuviera en la moneda de la cuenta.
--
-- Los dos CHECKs se contradecían: Dexie aceptaba el placeholder (no tiene
-- constraints) pero el INSERT/UPDATE en Postgres moría con 23514, la
-- entrada del outbox reintentaba hasta `dead`, y el movimiento quedaba
-- local-only con el saldo del servidor sin enterarse. El caso concreto
-- reportado: editar un gasto para moverlo a una cuenta en otra moneda sin
-- cotización directa para el par nuevo — el update se rechazaba en
-- silencio y "no permitía cambiar la cuenta". La corrida de recurrentes ya
-- había chocado con esto mismo y lo esquivó difiriendo la ocurrencia
-- (`20260812130100`); para una captura o edición manual no hay nada que
-- diferir: hay un usuario mirando, el placeholder es el estado legítimo y
-- la resolución llega después (tasa manual en el momento, o la cotización
-- del día siguiente).
--
-- La condición nueva usa la MISMA expresión que la columna generada
-- `needs_capture_fx` (no la columna, para no atar el CHECK a una columna
-- generada): solo el placeholder pendiente puede valer 0 — un 0 tipeado a
-- mano sigue rechazado.

ALTER TABLE public.transactions DROP CONSTRAINT amount_sign;
ALTER TABLE public.transactions ADD CONSTRAINT amount_sign CHECK (
  kind = ANY (ARRAY['adjustment', 'investing'])
  OR amount > 0
  OR (amount = 0 AND original_amount IS NOT NULL AND original_rate IS NULL)
);
