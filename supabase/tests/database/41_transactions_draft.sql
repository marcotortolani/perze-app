-- #087 — Bandeja "Por revisar" (odd/tasks/bandeja-por-revisar.md,
-- 20261211090000_transactions_draft.sql).
--
-- S1: `status = 'draft'` y los `source` nuevos se aceptan.
-- S2: un borrador no mueve el saldo ni entra en los resúmenes hasta
-- confirmarse; confirmar (draft -> cleared) sí lo mueve.
-- S3: un movimiento confirmado no vuelve a borrador; descartar (soft delete)
-- un borrador sigue permitido.
BEGIN;
SELECT tests.reset_log();
SELECT tests.log(plan(12));

SELECT tests.clear_authentication();
SELECT tests.setup_household('dr', 'draft-household');

SELECT tests.stash('dr_account_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES (tests.get('dr_account_id'), tests.get('dr_household_id'), tests.get('dr_profile_id'), 'Efectivo', 'cash', 'UYU', 100000, tests.get('dr_profile_id'));

-- Inserta un gasto de 5000 con el status y el source dados.
CREATE OR REPLACE FUNCTION tests.dr_insert_sql(p_id uuid, p_status text, p_source text)
RETURNS text
LANGUAGE sql
AS $$
  SELECT format(
    $f$INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, fx_rate, fx_source, amount_base, source, status)
      VALUES (%L, %L, %L, 'expense', '2026-12-05T12:00:00Z', %L, 5000, 'UYU', 1, 'identity', 5000, %L, %L)$f$,
    p_id, tests.get('dr_household_id'), tests.get('dr_profile_id'), tests.get('dr_account_id'), p_source, p_status
  );
$$;
GRANT EXECUTE ON FUNCTION tests.dr_insert_sql(uuid, text, text) TO authenticated;

-- S1 — el camino de la app (rol authenticated) puede cargar un borrador.
SELECT tests.stash('dr_draft_id', gen_random_uuid());
SELECT tests.authenticate_as(tests.get('dr_profile_id'));
SELECT tests.log(lives_ok(
  tests.dr_insert_sql(tests.get('dr_draft_id'), 'draft', 'shortcut'),
  'un miembro carga un borrador con source shortcut'
));
SELECT tests.clear_authentication();

SELECT tests.log(lives_ok(
  tests.dr_insert_sql(gen_random_uuid(), 'draft', 'ocr') || '; ' || tests.dr_insert_sql(gen_random_uuid(), 'draft', 'mcp'),
  'source ocr y mcp también se aceptan'
));

SELECT tests.log(throws_ok(
  tests.dr_insert_sql(gen_random_uuid(), 'borrador', 'manual'),
  '23514', NULL,
  'un status fuera de la lista sigue rechazado'
));

SELECT tests.log(throws_ok(
  tests.dr_insert_sql(gen_random_uuid(), 'cleared', 'telepatia'),
  '23514', NULL,
  'un source fuera de la lista sigue rechazado'
));

-- S2 — los tres borradores no mueven el saldo.
SELECT tests.log(is(
  (SELECT current_balance FROM public.accounts WHERE id = tests.get('dr_account_id')),
  100000::bigint,
  'un borrador no mueve el saldo'
));

SELECT tests.log(is(
  (SELECT count(*)::int FROM public.summary_transactions(tests.get('dr_household_id'), tests.get('dr_profile_id'), '2026-12-01T00:00:00Z', '2027-01-01T00:00:00Z')),
  0,
  'un borrador no entra en el resumen mensual'
));

SELECT tests.log(is(
  (SELECT closing FROM public.summary_account_balances(tests.get('dr_household_id'), tests.get('dr_profile_id'), '2026-12-01T00:00:00Z', '2027-01-01T00:00:00Z') WHERE name = 'Efectivo'),
  '100000',
  'un borrador no entra en los saldos del resumen'
));

-- Confirmar (draft -> cleared) desde la app.
SELECT tests.authenticate_as(tests.get('dr_profile_id'));
UPDATE public.transactions SET status = 'cleared' WHERE id = tests.get('dr_draft_id');
SELECT tests.clear_authentication();

SELECT tests.log(is(
  (SELECT current_balance FROM public.accounts WHERE id = tests.get('dr_account_id')),
  95000::bigint,
  'confirmar el borrador mueve el saldo'
));

SELECT tests.log(is(
  (SELECT count(*)::int FROM public.summary_transactions(tests.get('dr_household_id'), tests.get('dr_profile_id'), '2026-12-01T00:00:00Z', '2027-01-01T00:00:00Z')),
  1,
  'confirmado, entra en el resumen mensual'
));

-- S3 — confirmado no vuelve a borrador.
SELECT tests.log(throws_ok(
  format('UPDATE public.transactions SET status = %L WHERE id = %L', 'draft', tests.get('dr_draft_id')),
  '23514', 'Un movimiento confirmado no vuelve a borrador',
  'un movimiento confirmado no vuelve a borrador'
));

-- Descartar un borrador (soft delete) sigue permitido y no toca el saldo.
SELECT tests.log(lives_ok(
  format('UPDATE public.transactions SET deleted_at = now() WHERE household_id = %L AND status = %L', tests.get('dr_household_id'), 'draft'),
  'descartar un borrador (soft delete) está permitido'
));

SELECT tests.log(ok(
  NOT has_function_privilege('authenticated', 'public.guard_transactions_draft()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.guard_transactions_draft()', 'EXECUTE')
  AND (SELECT current_balance FROM public.accounts WHERE id = tests.get('dr_account_id')) = 95000,
  'guard_transactions_draft sin EXECUTE para la app, y descartar no movió el saldo'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
