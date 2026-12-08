-- #099 — Confirmar un resumen antes del cierre nominal no abría el próximo ciclo.
--
-- Bug: `confirm_card_statement()` calculaba el próximo ciclo con
-- `card_statement_cycle(statement_day, due_day, current_date)`. Si el banco cerró
-- antes del día configurado (o se confirma el mismo día del cierre), eso devuelve
-- el MISMO período que se acaba de cerrar y el `ON CONFLICT (account_id,
-- period_start) DO NOTHING` no abría nada: la tarjeta quedaba sin "ciclo actual"
-- y los consumos de esos días sin resumen. El cron `open_card_statements()` tenía
-- el mismo cálculo y tampoco lo abría hasta pasado el cierre nominal.
--
-- Fix: `card_current_cycle()` decide el ciclo abierto a partir del último resumen
-- ya cerrado de la cuenta (closed / paid / overdue):
--   - El ciclo nominal siguiente al del resumen cerrado (por su `period_start`,
--     que la confirmación no pisa) arranca el día después del cierre REAL. Así
--     ningún día queda sin resumen, cierre el banco antes o después del nominal.
--   - Si `p_ref` ya está en un ciclo nominal posterior (confirmación tardía),
--     manda ese, como antes.
--   - Sin resumen cerrado: el ciclo nominal de `p_ref`, igual que antes.
-- Las dos funciones lo usan, así el cron no "devuelve" el ciclo abierto al
-- período ya cerrado.
--
-- Sin cambios de tablas, RLS ni grants de las funciones existentes.
-- Rollback: recrear `confirm_card_statement` y `open_card_statements` con el
-- cuerpo de `20260812090000_account_groups_card_multicurrency.sql` y
-- `DROP FUNCTION public.card_current_cycle(uuid, int, int, date)`.

CREATE FUNCTION public.card_current_cycle(
  p_account_id uuid,
  p_statement_day int,
  p_due_day int,
  p_ref date
)
RETURNS TABLE (period_start date, period_end date, closing_date date, due_date date)
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
DECLARE
  v_last_start date;
  v_last_closing date;
  t RECORD;
  n RECORD;
