-- #087 — Bandeja "Por revisar": movimientos que entran solos (atajo de iOS,
-- OCR, MCP) quedan como borradores hasta que el usuario los confirma
-- (odd/tasks/bandeja-por-revisar.md, plan aprobado por Marco en la tarjeta).
--
-- 1. (S1) `transactions.status` acepta 'draft'. `transactions.source` ya
--    existía (default 'manual'); su CHECK suma 'shortcut', 'ocr' y 'mcp'.
--    Los dos CHECK eran inline y sin nombre: se buscan por definición en
--    `pg_constraint` y se recrean con nombre explícito
--    (`transactions_status_check`, `transactions_source_check`).
-- 2. (S2) Un borrador no cuenta en saldos ni análisis hasta confirmarse:
--    - `recompute_account_balance(uuid)`: cuerpo de
--      `20260824090000_transfer_pending_fx_no_identity_credit.sql` con
--      'draft' sumado a `status IN ('void', 'scheduled')`.
--    - `summary_account_balances(...)`: cuerpo de `20260824090000` más
--      `AND t.status <> 'draft'` en `visible_tx`.
--    - `summary_transactions(...)`: cuerpo de
--      `20260810180000_monthly_summary_read.sql` más `AND t.status <> 'draft'`.
--    - `dispatch_due_notifications()`: cuerpo exacto de
--      `20261210090000_recurring_archived_guard.sql` más
--      `AND tx.status <> 'draft'` en el gasto de `budget_alerts`.
--    Solo se excluye 'draft': 'void' y 'scheduled' siguen como estaban en
--    cada función (no es parte de esta tarjeta).
--    `CREATE OR REPLACE` con las mismas firmas: dueño, REVOKE y GRANT se
--    conservan. El trigger `transactions_recompute_balance` ya corre en
--    cualquier UPDATE, así que confirmar (draft → cleared) recalcula el saldo.
-- 3. (S3) RLS de `transactions` sin cambios: un borrador es una fila más del
--    hogar. Trigger nuevo `transactions_draft_guard` (BEFORE UPDATE): un
--    movimiento que no es borrador no vuelve a 'draft' (23514). Confirmar,
--    editar y descartar (soft delete) un borrador siguen permitidos.
--
-- No escribe datos: hoy no hay filas 'draft', así que ningún saldo cambia.
--
-- ROLLBACK (manual, no se aplica sola; correr como owner `postgres`):
--   UPDATE public.transactions SET status = 'void' WHERE status = 'draft';
--   DROP TRIGGER transactions_draft_guard ON public.transactions;
--   DROP FUNCTION public.guard_transactions_draft();
--   ALTER TABLE public.transactions DROP CONSTRAINT transactions_status_check,
--     ADD CONSTRAINT transactions_status_check CHECK (status IN ('cleared', 'pending', 'scheduled', 'void'));
--   -- Antes, pasar a 'manual' los source nuevos si hubiera filas con ellos.
--   ALTER TABLE public.transactions DROP CONSTRAINT transactions_source_check,
--     ADD CONSTRAINT transactions_source_check CHECK (source IN ('manual', 'voice', 'import', 'recurring', 'rule'));
-- y re-aplicar con `CREATE OR REPLACE` `recompute_account_balance` y
-- `summary_account_balances` desde `20260824090000`, `summary_transactions`
-- desde `20260810180000` y `dispatch_due_notifications` desde
-- `20261210090000`. Después: `SELECT public.recompute_account_balance(id) FROM public.accounts;`

-- (S1) CHECK de status y source.
-- `[(]source = ANY` no matchea `fx_source` (su CHECK también lista 'manual').
-- Si no aparece exactamente un CHECK de cada uno, la migración se corta.
DO $$
DECLARE
  v_status text[];
  v_source text[];
