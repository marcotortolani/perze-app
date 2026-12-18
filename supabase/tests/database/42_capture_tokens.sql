-- #088 — Token personal y endpoint de captura (odd/tasks/token-captura.md,
-- 20261212090000_capture_tokens.sql).
--
-- S1: solo se guarda el hash; `authenticated` no lo puede leer.
-- S2: un token válido crea un borrador en su hogar.
-- S3: token revocado o desconocido → unauthorized; cuenta de otro hogar → forbidden.
-- S4: rate limit de 30 por minuto por token.
BEGIN;
SELECT tests.reset_log();
SELECT tests.log(plan(18));

SELECT tests.clear_authentication();
SELECT tests.setup_household('ct', 'capture-household');
SELECT tests.setup_household('cx', 'capture-other-household');

SELECT tests.stash('ct_account_id', gen_random_uuid());
SELECT tests.stash('cx_account_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES
  (tests.get('ct_account_id'), tests.get('ct_household_id'), tests.get('ct_profile_id'), 'Efectivo', 'cash', 'UYU', 100000, tests.get('ct_profile_id')),
  (tests.get('cx_account_id'), tests.get('cx_household_id'), tests.get('cx_profile_id'), 'Ajena', 'cash', 'UYU', 100000, tests.get('cx_profile_id'));

-- El token en claro solo existe en esta sesión de test.
CREATE OR REPLACE FUNCTION tests.ct_token()
RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT current_setting('tests.ct_token', true); $$;
GRANT EXECUTE ON FUNCTION tests.ct_token() TO anon, authenticated;

-- Llama capture_draft como `anon` (el rol de la ruta) y devuelve el error o 'ok'.
CREATE OR REPLACE FUNCTION tests.ct_capture(p_token text, p_amount numeric, p_account uuid)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v jsonb;
BEGIN
  EXECUTE 'SET LOCAL ROLE anon';
  v := public.capture_draft(p_token, p_amount, 'UYU', 'Tienda Inglesa', '2026-12-05', p_account, 'shortcut');
  EXECUTE 'RESET ROLE';
  IF v ? 'id' THEN
    PERFORM tests.stash('ct_draft_id', (v ->> 'id')::uuid);
  END IF;
  RETURN coalesce(v ->> 'error', 'ok');
END;
$$;

-- S1 — un miembro crea un token; se ve el prefijo, nunca el hash.
SELECT tests.authenticate_as(tests.get('ct_profile_id'));
SELECT set_config('tests.ct_token', (SELECT token FROM public.create_capture_token(tests.get('ct_household_id'), 'Atajo iPhone')), false);
SELECT tests.log(ok(tests.ct_token() LIKE 'perze\_%' AND length(tests.ct_token()) = 70, 'create_capture_token devuelve el token en claro una vez'));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.capture_tokens WHERE name = 'Atajo iPhone'),
  1, 'el dueño ve su token'
));
SELECT tests.log(throws_ok(
  'SELECT token_hash FROM public.capture_tokens',
  '42501', NULL, 'authenticated no lee token_hash'
));
SELECT tests.log(throws_ok(
  format('SELECT public.create_capture_token(%L, %L)', tests.get('cx_household_id'), 'Ajeno'),
  '42501', NULL, 'no se crea un token en un hogar ajeno'
));
SELECT tests.clear_authentication();

SELECT tests.log(is(
  (SELECT token_hash FROM public.capture_tokens WHERE name = 'Atajo iPhone'),
  sha256(convert_to(tests.ct_token(), 'UTF8')),
  'la base guarda el sha256, no el token'
));

-- S2 — token válido, sin cuenta: borrador en la cuenta del hogar.
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 12.5, NULL), 'ok', 'token válido crea un borrador'));
SELECT tests.log(is(
  (SELECT row(status, source, amount, account_id, created_by, note)::text FROM public.transactions WHERE id = tests.get('ct_draft_id')),
  row('draft', 'shortcut', 1250::bigint, tests.get('ct_account_id'), tests.get('ct_profile_id'), 'Tienda Inglesa')::text,
  'el borrador es un gasto draft del dueño del token, en unidades mínimas'
));

-- Payload malo y cuenta de otro hogar.
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 12.345, NULL), 'invalid', 'monto con más decimales que la moneda → invalid'));
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 10, tests.get('cx_account_id')), 'forbidden', 'cuenta de otro hogar → forbidden'));
SELECT tests.log(is(tests.ct_capture('perze_' || repeat('0', 64), 10, NULL), 'unauthorized', 'token desconocido → unauthorized'));

-- S4 — el contador cuenta todo pedido con token válido (éxito, monto malo, cuenta ajena).
SELECT tests.log(is(
  (SELECT window_count FROM public.capture_tokens WHERE name = 'Atajo iPhone'),
  3, 'el rate limit cuenta éxitos y rechazos del token'
));
SELECT tests.log(ok(
  NOT has_column_privilege('anon', 'public.capture_tokens', 'token_hash', 'SELECT')
  AND NOT has_column_privilege('authenticated', 'public.capture_tokens', 'token_hash', 'SELECT'),
  'ni anon ni authenticated leen token_hash'
));

-- S3 — un viewer no escribe, aunque tenga un token (se siembra directo:
-- `create_capture_token` ya no se lo daría).
SELECT tests.setup_user('cv', 'capture-viewer@test.perze.local');
INSERT INTO public.household_members (household_id, profile_id, role, status, joined_at)
VALUES (tests.get('ct_household_id'), tests.get('cv_profile_id'), 'viewer', 'active', now());
INSERT INTO public.capture_tokens (household_id, profile_id, name, token_hash, token_prefix)
VALUES (tests.get('ct_household_id'), tests.get('cv_profile_id'), 'Viewer',
  sha256(convert_to('perze_' || repeat('1', 64), 'UTF8')), 'perze_111111');
SELECT tests.log(is(tests.ct_capture('perze_' || repeat('1', 64), 10, NULL), 'unauthorized', 'viewer → unauthorized'));

-- S4 — rate limit.
UPDATE public.capture_tokens SET window_started_at = now(), window_count = 30 WHERE name = 'Atajo iPhone';
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 10, NULL), 'rate_limited', 'el pedido 31 del minuto → rate_limited'));
UPDATE public.capture_tokens SET window_started_at = now() - interval '2 minutes' WHERE name = 'Atajo iPhone';

-- S3 — otro usuario no revoca un token ajeno.
SELECT tests.stash('ct_token_id', (SELECT id FROM public.capture_tokens WHERE name = 'Atajo iPhone'));
SELECT tests.authenticate_as(tests.get('cx_profile_id'));
SELECT tests.log(ok(NOT public.revoke_capture_token(tests.get('ct_token_id')), 'otro usuario no revoca el token'));
SELECT tests.clear_authentication();

-- S3 — revocado.
SELECT tests.authenticate_as(tests.get('ct_profile_id'));
SELECT tests.log(ok(
  public.revoke_capture_token((SELECT id FROM public.capture_tokens WHERE name = 'Atajo iPhone')),
  'el dueño revoca su token'
));
SELECT tests.clear_authentication();
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 10, NULL), 'unauthorized', 'token revocado → unauthorized'));

-- Privilegios: anon solo llega a capture_draft.
SELECT tests.log(ok(
  has_function_privilege('anon', 'public.capture_draft(text, numeric, text, text, date, uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.create_capture_token(uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.revoke_capture_token(uuid)', 'EXECUTE'),
  'anon ejecuta capture_draft y nada más'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
