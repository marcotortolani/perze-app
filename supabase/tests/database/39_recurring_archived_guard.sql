-- Recurrente archivada que se vuelve a cargar (odd/tasks/recurrente-archivada.md,
-- S3/S4 — 20261210090000_recurring_archived_guard.sql).
--
-- S3: el servidor rechaza un movimiento `source = 'recurring'` de una regla
-- archivada cuya `recurring_occurrence_date` es posterior a la fecha de
-- archivado. Las ocurrencias de antes (o del mismo día) siguen entrando: un
-- dispositivo offline que sube tarde algo que sí correspondía.
-- S4: `dispatch_due_notifications()` no manda el recibo `recurring_reminders`
-- de un movimiento de una regla archivada.
--
-- Las fechas se anclan al día UTC (`(now() AT TIME ZONE 'UTC')::date`), que
-- es el corte del guard desde 20261210100000; la sesión corre en una zona
-- lejos de UTC a propósito para que el test no dependa del TimeZone.
BEGIN;
SET LOCAL timezone = 'Pacific/Kiritimati';
SELECT tests.reset_log();
SELECT tests.log(plan(10));

SELECT tests.clear_authentication();
SELECT tests.setup_household('ra', 'recurring-archived');

SELECT tests.stash('ra_account_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES (tests.get('ra_account_id'), tests.get('ra_household_id'), tests.get('ra_profile_id'), 'Efectivo', 'cash', 'ARS', 0, tests.get('ra_profile_id'));

SELECT tests.stash('ra_category_id', gen_random_uuid());
INSERT INTO public.categories (id, household_id, name, kind, created_by)
VALUES (tests.get('ra_category_id'), tests.get('ra_household_id'), 'Impuestos', 'expense', tests.get('ra_profile_id'));

-- Regla archivada hoy (el caso real: "Monotributo Pau") y una regla activa.
-- `auto_post = false` para que el cron de materialización no cree nada
-- propio de estas reglas en el medio del test.
SELECT tests.stash('ra_archived_rule_id', gen_random_uuid());
INSERT INTO public.recurring_rules (id, household_id, name, kind, category_id, account_id, expected_amount, currency_code, frequency, anchor_date, day_of_month, auto_post, archived_at, created_by)
VALUES (
  tests.get('ra_archived_rule_id'), tests.get('ra_household_id'), 'Monotributo archivado', 'expense', tests.get('ra_category_id'), tests.get('ra_account_id'), 50000, 'ARS',
  'monthly', (now() AT TIME ZONE 'UTC')::date - interval '3 months', extract(day FROM (now() AT TIME ZONE 'UTC')::date)::int, false, now(), tests.get('ra_profile_id')
);

SELECT tests.stash('ra_active_rule_id', gen_random_uuid());
INSERT INTO public.recurring_rules (id, household_id, name, kind, category_id, account_id, expected_amount, currency_code, frequency, anchor_date, day_of_month, auto_post, created_by)
VALUES (
  tests.get('ra_active_rule_id'), tests.get('ra_household_id'), 'Alquiler activo', 'expense', tests.get('ra_category_id'), tests.get('ra_account_id'), 500000, 'ARS',
  'monthly', (now() AT TIME ZONE 'UTC')::date - interval '3 months', extract(day FROM (now() AT TIME ZONE 'UTC')::date)::int, false, tests.get('ra_profile_id')
);

-- Inserta un movimiento recurrente con la ocurrencia y el `source` dados.
-- Devuelve el SQL para usarlo dentro de throws_ok/lives_ok.
CREATE OR REPLACE FUNCTION tests.ra_insert_sql(p_id uuid, p_rule_id uuid, p_occurrence date, p_source text, p_occurred_at timestamptz)
RETURNS text
LANGUAGE sql
AS $$
  SELECT format(
    $f$INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, fx_rate, fx_source, amount_base, source, status, visibility, recurring_id, recurring_occurrence_date)
      VALUES (%L, %L, %L, 'expense', %L, %L, 50000, 'ARS', 1, 'identity', 50000, %L, 'cleared', 'household', %L, %L)$f$,
    p_id, tests.get('ra_household_id'), tests.get('ra_profile_id'), p_occurred_at,
    tests.get('ra_account_id'), p_source, p_rule_id, p_occurrence
  );
$$;
GRANT EXECUTE ON FUNCTION tests.ra_insert_sql(uuid, uuid, date, text, timestamptz) TO authenticated;

