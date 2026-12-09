-- #100 — USDT y USDC con 2 decimales también en la base.
--
-- Decisión de Marco (2026-12-08): las stablecoins se usan con 2 decimales en
-- todos lados. La app ya las formatea y calcula con 2
-- (`src/lib/money/decimals.ts`), pero `currencies.decimals` quedó en 8 porque
-- el alta de una crypto desde la app asumía 8 para todas
-- (`AccountFormFlow`, corregido en el mismo ticket con
-- `decimalsForNewCurrency`).
--
-- No es cosmético: `public.currency_decimals()` alimenta las conversiones
-- del servidor (materialización de recurrentes, splits/shares, recordatorio
-- de saldar). Con 8 en la base y 2 en la app, un monto en USDT convertido del
-- lado servidor salía escalado por 10^6.
--
-- No toca montos: los movimientos existentes en estas monedas los calculó la
-- app con 2 decimales. Verificado en producción antes de escribir esto:
-- ninguna regla recurrente, split ni household base en USDT/USDC, o sea que
-- nada se convirtió del lado servidor con 8.
--
-- Rollback: UPDATE public.currencies SET decimals = 8 WHERE code IN ('USDT','USDC');

UPDATE public.currencies
SET decimals = 2
WHERE code IN ('USDT', 'USDC')
  AND decimals <> 2;
