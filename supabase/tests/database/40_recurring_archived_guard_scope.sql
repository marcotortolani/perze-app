-- Recurrente archivada — corrección del guard (odd/tasks/recurrente-archivada.md,
-- S7/S8 — 20261210100000_recurring_archived_guard_scope.sql).
--
-- S7: `guard_recurring_archived_insert` solo mira reglas del mismo hogar que
-- el movimiento, y el error no expone la fecha de archivado.
-- S8: el corte usa la fecha de archivado en UTC (la misma zona que usa el cron
-- de recurrentes para "hoy"), no la zona de la sesión que inserta.
--
-- Fechas fijas: la regla se archiva el 2026-10-20 12:00 UTC.
BEGIN;
SELECT tests.reset_log();
SELECT tests.log(plan(6));

SELECT tests.clear_authentication();
SELECT tests.setup_household('sa', 'recurring-archived-scope-a');
SELECT tests.setup_household('sb', 'recurring-archived-scope-b');

-- Hogar A: cuenta, categoría y una regla archivada propia.
SELECT tests.stash('sa_account_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES (tests.get('sa_account_id'), tests.get('sa_household_id'), tests.get('sa_profile_id'), 'Efectivo', 'cash', 'ARS', 0, tests.get('sa_profile_id'));

SELECT tests.stash('sa_category_id', gen_random_uuid());
INSERT INTO public.categories (id, household_id, name, kind, created_by)
VALUES (tests.get('sa_category_id'), tests.get('sa_household_id'), 'Impuestos', 'expense', tests.get('sa_profile_id'));

SELECT tests.stash('sa_rule_id', gen_random_uuid());
INSERT INTO public.recurring_rules (id, household_id, name, kind, category_id, account_id, expected_amount, currency_code, frequency, anchor_date, day_of_month, auto_post, archived_at, created_by)
VALUES (
  tests.get('sa_rule_id'), tests.get('sa_household_id'), 'Monotributo archivado', 'expense', tests.get('sa_category_id'), tests.get('sa_account_id'), 50000, 'ARS',
  'monthly', '2026-01-20', 20, false, '2026-10-20 12:00:00+00', tests.get('sa_profile_id')
);

-- Hogar B: una regla archivada AJENA al hogar A.
SELECT tests.stash('sb_account_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES (tests.get('sb_account_id'), tests.get('sb_household_id'), tests.get('sb_profile_id'), 'Efectivo', 'cash', 'ARS', 0, tests.get('sb_profile_id'));

SELECT tests.stash('sb_category_id', gen_random_uuid());
INSERT INTO public.categories (id, household_id, name, kind, created_by)
VALUES (tests.get('sb_category_id'), tests.get('sb_household_id'), 'Impuestos', 'expense', tests.get('sb_profile_id'));

SELECT tests.stash('sb_rule_id', gen_random_uuid());
INSERT INTO public.recurring_rules (id, household_id, name, kind, category_id, account_id, expected_amount, currency_code, frequency, anchor_date, day_of_month, auto_post, archived_at, created_by)
VALUES (
  tests.get('sb_rule_id'), tests.get('sb_household_id'), 'Regla ajena archivada', 'expense', tests.get('sb_category_id'), tests.get('sb_account_id'), 50000, 'ARS',
  'monthly', '2026-01-20', 20, false, '2026-10-20 12:00:00+00', tests.get('sb_profile_id')
);

-- Inserta en el hogar A un movimiento `source = 'recurring'` con la regla y la
-- ocurrencia dadas. Devuelve el SQL para throws_ok/lives_ok.
CREATE OR REPLACE FUNCTION tests.sa_insert_sql(p_rule_id uuid, p_occurrence date)
RETURNS text
LANGUAGE sql
AS $$
  SELECT format(
    $f$INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, fx_rate, fx_source, amount_base, source, status, visibility, recurring_id, recurring_occurrence_date)
      VALUES (%L, %L, %L, 'expense', %L, %L, 50000, 'ARS', 1, 'identity', 50000, 'recurring', 'cleared', 'household', %L, %L)$f$,
    gen_random_uuid(), tests.get('sa_household_id'), tests.get('sa_profile_id'), (p_occurrence::text || ' 12:00:00+00')::timestamptz,
    tests.get('sa_account_id'), p_rule_id, p_occurrence
  );
$$;

-- Ejecuta el SQL y devuelve el DETAIL del error ('' si no tiene; NULL si no falló).
CREATE OR REPLACE FUNCTION tests.sa_error_detail(p_sql text)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v_detail text;
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  RETURN coalesce(v_detail, '');
END;
$$;

-- S7 — la regla propia archivada sigue rechazando (PZ001 y mismo mensaje)...
SELECT tests.log(throws_ok(
  tests.sa_insert_sql(tests.get('sa_rule_id'), '2026-11-20'),
  'PZ001', 'La regla recurrente está archivada: no se cargan ocurrencias posteriores a su archivado',
  'una ocurrencia posterior al archivado de una regla del mismo hogar se sigue rechazando'
));

-- ...pero el DETAIL ya no expone la fecha de archivado.
SELECT tests.log(ok(
  (SELECT d IS NOT NULL AND position('2026-10-20' IN d) = 0
   FROM tests.sa_error_detail(tests.sa_insert_sql(tests.get('sa_rule_id'), '2026-11-20')) AS d),
  'el error no expone la fecha de archivado de la regla'
));

-- S7 — una regla de OTRO hogar no se consulta: el guard no rechaza.
SELECT tests.log(lives_ok(
  tests.sa_insert_sql(tests.get('sb_rule_id'), '2026-11-21'),
  'el guard no usa una regla archivada de otro hogar'
));

-- S8 — sesión en UTC+14: el archivado (2026-10-20 12:00 UTC) cae el 21 en la
-- hora de la sesión, pero el corte es el día UTC del archivado (20).
SET LOCAL timezone = 'Pacific/Kiritimati';

SELECT tests.log(throws_ok(
  tests.sa_insert_sql(tests.get('sa_rule_id'), '2026-10-21'),
  'PZ001', 'La regla recurrente está archivada: no se cargan ocurrencias posteriores a su archivado',
  'el corte usa la fecha UTC del archivado, no la de la zona de la sesión'
));

SELECT tests.log(lives_ok(
  tests.sa_insert_sql(tests.get('sa_rule_id'), '2026-10-20'),
  'la ocurrencia del día UTC del archivado sigue entrando'
));

RESET timezone;

-- Se mantiene: función de trigger sin EXECUTE para los roles de la app.
SELECT tests.log(ok(
  NOT has_function_privilege('authenticated', 'public.guard_recurring_archived_insert()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.guard_recurring_archived_insert()', 'EXECUTE'),
  'guard_recurring_archived_insert sigue sin EXECUTE para anon y authenticated'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
