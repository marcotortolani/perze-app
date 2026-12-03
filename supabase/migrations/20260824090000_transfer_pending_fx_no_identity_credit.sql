-- #020 — una transferencia entre monedas sin cotización NO acredita 1:1.
--
-- Bug: `recompute_account_balance` y `summary_account_balances` sumaban al
-- destino `COALESCE(counter_amount, amount)`. Con una transferencia UYU 7 ->
-- cuenta USD sin cotización, `counter_amount` es NULL y el destino recibía
-- USD 7: un rate 1 inventado, que CLAUDE.md prohíbe.
--
-- Regla nueva (espejo de `computeTransactionEffects()` en
-- `src/lib/repos/balance-effects.ts`): si la moneda del destino
-- (`COALESCE(counter_currency_code, accounts.currency_code de la cuenta
-- destino)`; en el cliente `counterCurrencyCode`, y si falta se asume misma
-- moneda) difiere de `transactions.currency_code` (moneda de la cuenta origen) y
-- `counter_amount` es NULL, la pata destino suma 0 hasta que el usuario
-- resuelva la cotización (`/accounts/resolve-fx`, que completa
-- `counter_amount` y dispara el trigger de saldo). Misma moneda: sigue el
-- COALESCE (1:1). Con `counter_amount` presente: ese valor.
--
-- Redefine (CREATE OR REPLACE, mismas firmas, los REVOKE/GRANT previos se
-- conservan): `public.recompute_account_balance(uuid)` y
-- `public.summary_account_balances(uuid, uuid, timestamptz, timestamptz)`.
-- No hay vistas ni otras funciones con ese COALESCE. No cambia el esquema.
--
-- ATENCIÓN — datos existentes: las transferencias viejas entre monedas con
-- `counter_amount` NULL hoy suman 1:1; tras esta migración sumarán 0. ANTES de
-- `db push`: correr este SELECT (solo lectura) y GUARDAR el resultado (ids,
-- montos, cuentas); después no hay forma de reconstruir qué saldo tenía cada
-- cuenta destino con el 1:1. Es el mismo filtro que usa el recálculo del final:
--
--   SELECT t.id, t.occurred_at, t.amount, t.currency_code AS from_ccy,
--          ca.currency_code AS to_ccy, t.account_id, t.counter_account_id
--   FROM public.transactions t
--   JOIN public.accounts ca ON ca.id = t.counter_account_id
--   WHERE t.kind = 'transfer' AND t.counter_amount IS NULL
--     AND t.deleted_at IS NULL AND t.status NOT IN ('void', 'scheduled')
--     AND COALESCE(t.counter_currency_code, ca.currency_code) IS DISTINCT FROM t.currency_code
--   ORDER BY t.occurred_at;
--
-- La migración también recalcula `current_balance` de las cuentas destino de
-- esas transferencias (única escritura de datos; sin eso el saldo guardado
-- seguiría con el 1:1 hasta el próximo movimiento de la cuenta).
--
-- ROLLBACK (manual, no se aplica sola): volver a crear las dos funciones con
-- su definición anterior — `recompute_account_balance` tal como está en
-- `20260808000000_investing_transactions.sql` y `summary_account_balances`
-- como en `20260810180000_monthly_summary_read.sql` — con `CREATE OR REPLACE`,
-- y después recalcular los saldos. El rollback se corre como owner
-- (`postgres`): `recompute_account_balance` tiene EXECUTE revocado para
-- `authenticated`/`anon`/PUBLIC.
--   SELECT public.recompute_account_balance(id) FROM public.accounts;