BEGIN
  SELECT * INTO t FROM public.card_statement_cycle(p_statement_day, p_due_day, p_ref);

  SELECT cs.period_start, cs.closing_date INTO v_last_start, v_last_closing
  FROM public.card_statements cs
  WHERE cs.account_id = p_account_id AND cs.status <> 'open'
  ORDER BY cs.period_start DESC
  LIMIT 1;

  IF v_last_start IS NULL THEN
    RETURN QUERY SELECT t.period_start, t.period_end, t.closing_date, t.due_date;
    RETURN;
  END IF;

  -- Ciclo nominal siguiente al del último resumen cerrado.
  SELECT * INTO n FROM public.card_statement_cycle(
    p_statement_day, p_due_day,
    (SELECT c.closing_date FROM public.card_statement_cycle(p_statement_day, p_due_day, v_last_start) c) + 1
  );

  IF t.period_start > n.period_start THEN
    RETURN QUERY SELECT t.period_start, t.period_end, t.closing_date, t.due_date;
  ELSE
    RETURN QUERY SELECT LEAST(v_last_closing + 1, n.closing_date), n.period_end, n.closing_date, n.due_date;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.card_current_cycle(uuid, int, int, date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.confirm_card_statement(
  p_statement_id uuid,
  p_closing_date date,
  p_due_date date,
  p_statement_balance bigint
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_account_id uuid;
  v_household_id uuid;
  v_paid_amount bigint;
  v_period_start date;
  v_statement_day int;
  v_due_day int;
  v_currency_code text;
  c RECORD;
BEGIN
  SELECT cs.account_id, cs.paid_amount, cs.period_start, a.household_id, a.currency_code,
         COALESCE(ag.statement_day, a.statement_day), COALESCE(ag.due_day, a.due_day)
    INTO v_account_id, v_paid_amount, v_period_start, v_household_id, v_currency_code, v_statement_day, v_due_day
  FROM public.card_statements cs
  JOIN public.accounts a ON a.id = cs.account_id
  LEFT JOIN public.account_groups ag ON ag.id = a.account_group_id AND ag.deleted_at IS NULL
  WHERE cs.id = p_statement_id;

  IF v_account_id IS NULL THEN
    RAISE EXCEPTION 'card_statements no encontrado';
  END IF;
  IF NOT public.can_write(v_household_id) THEN
    RAISE EXCEPTION 'No podés escribir en este household';
  END IF;
  IF p_closing_date < v_period_start THEN
    RAISE EXCEPTION 'La fecha de cierre no puede ser anterior al inicio del período';
  END IF;

  UPDATE public.card_statements
  SET closing_date = p_closing_date,
      period_end = p_closing_date,
      due_date = p_due_date,
      statement_balance = p_statement_balance,
      projection_status = 'confirmed',
      status = CASE WHEN p_statement_balance <= v_paid_amount THEN 'paid' ELSE 'closed' END,
      updated_at = now()
  WHERE id = p_statement_id;

  IF v_statement_day IS NOT NULL AND v_due_day IS NOT NULL THEN
    -- #099: el próximo ciclo sale del resumen recién cerrado, no de current_date.
    SELECT * INTO c FROM public.card_current_cycle(v_account_id, v_statement_day, v_due_day, current_date);
    INSERT INTO public.card_statements
      (id, account_id, period_start, period_end, closing_date, due_date, statement_balance, minimum_payment, currency_code, paid_amount, status, projection_status)
    VALUES
      (gen_random_uuid(), v_account_id, c.period_start, c.period_end, c.closing_date, c.due_date, 0, NULL, v_currency_code, 0, 'open', 'projected')
    ON CONFLICT (account_id, period_start) DO NOTHING;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.open_card_statements()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  a RECORD;
  c RECORD;
  v_existing_open uuid;
  v_existing_period date;
BEGIN
  FOR a IN
    SELECT
      acc.id,
      COALESCE(ag.statement_day, acc.statement_day) AS statement_day,
      COALESCE(ag.due_day, acc.due_day) AS due_day,
      acc.currency_code
    FROM public.accounts acc
    LEFT JOIN public.account_groups ag ON ag.id = acc.account_group_id AND ag.deleted_at IS NULL
    WHERE acc.kind = 'credit_card'
      AND COALESCE(ag.statement_day, acc.statement_day) IS NOT NULL
      AND COALESCE(ag.due_day, acc.due_day) IS NOT NULL
      AND acc.archived_at IS NULL
      AND acc.deleted_at IS NULL
  LOOP
    -- #099: mismo cálculo que confirm_card_statement, para no devolver el ciclo
    -- abierto al período que el usuario ya confirmó como cerrado.
    SELECT * INTO c FROM public.card_current_cycle(a.id, a.statement_day, a.due_day, current_date);

    SELECT id, period_start INTO v_existing_open, v_existing_period
    FROM public.card_statements
    WHERE account_id = a.id AND status = 'open';

    IF v_existing_open IS NULL THEN
      INSERT INTO public.card_statements
        (id, account_id, period_start, period_end, closing_date, due_date, statement_balance, minimum_payment, currency_code, paid_amount, status, projection_status)
      VALUES
        (gen_random_uuid(), a.id, c.period_start, c.period_end, c.closing_date, c.due_date, 0, NULL, a.currency_code, 0, 'open', 'projected')
      ON CONFLICT (account_id, period_start) DO NOTHING;
    ELSIF v_existing_period IS DISTINCT FROM c.period_start THEN
      UPDATE public.card_statements
      SET period_start = c.period_start, period_end = c.period_end, closing_date = c.closing_date, due_date = c.due_date, updated_at = now()
      WHERE id = v_existing_open;
    END IF;
  END LOOP;

  UPDATE public.card_statements cs
  SET statement_balance = COALESCE((
        SELECT SUM(CASE
          WHEN t.kind = 'expense' THEN t.amount
          WHEN t.kind = 'income' THEN -t.amount
          WHEN t.kind = 'adjustment' THEN -t.amount
          ELSE 0
        END)
        FROM public.transactions t
        WHERE t.account_id = cs.account_id
          AND t.deleted_at IS NULL
          AND t.occurred_at >= cs.period_start
          AND t.occurred_at < cs.closing_date + 1
      ), 0),
      updated_at = now()
  WHERE cs.status = 'open';
END;
$$;