-- S3 — ocurrencia posterior al archivado: rechazada.
SELECT tests.log(throws_ok(
  tests.ra_insert_sql(gen_random_uuid(), tests.get('ra_archived_rule_id'), (now() AT TIME ZONE 'UTC')::date + 1, 'recurring', now() + interval '1 day'),
  'PZ001', 'La regla recurrente está archivada: no se cargan ocurrencias posteriores a su archivado',
  'un movimiento recurrente de una regla archivada con ocurrencia posterior al archivado se rechaza'
));

-- El mismo rechazo vale para el camino de la app (PostgREST, rol authenticated).
SELECT tests.authenticate_as(tests.get('ra_profile_id'));
SELECT tests.log(throws_ok(
  tests.ra_insert_sql(gen_random_uuid(), tests.get('ra_archived_rule_id'), (now() AT TIME ZONE 'UTC')::date + 31, 'recurring', now() + interval '31 days'),
  'PZ001', 'La regla recurrente está archivada: no se cargan ocurrencias posteriores a su archivado',
  'el rechazo también aplica a un miembro autenticado que sube desde la app'
));
SELECT tests.clear_authentication();

SELECT tests.log(is(
  (SELECT count(*)::int FROM public.transactions WHERE recurring_id = tests.get('ra_archived_rule_id')),
  0,
  'los inserts rechazados no dejan filas'
));

-- S3 — ocurrencias anteriores o del mismo día del archivado: entran.
SELECT tests.stash('ra_archived_today_tx_id', gen_random_uuid());
SELECT tests.log(lives_ok(
  tests.ra_insert_sql(tests.get('ra_archived_today_tx_id'), tests.get('ra_archived_rule_id'), (now() AT TIME ZONE 'UTC')::date, 'recurring', now()),
  'la ocurrencia del mismo día del archivado se inserta'
));

SELECT tests.stash('ra_archived_before_tx_id', gen_random_uuid());
SELECT tests.log(lives_ok(
  tests.ra_insert_sql(tests.get('ra_archived_before_tx_id'), tests.get('ra_archived_rule_id'), (now() AT TIME ZONE 'UTC')::date - 30, 'recurring', now() - interval '30 days'),
  'una ocurrencia anterior al archivado (dispositivo offline que sube tarde) se inserta'
));

-- Solo INSERT: deshacer (soft-delete) un movimiento de una regla archivada sigue funcionando.
SELECT tests.log(lives_ok(
  format($$UPDATE public.transactions SET deleted_at = now() WHERE id = %L$$, tests.get('ra_archived_before_tx_id')),
  'deshacer (soft-delete) un movimiento de una regla archivada no se bloquea'
));

-- Regla activa: ocurrencia futura entra.
SELECT tests.stash('ra_active_tx_id', gen_random_uuid());
SELECT tests.log(lives_ok(
  tests.ra_insert_sql(tests.get('ra_active_tx_id'), tests.get('ra_active_rule_id'), (now() AT TIME ZONE 'UTC')::date, 'recurring', now()),
  'una regla activa sigue insertando sus ocurrencias'
));

-- `source` distinto de 'recurring' (carga manual vinculada a la regla): no aplica el guard.
SELECT tests.log(lives_ok(
  tests.ra_insert_sql(gen_random_uuid(), tests.get('ra_archived_rule_id'), (now() AT TIME ZONE 'UTC')::date + 62, 'manual', now() + interval '62 days'),
  'un movimiento manual vinculado a una regla archivada no se rechaza'
));

-- S4 — dispatch_due_notifications(): sin los secretos de Vault la función
-- sale antes de los loops. Si el proyecto no los tiene, se crean acá con
-- valores falsos; el ROLLBACK final los descarta, igual que el `net.http_post`
-- encolado (pg_net solo envía lo que quedó commiteado en su cola).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'perze_project_url') THEN
    PERFORM vault.create_secret('https://example.test', 'perze_project_url');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'perze_service_role_key') THEN
    PERFORM vault.create_secret('test-service-key', 'perze_service_role_key');
  END IF;
END;
$$;

SELECT public.dispatch_due_notifications();

SELECT tests.log(is(
  (SELECT count(*)::int FROM public.audit_log
   WHERE entity = 'notification' AND action = 'recurring_reminders' AND entity_id = tests.get('ra_archived_today_tx_id')),
  0,
  'dispatch_due_notifications no avisa de un movimiento de una regla archivada'
));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.audit_log
   WHERE entity = 'notification' AND action = 'recurring_reminders' AND entity_id = tests.get('ra_active_tx_id')),
  1,
  'dispatch_due_notifications sigue avisando de un movimiento de una regla activa'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