BEGIN
  SELECT array_agg(conname) INTO v_status FROM pg_constraint
  WHERE conrelid = 'public.transactions'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) ~ '[(]status = ANY'
    AND pg_get_constraintdef(oid) LIKE '%''scheduled''%';
  SELECT array_agg(conname) INTO v_source FROM pg_constraint
  WHERE conrelid = 'public.transactions'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) ~ '[(]source = ANY'
    AND pg_get_constraintdef(oid) LIKE '%''recurring''%';
  IF coalesce(array_length(v_status, 1), 0) <> 1 OR coalesce(array_length(v_source, 1), 0) <> 1 THEN
    RAISE EXCEPTION 'CHECK de status/source inesperados: % / %', v_status, v_source;
  END IF;
  EXECUTE format('ALTER TABLE public.transactions DROP CONSTRAINT %I, DROP CONSTRAINT %I', v_status[1], v_source[1]);
END;
$$;

ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_status_check CHECK (status IN ('cleared', 'pending', 'scheduled', 'void', 'draft')),
  ADD CONSTRAINT transactions_source_check CHECK (source IN ('manual', 'voice', 'import', 'recurring', 'rule', 'shortcut', 'ocr', 'mcp'));

-- (S3) Un movimiento confirmado no vuelve a borrador.
CREATE FUNCTION public.guard_transactions_draft()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'draft' AND OLD.status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'Un movimiento confirmado no vuelve a borrador'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.guard_transactions_draft() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER transactions_draft_guard
BEFORE UPDATE OF status ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.guard_transactions_draft();

