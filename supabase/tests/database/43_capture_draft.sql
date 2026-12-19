-- #088 — Captura de borradores con token personal (odd/tasks/token-captura.md,
-- 20261219090000_capture_draft.sql), sobre el token del #089
-- (`capture_tokens` de 20261212090000_wallet_capture.sql).
--
-- S1: el token es el del #089 (hash hex, nunca en claro).
-- S2: un token válido crea un borrador en su hogar; cuenta pedida, por
--     defecto del token o última usada en esa moneda.
-- S3: revocado/desconocido/viewer → unauthorized; cuenta de otro hogar,
--     privada o payable → forbidden.
-- S4: rate limit de 30 por minuto por token (se reinicia al vencer la ventana).
BEGIN;
SELECT tests.reset_log();
SELECT tests.log(plan(26));

SELECT tests.clear_authentication();
SELECT tests.setup_household('ct', 'capture-household'); -- base_currency ARS
SELECT tests.setup_household('cx', 'capture-other-household');
SELECT tests.setup_user('c2', 'capture-member2@test.perze.local');
INSERT INTO public.household_members (household_id, profile_id, role, status, joined_at)
VALUES (tests.get('ct_household_id'), tests.get('c2_profile_id'), 'member', 'active', now());

SELECT tests.stash('ct_ars_id', gen_random_uuid());
SELECT tests.stash('ct_ars2_id', gen_random_uuid());
SELECT tests.stash('ct_usd_id', gen_random_uuid());
SELECT tests.stash('ct_priv_id', gen_random_uuid());
-- Un pasivo de Facturación exige el id determinista del hogar (accounts_payable_id_guard).
SELECT tests.stash('ct_pay_id', public.perze_uuid_v5('invoice-tax:' || tests.get('ct_household_id') || ':ARS'));
SELECT tests.stash('cx_account_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by, sort_order)
VALUES
  (tests.get('ct_ars_id'), tests.get('ct_household_id'), tests.get('ct_profile_id'), 'Pesos', 'cash', 'ARS', 100000, tests.get('ct_profile_id'), 1),
  (tests.get('ct_ars2_id'), tests.get('ct_household_id'), tests.get('ct_profile_id'), 'Pesos 2', 'cash', 'ARS', 100000, tests.get('ct_profile_id'), 2),
  (tests.get('ct_usd_id'), tests.get('ct_household_id'), tests.get('ct_profile_id'), 'Dólares', 'cash', 'USD', 100000, tests.get('ct_profile_id'), 3),
  (tests.get('cx_account_id'), tests.get('cx_household_id'), tests.get('cx_profile_id'), 'Ajena', 'cash', 'ARS', 100000, tests.get('cx_profile_id'), 1);
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by, visibility)
VALUES (tests.get('ct_priv_id'), tests.get('ct_household_id'), tests.get('c2_profile_id'), 'Privada', 'cash', 'ARS', 0, tests.get('c2_profile_id'), 'private');
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES (tests.get('ct_pay_id'), tests.get('ct_household_id'), tests.get('ct_profile_id'), 'A pagar', 'payable', 'ARS', 0, tests.get('ct_profile_id'));

-- El token en claro solo existe en esta sesión de test.
CREATE OR REPLACE FUNCTION tests.ct_token()
RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT current_setting('tests.ct_token', true); $$;
GRANT EXECUTE ON FUNCTION tests.ct_token() TO anon, authenticated;

-- Llama capture_draft como `anon` (el rol de la ruta); devuelve el error o 'ok'.
CREATE OR REPLACE FUNCTION tests.ct_capture(p_token text, p_amount numeric, p_currency text, p_account uuid)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v jsonb;
BEGIN
  EXECUTE 'SET LOCAL ROLE anon';
  v := public.capture_draft(p_token, p_amount, p_currency, 'Tienda Inglesa', '2026-12-05', p_account, 'shortcut');
  EXECUTE 'RESET ROLE';
  IF v ? 'id' THEN
    PERFORM tests.stash('ct_draft_id', (v ->> 'id')::uuid);
  END IF;
  RETURN coalesce(v ->> 'error', 'ok');
END;
$$;

-- S1 — el token es el del #089: se ve el hash hex, no el token.
SELECT tests.authenticate_as(tests.get('ct_profile_id'));
SELECT set_config('tests.ct_token', public.create_capture_token(tests.get('ct_household_id'), tests.get('ct_ars_id')), false);
SELECT tests.clear_authentication();
SELECT tests.log(ok(tests.ct_token() ~ '^perze_[0-9a-f]{64}$', 'el token es perze_ + 64 hex'));
SELECT tests.log(is(
  (SELECT token_hash FROM public.capture_tokens WHERE profile_id = tests.get('ct_profile_id') AND revoked_at IS NULL),
  encode(extensions.digest(tests.ct_token(), 'sha256'), 'hex'),
  'la base guarda el sha256 en hex, no el token'
));

-- S2 — sin cuenta ni historial: la cuenta por defecto del token.
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 12.5, 'ARS', NULL), 'ok', 'token válido crea un borrador'));
SELECT tests.log(is(
  (SELECT row(status, source, amount, account_id, created_by, note, kind, fx_source, amount_base)::text FROM public.transactions WHERE id = tests.get('ct_draft_id')),
  row('draft', 'shortcut', 1250::bigint, tests.get('ct_ars_id'), tests.get('ct_profile_id'), 'Tienda Inglesa', 'expense', 'identity', 1250::bigint)::text,
  'el borrador es un gasto draft del dueño, en la cuenta por defecto y en unidades mínimas'
));
SELECT tests.log(ok(
  (SELECT last_used_at IS NOT NULL FROM public.capture_tokens WHERE profile_id = tests.get('ct_profile_id') AND revoked_at IS NULL),
  'la captura marca last_used_at'
));

