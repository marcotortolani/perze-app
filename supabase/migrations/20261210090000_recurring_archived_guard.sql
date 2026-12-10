-- Recurrente archivada que se vuelve a cargar (odd/tasks/recurrente-archivada.md).
--
-- Una regla archivada ("Monotributo Pau", archivada 2026-10-20) volvió a
-- materializarse el 2026-12-10 desde el dispositivo de otro miembro con una
-- copia local vieja de las reglas, y el push "Movimiento recurrente cargado"
-- salió igual. El cliente ya se corrige aparte; esto es la red del servidor.
--
-- 1. (S3) `guard_recurring_archived_insert` — trigger `BEFORE INSERT` en
--    `transactions`: rechaza un movimiento `source = 'recurring'` cuya regla
--    está archivada y cuya `recurring_occurrence_date` es POSTERIOR a la fecha
--    de archivado (`archived_at::date`). Las ocurrencias anteriores o del mismo
--    día siguen entrando: un dispositivo offline que sube tarde algo que sí
--    correspondía. Solo INSERT: deshacer (soft-delete) y updates no cambian.
--    `materialize_recurring_transactions()` ya filtra reglas archivadas, no lo
--    afecta. Código de error propio `PZ001` (no choca con 23505/23514/42501,
--    que el sync del cliente interpreta) para que la causa se lea en Sync.
-- 2. (S4) `dispatch_due_notifications()`: cuerpo exacto de
--    `20260815220000_restore_recurring_manual_reminders.sql` (la última que la
--    define) más `AND rr.archived_at IS NULL` en el loop `recurring_reminders`,
--    marcado como NUEVO. Nada más cambia. `CREATE OR REPLACE` conserva dueño y
--    grants (el REVOKE de `20260808100000` sigue vigente).
--
-- Rollback: `DROP TRIGGER transactions_recurring_archived_guard ON
-- public.transactions; DROP FUNCTION public.guard_recurring_archived_insert();`
-- y re-aplicar `dispatch_due_notifications()` desde `20260815220000`.

CREATE FUNCTION public.guard_recurring_archived_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_archived_at timestamptz;
BEGIN
  IF NEW.source <> 'recurring' OR NEW.recurring_id IS NULL OR NEW.recurring_occurrence_date IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT rr.archived_at INTO v_archived_at
  FROM public.recurring_rules rr
  WHERE rr.id = NEW.recurring_id;

  IF v_archived_at IS NOT NULL AND NEW.recurring_occurrence_date > v_archived_at::date THEN
    RAISE EXCEPTION 'La regla recurrente está archivada: no se cargan ocurrencias posteriores a su archivado'
      USING ERRCODE = 'PZ001',
            DETAIL = format('recurring_id %s archivada el %s; ocurrencia %s', NEW.recurring_id, v_archived_at::date, NEW.recurring_occurrence_date);
  END IF;

  RETURN NEW;
END;
$$;

-- Función de trigger: nadie la llama por RPC.
REVOKE EXECUTE ON FUNCTION public.guard_recurring_archived_insert() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER transactions_recurring_archived_guard
BEFORE INSERT ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.guard_recurring_archived_insert();

-- (S4) Resto de la función carácter por carácter igual a `20260815220000`.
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