-- (S2) Saldo: un borrador suma 0, como 'void' y 'scheduled'.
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
      WHEN t.deleted_at IS NOT NULL OR t.status IN ('void', 'scheduled', 'draft') THEN 0 -- NUEVO: 'draft' (#087)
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

-- (S2) Saldos del resumen mensual: sin borradores.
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
      AND t.status <> 'draft' -- NUEVO (#087)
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

-- (S2) Movimientos del resumen mensual: sin borradores.
CREATE OR REPLACE FUNCTION public.summary_transactions(
  p_household_id uuid,
  p_viewer uuid,
  p_from timestamptz,
  p_to timestamptz
)
RETURNS TABLE (
  kind text,
  amount_base text, -- bigint como text: en JSON perdería precisión
  occurred_at timestamptz,
  category_id uuid,
  category_name text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    t.kind,
    t.amount_base::text,
    t.occurred_at,
    t.category_id,
    -- El nombre solo si ese miembro puede ver la categoría. El movimiento
    -- cuenta igual en los totales; lo que no viaja es el nombre.
    (
      SELECT c.name FROM public.categories c
      WHERE c.id = t.category_id
        AND public.can_see_as('category', c.id, c.visibility, c.owner_id, p_viewer)
    )
  FROM public.transactions t
  WHERE t.household_id = p_household_id
    AND t.deleted_at IS NULL
    AND t.status <> 'draft' -- NUEVO (#087)
    AND t.occurred_at >= p_from
    AND t.occurred_at < p_to
    AND (t.visibility = 'household' OR t.created_by = p_viewer)
    AND EXISTS (
      SELECT 1 FROM public.accounts a
      WHERE a.id = t.account_id
        AND public.can_see_as('account', a.id, a.visibility, a.owner_id, p_viewer)
    )
    AND EXISTS (
      SELECT 1 FROM public.household_members m
      WHERE m.household_id = p_household_id AND m.profile_id = p_viewer AND m.status = 'active'
    );
$$;

-- (S2) Alertas de presupuesto: sin borradores. Resto de la función carácter
-- por carácter igual a `20261210090000`.
CREATE OR REPLACE FUNCTION public.dispatch_due_notifications()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_project_url text;
  v_service_key text;
  b RECORD;
  t RECORD;
  h RECORD;
  s RECORD;
  v_period_start date;
  v_spent bigint;
  v_pct numeric;
BEGIN
  SELECT decrypted_secret INTO v_project_url FROM vault.decrypted_secrets WHERE name = 'perze_project_url';
  SELECT decrypted_secret INTO v_service_key FROM vault.decrypted_secrets WHERE name = 'perze_service_role_key';
  IF v_project_url IS NULL OR v_service_key IS NULL THEN
    RETURN;
  END IF;

  -- budget_alerts
  FOR b IN
    SELECT bud.*, h2.period_start_day, h2.base_currency
    FROM public.budgets bud
    JOIN public.households h2 ON h2.id = bud.household_id
    WHERE bud.archived_at IS NULL AND bud.currency_code = h2.base_currency
  LOOP
    IF extract(day FROM current_date)::int >= b.period_start_day THEN
      v_period_start := public.clamped_date(extract(year FROM current_date)::int, extract(month FROM current_date)::int, b.period_start_day);
    ELSE
      v_period_start := public.clamped_date(extract(year FROM (current_date - interval '1 month'))::int, extract(month FROM (current_date - interval '1 month'))::int, b.period_start_day);
    END IF;

    SELECT COALESCE(SUM(tx.amount_base), 0) INTO v_spent
    FROM public.transactions tx
    WHERE tx.household_id = b.household_id AND tx.category_id = b.category_id
      AND tx.kind = 'expense' AND tx.deleted_at IS NULL AND tx.amount_base IS NOT NULL
      AND tx.status <> 'draft' -- NUEVO (#087)
      AND tx.occurred_at >= v_period_start;

    IF b.amount_limit = 0 THEN CONTINUE; END IF;
    v_pct := v_spent::numeric / b.amount_limit::numeric;
    IF v_pct < 0.9 THEN CONTINUE; END IF;

    IF EXISTS (
      SELECT 1 FROM public.audit_log a
      WHERE a.household_id = b.household_id AND a.entity = 'notification' AND a.entity_id = b.id
        AND a.action = 'budget_alerts' AND (a.diff ->> 'period_start') = v_period_start::text
    ) THEN
      CONTINUE;
    END IF;

    PERFORM net.http_post(
      url := v_project_url || '/functions/v1/send-push',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_service_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object(
        'householdId', b.household_id, 'kind', 'budget_alerts',
        'title', CASE WHEN v_pct >= 1 THEN 'Presupuesto superado' ELSE 'Presupuesto al límite' END,
        'body', b.name || ' — ' || round(v_pct * 100) || '% usado', 'url', '/budgets'
      )
    );
    INSERT INTO public.audit_log (household_id, entity, entity_id, action, diff)
    VALUES (b.household_id, 'notification', b.id, 'budget_alerts', jsonb_build_object('period_start', v_period_start, 'spent', v_spent, 'limit', b.amount_limit));
  END LOOP;

  -- recurring_reminders — recibo de lo que E9a materializó hoy (auto-registro ON).
  FOR t IN
    SELECT tx.id, tx.household_id, tx.amount, tx.currency_code, rr.name
    FROM public.transactions tx
    JOIN public.recurring_rules rr ON rr.id = tx.recurring_id
    WHERE tx.source = 'recurring' AND tx.occurred_at >= current_date AND tx.deleted_at IS NULL
      AND rr.archived_at IS NULL -- NUEVO (S4): no avisar de reglas archivadas
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.audit_log a
      WHERE a.household_id = t.household_id AND a.entity = 'notification' AND a.entity_id = t.id AND a.action = 'recurring_reminders'
    ) THEN
      CONTINUE;
    END IF;

    PERFORM net.http_post(
      url := v_project_url || '/functions/v1/send-push',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_service_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object(
        'householdId', t.household_id, 'kind', 'recurring_reminders',
        'title', 'Movimiento recurrente cargado', 'body', t.name, 'url', '/recurring'
      )
    );
    INSERT INTO public.audit_log (household_id, entity, entity_id, action, diff)
    VALUES (t.household_id, 'notification', t.id, 'recurring_reminders', '{}'::jsonb);
  END LOOP;

  -- recurring_manual_reminder — recordatorios de recurrentes con
  -- auto-registro OFF: día previo, día exacto, día posterior sin cargar.
  -- Se excluye cualquier ocurrencia que ya tenga movimiento cargado
  -- (`recurring_occurrence_date`, no `occurred_at` — una carga manual
  -- tardía usa la fecha real de pago, no la del período).
  FOR t IN
    SELECT rr.id, rr.household_id, occ.d AS occurrence_date, 'day_before' AS phase,
      'Mañana vence ' || rr.name AS title,
      'Mañana tenés que ' || (CASE WHEN rr.kind = 'expense' THEN 'pagar' ELSE 'cobrar' END) || ' ' || rr.name AS body
    FROM public.recurring_rules rr
    CROSS JOIN LATERAL public.recurring_occurrences_between(rr.frequency, rr.anchor_date, rr.day_of_month, current_date + 1, current_date + 1) AS occ(d)
    WHERE rr.archived_at IS NULL AND NOT rr.auto_post
      AND NOT EXISTS (SELECT 1 FROM public.transactions tx WHERE tx.recurring_id = rr.id AND tx.recurring_occurrence_date = occ.d AND tx.deleted_at IS NULL)

    UNION ALL

    SELECT rr.id, rr.household_id, occ.d, 'day_of',
      'Hoy vence ' || rr.name,
      'Hoy se debe ' || (CASE WHEN rr.kind = 'expense' THEN 'pagar' ELSE 'cobrar' END) || ' ' || rr.name
    FROM public.recurring_rules rr
    CROSS JOIN LATERAL public.recurring_occurrences_between(rr.frequency, rr.anchor_date, rr.day_of_month, current_date, current_date) AS occ(d)
    WHERE rr.archived_at IS NULL AND NOT rr.auto_post
      AND NOT EXISTS (SELECT 1 FROM public.transactions tx WHERE tx.recurring_id = rr.id AND tx.recurring_occurrence_date = occ.d AND tx.deleted_at IS NULL)

    UNION ALL

    SELECT rr.id, rr.household_id, occ.d, 'day_after',
      'Venció ' || rr.name,
      'Ayer se venció el ' || (CASE WHEN rr.kind = 'expense' THEN 'pago' ELSE 'cobro' END) || ' de ' || rr.name
    FROM public.recurring_rules rr
    CROSS JOIN LATERAL public.recurring_occurrences_between(rr.frequency, rr.anchor_date, rr.day_of_month, current_date - 1, current_date - 1) AS occ(d)
    WHERE rr.archived_at IS NULL AND NOT rr.auto_post
      AND NOT EXISTS (SELECT 1 FROM public.transactions tx WHERE tx.recurring_id = rr.id AND tx.recurring_occurrence_date = occ.d AND tx.deleted_at IS NULL)
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.audit_log a
      WHERE a.household_id = t.household_id AND a.entity = 'notification' AND a.entity_id = t.id
        AND a.action = 'recurring_manual_reminder'
        AND (a.diff ->> 'occurrence_date') = t.occurrence_date::text
        AND (a.diff ->> 'phase') = t.phase
    ) THEN
      CONTINUE;
    END IF;

    PERFORM net.http_post(
      url := v_project_url || '/functions/v1/send-push',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_service_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object(
        'householdId', t.household_id, 'kind', 'recurring_reminders',
        'title', t.title, 'body', t.body, 'url', '/recurring'
      )
    );
    INSERT INTO public.audit_log (household_id, entity, entity_id, action, diff)
    VALUES (t.household_id, 'notification', t.id, 'recurring_manual_reminder', jsonb_build_object('occurrence_date', t.occurrence_date, 'phase', t.phase));
  END LOOP;

  -- weekly_summary — al abrir un período nuevo, resumen del que cerró.
  FOR h IN
    SELECT hh.id, hh.base_currency, hh.period_start_day
    FROM public.households hh
    WHERE hh.deleted_at IS NULL AND hh.period_start_day = extract(day FROM current_date)::int
  LOOP
    v_period_start := (date_trunc('month', current_date) - interval '1 month')::date;

    IF EXISTS (
      SELECT 1 FROM public.audit_log a
      WHERE a.household_id = h.id AND a.entity = 'notification' AND a.entity_id = h.id
        AND a.action = 'weekly_summary' AND (a.diff ->> 'period_start') = v_period_start::text
    ) THEN
      CONTINUE;
    END IF;

    PERFORM net.http_post(
      url := v_project_url || '/functions/v1/send-push',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_service_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object(
        'householdId', h.id, 'kind', 'weekly_summary',
        'title', 'Tu resumen del período está listo', 'body', 'Mirá cómo te fue el mes pasado', 'url', '/'
      )
    );
    INSERT INTO public.audit_log (household_id, entity, entity_id, action, diff)
    VALUES (h.id, 'notification', h.id, 'weekly_summary', jsonb_build_object('period_start', v_period_start));
  END LOOP;

  -- card_statement_due — excluye `projection_status = 'projected'`: avisar
  -- "vence el DD/MM" con una fecha que es una adivinanza propia (no
  -- confirmada por el banco) es mentir con confianza.
  FOR s IN
    SELECT cs.id AS statement_id, cs.due_date, cs.statement_balance, cs.paid_amount,
           acc.id AS account_id, acc.household_id, acc.name AS account_name
    FROM public.card_statements cs
    JOIN public.accounts acc ON acc.id = cs.account_id
    WHERE cs.status IN ('open', 'closed')
      AND cs.projection_status = 'confirmed'
      AND cs.paid_amount < cs.statement_balance
      AND cs.due_date <= current_date + interval '3 days'
      AND cs.due_date >= current_date
      AND acc.archived_at IS NULL
      AND acc.deleted_at IS NULL
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.audit_log a
      WHERE a.household_id = s.household_id AND a.entity = 'notification' AND a.entity_id = s.statement_id
        AND a.action = 'card_statement_due' AND (a.diff ->> 'due_date') = s.due_date::text
    ) THEN
      CONTINUE;
    END IF;

    PERFORM net.http_post(
      url := v_project_url || '/functions/v1/send-push',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_service_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object(
        'householdId', s.household_id, 'kind', 'card_statement_due',
        'title', 'Vence tu tarjeta', 'body', s.account_name || ' vence el ' || to_char(s.due_date, 'DD/MM'), 'url', '/accounts/' || s.account_id || '/card'
      )
    );
    INSERT INTO public.audit_log (household_id, entity, entity_id, action, diff)
    VALUES (s.household_id, 'notification', s.statement_id, 'card_statement_due', jsonb_build_object('due_date', s.due_date));
  END LOOP;

  -- card_statement_overdue — mismo `kind` de push, mensaje y clave de dedup
  -- distintos (ver nota arriba del encabezado de esta función).
  FOR s IN
    SELECT cs.id AS statement_id, cs.due_date, cs.statement_balance, cs.paid_amount,
           acc.id AS account_id, acc.household_id, acc.name AS account_name
    FROM public.card_statements cs
    JOIN public.accounts acc ON acc.id = cs.account_id
    WHERE cs.status = 'overdue'
      AND cs.projection_status = 'confirmed'
      AND cs.paid_amount < cs.statement_balance
      AND acc.archived_at IS NULL
      AND acc.deleted_at IS NULL
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.audit_log a
      WHERE a.household_id = s.household_id AND a.entity = 'notification' AND a.entity_id = s.statement_id
        AND a.action = 'card_statement_overdue' AND (a.diff ->> 'week') = to_char(current_date, 'IYYY-IW')
    ) THEN
      CONTINUE;
    END IF;

    PERFORM net.http_post(
      url := v_project_url || '/functions/v1/send-push',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_service_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object(
        'householdId', s.household_id, 'kind', 'card_statement_due',
        'title', 'Tu tarjeta está vencida',
        'body', s.account_name || ' venció hace ' || (current_date - s.due_date) || ' días',
        'url', '/accounts/' || s.account_id || '/card'
      )
    );
    INSERT INTO public.audit_log (household_id, entity, entity_id, action, diff)
    VALUES (s.household_id, 'notification', s.statement_id, 'card_statement_overdue', jsonb_build_object('week', to_char(current_date, 'IYYY-IW')));
  END LOOP;
END;
$$;