CREATE OR REPLACE FUNCTION public.recompute_account_balance(p_account_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_opening bigint;
  v_delta bigint;
BEGIN
  SELECT opening_balance INTO v_opening FROM public.accounts WHERE id = p_account_id;

  SELECT COALESCE(SUM(
    CASE
      WHEN t.deleted_at IS NOT NULL OR t.status IN ('void', 'scheduled') THEN 0
      WHEN t.kind = 'expense' THEN -t.amount
      WHEN t.kind = 'income' THEN t.amount
      WHEN t.kind = 'adjustment' THEN t.amount
      WHEN t.kind = 'investing' THEN t.amount -- signo ya incluido, ver 20260808000000
      WHEN t.kind = 'transfer' AND t.account_id = p_account_id THEN -t.amount
      WHEN t.kind = 'transfer' AND t.counter_account_id = p_account_id THEN
        CASE
          -- Cruce de monedas sin cotización: el destino no recibe nada (#020).
          WHEN t.counter_amount IS NULL AND COALESCE(t.counter_currency_code, ca.currency_code) IS DISTINCT FROM t.currency_code THEN 0
          ELSE COALESCE(t.counter_amount, t.amount)
        END
      ELSE 0
    END
  ), 0) INTO v_delta
  FROM public.transactions t
  LEFT JOIN public.accounts ca ON ca.id = t.counter_account_id
  WHERE t.account_id = p_account_id OR t.counter_account_id = p_account_id;

  UPDATE public.accounts SET current_balance = v_opening + v_delta WHERE id = p_account_id;
END;
$$;

-- Las transferencias cruzadas ya guardadas sin `counter_amount` cambian de
-- efecto: se recalcula el saldo de las cuentas destino afectadas.
SELECT public.recompute_account_balance(t.counter_account_id)
FROM (
  SELECT DISTINCT tx.counter_account_id
  FROM public.transactions tx
  JOIN public.accounts ca ON ca.id = tx.counter_account_id
  WHERE tx.kind = 'transfer' AND tx.counter_amount IS NULL
    AND tx.deleted_at IS NULL AND tx.status NOT IN ('void', 'scheduled')
    AND COALESCE(tx.counter_currency_code, ca.currency_code) IS DISTINCT FROM tx.currency_code
) t;

CREATE OR REPLACE FUNCTION public.summary_account_balances(
  p_household_id uuid,
  p_viewer uuid,
  p_from timestamptz,
  p_to timestamptz
)
RETURNS TABLE (
  account_id uuid,
  name text,
  currency_code text,
  opening text,
  closing text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH viewer AS (
    SELECT 1 FROM public.household_members m
    WHERE m.household_id = p_household_id AND m.profile_id = p_viewer AND m.status = 'active'
  ),
  visible_accounts AS (
    SELECT a.id, a.name, a.currency_code, a.opening_balance, a.opening_date
    FROM public.accounts a
    WHERE a.household_id = p_household_id
      AND a.deleted_at IS NULL
      AND a.archived_at IS NULL -- igual que `periodAccountBalances()`
      AND EXISTS (SELECT 1 FROM viewer)
      AND public.can_see_as('account', a.id, a.visibility, a.owner_id, p_viewer)
  ),
  visible_tx AS (
    SELECT t.kind, t.amount, t.currency_code, t.account_id, t.counter_account_id, t.counter_amount, t.counter_currency_code, t.occurred_at
    FROM public.transactions t
    WHERE t.household_id = p_household_id
      AND t.deleted_at IS NULL
      AND t.occurred_at < p_to
      AND (t.visibility = 'household' OR t.created_by = p_viewer)
      AND EXISTS (
        SELECT 1 FROM public.accounts a
        WHERE a.id = t.account_id
          AND public.can_see_as('account', a.id, a.visibility, a.owner_id, p_viewer)
      )
  ),
  -- Espejo exacto de `computeTransactionEffects()`: expense y la pata
  -- origen de transfer restan; income, adjustment e investing suman con el
  -- signo que ya trae `amount`; la pata destino de transfer suma
  -- `counter_amount` cuando la transferencia cruza monedas (0 si cruza y
  -- todavía no tiene cotización, #020).
  effects AS (
    SELECT t.account_id, t.occurred_at,
      CASE WHEN t.kind IN ('expense', 'transfer') THEN -t.amount ELSE t.amount END AS delta
    FROM visible_tx t
    UNION ALL
    SELECT t.counter_account_id, t.occurred_at,
      CASE
        -- #020: cruce de monedas sin `counter_amount` (sin cotización) = el
        -- destino todavía no recibió nada. Nunca `amount` (un rate 1 inventado).
        WHEN t.counter_amount IS NULL AND COALESCE(t.counter_currency_code, ca.currency_code) IS DISTINCT FROM t.currency_code THEN 0
        ELSE COALESCE(t.counter_amount, t.amount)
      END
    FROM visible_tx t
    JOIN public.accounts ca ON ca.id = t.counter_account_id
    WHERE t.kind = 'transfer' AND t.counter_account_id IS NOT NULL
  )
  SELECT
    va.id,
    va.name,
    va.currency_code,
    -- Antes de `opening_date` la cuenta no existía: 0, no `opening_balance`
    -- (misma distinción que `accountBalanceAt()` y D66b). El corte es en
    -- UTC porque la comparación equivalente de TypeScript es entre strings
    -- ISO, que son UTC.
    (CASE
      WHEN va.opening_date IS NOT NULL AND (p_from AT TIME ZONE 'UTC')::date < va.opening_date THEN 0
      ELSE va.opening_balance
        + COALESCE((SELECT sum(e.delta) FROM effects e WHERE e.account_id = va.id AND e.occurred_at < p_from), 0)
    END)::bigint::text,
    (CASE
      WHEN va.opening_date IS NOT NULL AND (p_to AT TIME ZONE 'UTC')::date < va.opening_date THEN 0
      ELSE va.opening_balance
        + COALESCE((SELECT sum(e.delta) FROM effects e WHERE e.account_id = va.id AND e.occurred_at < p_to), 0)
    END)::bigint::text
  FROM visible_accounts va
  ORDER BY va.name;
$$;