-- Cuenta pedida explícita (otra de la misma moneda) y en otra moneda (FX pendiente).
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 5, 'ARS', tests.get('ct_ars2_id')), 'ok', 'cuenta explícita del hogar'));
SELECT tests.log(is((SELECT account_id FROM public.transactions WHERE id = tests.get('ct_draft_id')), tests.get('ct_ars2_id'), 'queda en la cuenta pedida'));
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 3, 'USD', NULL), 'ok', 'sin cuenta, otra moneda: la única cuenta en esa moneda'));
SELECT tests.log(is(
  (SELECT row(account_id, fx_source, amount_base)::text FROM public.transactions WHERE id = tests.get('ct_draft_id')),
  row(tests.get('ct_usd_id'), 'pending', NULL::bigint)::text,
  'moneda distinta de la base: FX pending sin cotización inventada'
));

-- Sin cuenta: la default si es de la moneda; si no, la última usada en esa moneda.
INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, fx_rate, fx_source, fx_resolved_at, amount_base, status, created_at)
VALUES (gen_random_uuid(), tests.get('ct_household_id'), tests.get('ct_profile_id'), 'expense', now(), tests.get('ct_ars2_id'), 100, 'ARS', 1, 'identity', now(), 100, 'cleared', now());
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 1, 'ARS', NULL), 'ok', 'sin cuenta con default de esa moneda'));
SELECT tests.log(is((SELECT account_id FROM public.transactions WHERE id = tests.get('ct_draft_id')), tests.get('ct_ars_id'), 'gana la cuenta por defecto del token'));
UPDATE public.accounts SET archived_at = now() WHERE id = tests.get('ct_ars_id');
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 1, 'ARS', NULL), 'ok', 'default archivada: cae a la última usada'));
SELECT tests.log(is((SELECT account_id FROM public.transactions WHERE id = tests.get('ct_draft_id')), tests.get('ct_ars2_id'), 'queda en la cuenta con el movimiento más reciente'));
UPDATE public.accounts SET archived_at = NULL WHERE id = tests.get('ct_ars_id');

-- Payload malo y cuentas inválidas.
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 12.345, 'ARS', NULL), 'invalid', 'monto con más decimales que la moneda → invalid'));
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 10, 'ARS', tests.get('cx_account_id')), 'forbidden', 'cuenta de otro hogar → forbidden'));
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 10, 'ARS', tests.get('ct_priv_id')), 'forbidden', 'cuenta privada de otro miembro → forbidden'));
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 10, 'ARS', tests.get('ct_pay_id')), 'forbidden', 'cuenta payable → forbidden'));
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 10, 'ARS', tests.get('ct_usd_id')), 'invalid', 'moneda distinta de la cuenta → invalid'));
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 10, 'EUR', NULL), 'invalid', 'sin cuenta en esa moneda → invalid'));

-- S3 — token desconocido y viewer.
SELECT tests.log(is(tests.ct_capture('perze_' || repeat('0', 64), 10, 'ARS', NULL), 'unauthorized', 'token desconocido → unauthorized'));
SELECT tests.setup_user('cv', 'capture-viewer@test.perze.local');
INSERT INTO public.household_members (household_id, profile_id, role, status, joined_at)
VALUES (tests.get('ct_household_id'), tests.get('cv_profile_id'), 'viewer', 'active', now());
INSERT INTO public.capture_tokens (household_id, profile_id, token_hash, default_account_id)
VALUES (tests.get('ct_household_id'), tests.get('cv_profile_id'), encode(extensions.digest('perze_' || repeat('1', 64), 'sha256'), 'hex'), tests.get('ct_ars_id'));
SELECT tests.log(is(tests.ct_capture('perze_' || repeat('1', 64), 10, 'ARS', NULL), 'unauthorized', 'viewer → unauthorized'));

-- S4 — rate limit: hasta ahora hubo 11 pedidos autenticados con el token.
SELECT tests.log(is(
  (SELECT window_count FROM public.capture_tokens WHERE profile_id = tests.get('ct_profile_id') AND revoked_at IS NULL),
  11, 'el contador cuenta éxitos y rechazos del token'
));
UPDATE public.capture_tokens SET window_started_at = now(), window_count = 30 WHERE profile_id = tests.get('ct_profile_id') AND revoked_at IS NULL;
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 10, 'ARS', NULL), 'rate_limited', 'el pedido 31 del minuto → rate_limited'));
UPDATE public.capture_tokens SET window_started_at = now() - interval '2 minutes' WHERE profile_id = tests.get('ct_profile_id') AND revoked_at IS NULL;
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 10, 'ARS', NULL), 'ok', 'vencida la ventana, el token vuelve a capturar'));

-- S3 — revocado (con la RPC del #089).
SELECT tests.authenticate_as(tests.get('ct_profile_id'));
SELECT public.revoke_capture_token(tests.get('ct_household_id'));
SELECT tests.clear_authentication();
SELECT tests.log(is(tests.ct_capture(tests.ct_token(), 10, 'ARS', NULL), 'unauthorized', 'token revocado → unauthorized'));

-- Privilegios: anon ejecuta capture_draft pero no crea ni revoca tokens.
SELECT tests.log(ok(
  has_function_privilege('anon', 'public.capture_draft(text, numeric, text, text, date, uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.create_capture_token(uuid, uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.revoke_capture_token(uuid)', 'EXECUTE'),
  'anon ejecuta capture_draft y no administra tokens'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
