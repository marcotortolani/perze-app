-- #089 — Atajo de iOS (odd/tasks/atajo-ios-wallet.md,
-- 20261212090000_wallet_capture.sql).
--
-- S1: el token se guarda hasheado; crear uno nuevo revoca el anterior; RLS.
-- S2: mapeo tarjeta -> cuenta (sin mayúsculas/espacios de borde); RLS.
-- S3: capture_wallet_expense: 28000 (token), 22023 (monto), cuenta mapeada o
--     por defecto, borrador shortcut, unidades mínimas según decimales, FX.
-- S4 (parte DB): columna notification_preferences.draft_received.
BEGIN;
SELECT tests.reset_log();
SELECT tests.log(plan(37));

SELECT tests.clear_authentication();
SELECT tests.setup_household('wc', 'wallet-household'); -- base_currency ARS
SELECT tests.setup_household('wo', 'wallet-other');

SELECT tests.stash('wc_ars_id', gen_random_uuid());
SELECT tests.stash('wc_usd_id', gen_random_uuid());
SELECT tests.stash('wc_jpy_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES
  (tests.get('wc_ars_id'), tests.get('wc_household_id'), tests.get('wc_profile_id'), 'Pesos', 'checking', 'ARS', 0, tests.get('wc_profile_id')),
  (tests.get('wc_usd_id'), tests.get('wc_household_id'), tests.get('wc_profile_id'), 'Dólares', 'checking', 'USD', 0, tests.get('wc_profile_id')),
  (tests.get('wc_jpy_id'), tests.get('wc_household_id'), tests.get('wc_profile_id'), 'Yenes', 'checking', 'JPY', 0, tests.get('wc_profile_id'));

CREATE TABLE tests.wc_tok (k text PRIMARY KEY, token text NOT NULL);
GRANT ALL ON tests.wc_tok TO authenticated;

-- ---------------------------------------------------------------- S1
SELECT tests.authenticate_as(tests.get('wc_profile_id'));
INSERT INTO tests.wc_tok SELECT 'first', public.create_capture_token(tests.get('wc_household_id'), tests.get('wc_ars_id'));
SELECT tests.clear_authentication();

SELECT tests.log(matches(
  (SELECT token FROM tests.wc_tok WHERE k = 'first'),
  '^perze_[0-9a-f]{64}$',
  'el token tiene prefijo perze_ y 64 hex'
));

SELECT tests.log(is(
  (SELECT token_hash FROM public.capture_tokens WHERE profile_id = tests.get('wc_profile_id') AND revoked_at IS NULL),
  encode(extensions.digest((SELECT token FROM tests.wc_tok WHERE k = 'first'), 'sha256'), 'hex'),
  'se guarda el sha256 hex del token'
));

SELECT tests.log(is(
  (SELECT count(*)::int FROM public.capture_tokens ct, tests.wc_tok t WHERE t.k = 'first' AND ct.token_hash = t.token),
  0,
  'el token en claro no se guarda'
));

SELECT tests.authenticate_as(tests.get('wc_profile_id'));
INSERT INTO tests.wc_tok SELECT 'second', public.create_capture_token(tests.get('wc_household_id'), tests.get('wc_ars_id'));
SELECT tests.clear_authentication();

SELECT tests.log(is(
  (SELECT count(*)::int FROM public.capture_tokens WHERE profile_id = tests.get('wc_profile_id') AND household_id = tests.get('wc_household_id') AND revoked_at IS NULL),
  1,
  'crear un token revoca el anterior: queda uno activo'
));

SELECT tests.log(is(
  (SELECT count(*)::int FROM public.capture_tokens WHERE profile_id = tests.get('wc_profile_id') AND revoked_at IS NOT NULL),
  1,
  'el anterior queda con revoked_at'
));

SELECT tests.log(throws_ok(
  format('SELECT public.capture_wallet_expense(%L, %L, %L, NULL, NULL)', (SELECT token FROM tests.wc_tok WHERE k = 'first'), 'Café', '10'),
  '28000', NULL,
  'un token revocado es rechazado con 28000'
));

SELECT tests.authenticate_as(tests.get('wo_profile_id'));
SELECT tests.log(throws_ok(
  format('SELECT public.create_capture_token(%L, %L)', tests.get('wc_household_id'), tests.get('wc_ars_id')),
  '42501', NULL,
  'un no miembro no puede crear un token del hogar'
));
SELECT tests.clear_authentication();

SELECT tests.authenticate_as(tests.get('wc_profile_id'));
SELECT tests.log(throws_ok(
  format('SELECT public.create_capture_token(%L, %L)', tests.get('wc_household_id'), gen_random_uuid()),
  '22023', NULL,
  'una cuenta que no es del hogar es rechazada'
));
SELECT tests.log(throws_ok(
  format('UPDATE public.capture_tokens SET revoked_at = NULL WHERE profile_id = %L', tests.get('wc_profile_id')),
  '42501', NULL,
  'el dueño no actualiza capture_tokens directo'
));
SELECT tests.clear_authentication();

-- ---------------------------------------------------------------- S3 errores
SELECT tests.log(throws_ok(
  format('SELECT public.capture_wallet_expense(%L, %L, %L, NULL, NULL)', 'perze_inventado', 'Café', '10'),
  '28000', NULL,
  'un token inexistente es rechazado con 28000'
));
SELECT tests.log(throws_ok(
  'SELECT public.capture_wallet_expense(NULL, ''Café'', ''10'', NULL, NULL)',
  '28000', NULL,
  'un token NULL es rechazado con 28000'
));

CREATE FUNCTION tests.wc_cap_sql(p_merchant text, p_amount text, p_card text)
RETURNS text
LANGUAGE sql
AS $$
  SELECT format('SELECT public.capture_wallet_expense(%L, %L, %L, %L, NULL)',
    (SELECT token FROM tests.wc_tok WHERE k = 'second'), p_merchant, p_amount, p_card);
$$;

SELECT tests.log(throws_ok(tests.wc_cap_sql('Café', 'abc', NULL), '22023', NULL, 'monto no numérico: 22023'));
SELECT tests.log(throws_ok(tests.wc_cap_sql('Café', '0', NULL), '22023', NULL, 'monto cero: 22023'));
SELECT tests.log(throws_ok(tests.wc_cap_sql('Café', '0.00', NULL), '22023', NULL, 'monto 0.00: 22023'));
SELECT tests.log(throws_ok(tests.wc_cap_sql('Café', '-5', NULL), '22023', NULL, 'monto negativo: 22023'));
SELECT tests.log(throws_ok(tests.wc_cap_sql('Café', '1,5', NULL), '22023', NULL, 'monto con coma (no normalizado): 22023'));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.transactions WHERE household_id = tests.get('wc_household_id')),
  0,
  'los rechazos no insertan movimientos'
));

-- ---------------------------------------------------------------- S3 camino feliz
-- Cuenta por defecto (ARS = moneda base): identity.
SELECT tests.stash('wc_tx1', public.capture_wallet_expense((SELECT token FROM tests.wc_tok WHERE k = 'second'), '  Starbucks  ', '1234.56', NULL, '2026-12-05T15:00:00Z'));

SELECT tests.log(is(
  (SELECT row(t.kind, t.status, t.source, t.account_id, t.created_by, t.note, t.amount, t.currency_code, t.visibility)::text
   FROM public.transactions t WHERE t.id = tests.get('wc_tx1')),
  row('expense', 'draft', 'shortcut', tests.get('wc_ars_id'), tests.get('wc_profile_id'), 'Starbucks', 123456::bigint, 'ARS', 'household')::text,
  'gasto borrador shortcut en la cuenta por defecto, comercio recortado, 2 decimales'
));
SELECT tests.log(is(
  (SELECT row(t.fx_source, trim_scale(t.fx_rate), t.amount_base)::text FROM public.transactions t WHERE t.id = tests.get('wc_tx1')),
  row('identity', 1::numeric, 123456::bigint)::text,
  'cuenta en moneda base: FX identity'
));
SELECT tests.log(is(
  (SELECT occurred_at FROM public.transactions WHERE id = tests.get('wc_tx1')),
  '2026-12-05T15:00:00Z'::timestamptz,
  'respeta p_occurred_at'
));
SELECT tests.log(isnt(
  (SELECT last_used_at FROM public.capture_tokens WHERE profile_id = tests.get('wc_profile_id') AND revoked_at IS NULL),
  NULL::timestamptz,
  'actualiza last_used_at'
));
SELECT tests.log(is(
  (SELECT current_balance FROM public.accounts WHERE id = tests.get('wc_ars_id')),
  0::bigint,
  'un borrador no mueve el saldo'
));

-- Mapeo tarjeta -> cuenta (RLS: lo crea un miembro).
SELECT tests.authenticate_as(tests.get('wc_profile_id'));
INSERT INTO public.wallet_card_accounts (household_id, card_name, account_id, created_by)
VALUES (tests.get('wc_household_id'), 'Visa Gold', tests.get('wc_usd_id'), tests.get('wc_profile_id')),
       (tests.get('wc_household_id'), 'Suica', tests.get('wc_jpy_id'), tests.get('wc_profile_id'));
SELECT tests.log(throws_ok(
  format('INSERT INTO public.wallet_card_accounts (household_id, card_name, account_id, created_by) VALUES (%L, %L, %L, %L)',
    tests.get('wc_household_id'), '  visa GOLD ', tests.get('wc_ars_id'), tests.get('wc_profile_id')),
  '23505', NULL,
  'el nombre de tarjeta es único sin importar mayúsculas ni espacios de borde'
));
SELECT tests.clear_authentication();

SELECT tests.stash('wc_tx2', public.capture_wallet_expense((SELECT token FROM tests.wc_tok WHERE k = 'second'), 'Amazon', '12.5', '  vISA gold ', NULL));
SELECT tests.log(is(
  (SELECT row(t.account_id, t.amount, t.currency_code, t.fx_source, t.fx_rate, t.amount_base)::text FROM public.transactions t WHERE t.id = tests.get('wc_tx2')),
  row(tests.get('wc_usd_id'), 1250::bigint, 'USD', 'pending', NULL::numeric, NULL::bigint)::text,
  'la tarjeta mapeada elige la cuenta; moneda distinta de la base: FX pending sin tasa'
));

SELECT tests.stash('wc_tx3', public.capture_wallet_expense((SELECT token FROM tests.wc_tok WHERE k = 'second'), 'Konbini', '1500.4', 'SUICA', NULL));
SELECT tests.log(is(
  (SELECT amount FROM public.transactions WHERE id = tests.get('wc_tx3')),
  1500::bigint,
  'moneda sin decimales (JPY): unidades mínimas = unidades'
));

SELECT tests.stash('wc_tx4', public.capture_wallet_expense((SELECT token FROM tests.wc_tok WHERE k = 'second'), 'Kiosco', '5', 'Tarjeta desconocida', NULL));
SELECT tests.log(is(
  (SELECT account_id FROM public.transactions WHERE id = tests.get('wc_tx4')),
  tests.get('wc_ars_id'),
  'tarjeta sin mapeo: cuenta por defecto'
));

SELECT tests.stash('wc_tx5', public.capture_wallet_expense((SELECT token FROM tests.wc_tok WHERE k = 'second'), '   ', '5', NULL, NULL));
SELECT tests.log(is(
  (SELECT note FROM public.transactions WHERE id = tests.get('wc_tx5')),
  'Apple Pay',
  'comercio vacío: Apple Pay'
));

-- anon (el endpoint corre sin sesión) captura, pero no crea ni revoca tokens.
SELECT tests.log(ok(
  has_function_privilege('anon', 'public.capture_wallet_expense(text, text, text, text, timestamptz)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.capture_wallet_expense(text, text, text, text, timestamptz)', 'EXECUTE'),
  'anon y authenticated ejecutan capture_wallet_expense'
));
SELECT tests.log(ok(
  NOT has_function_privilege('anon', 'public.create_capture_token(uuid, uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.revoke_capture_token(uuid)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.create_capture_token(uuid, uuid)', 'EXECUTE'),
  'las RPC de token no son para anon'
));

-- ---------------------------------------------------------------- RLS
SELECT tests.authenticate_as(tests.get('wo_profile_id'));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.capture_tokens),
  0,
  'un no miembro no ve capture_tokens ajenos'
));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.wallet_card_accounts),
  0,
  'un no miembro no ve wallet_card_accounts del hogar'
));
SELECT tests.log(throws_ok(
  format('INSERT INTO public.wallet_card_accounts (household_id, card_name, account_id, created_by) VALUES (%L, %L, %L, %L)',
    tests.get('wc_household_id'), 'Intruso', tests.get('wc_ars_id'), tests.get('wo_profile_id')),
  '42501', NULL,
  'un no miembro no crea mapeos en el hogar'
));
SELECT tests.clear_authentication();

SELECT tests.authenticate_as(tests.get('wc_profile_id'));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.capture_tokens),
  2,
  'el dueño ve sus dos filas de token (una revocada)'
));
DELETE FROM public.wallet_card_accounts WHERE card_name = 'Suica';
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.wallet_card_accounts),
  1,
  'un miembro borra mapeos'
));
SELECT tests.clear_authentication();

-- ---------------------------------------------------------------- revocar / inactivo
SELECT tests.authenticate_as(tests.get('wc_profile_id'));
SELECT public.revoke_capture_token(tests.get('wc_household_id'));
SELECT tests.clear_authentication();
SELECT tests.log(throws_ok(
  tests.wc_cap_sql('Café', '10', NULL),
  '28000', NULL,
  'revoke_capture_token: el token deja de servir (28000)'
));

SELECT tests.authenticate_as(tests.get('wc_profile_id'));
INSERT INTO tests.wc_tok VALUES ('third', public.create_capture_token(tests.get('wc_household_id'), tests.get('wc_ars_id')));
SELECT tests.clear_authentication();
UPDATE public.household_members SET status = 'former'
WHERE household_id = tests.get('wc_household_id') AND profile_id = tests.get('wc_profile_id');
SELECT tests.log(throws_ok(
  format('SELECT public.capture_wallet_expense(%L, %L, %L, NULL, NULL)', (SELECT token FROM tests.wc_tok WHERE k = 'third'), 'Café', '10'),
  '28000', NULL,
  'un miembro que ya no está activo: 28000'
));

-- S4 (parte DB): columna de preferencia, activa por defecto.
INSERT INTO public.notification_preferences (id, household_id, profile_id)
VALUES (gen_random_uuid(), tests.get('wo_household_id'), tests.get('wo_profile_id'));
SELECT tests.log(is(
  (SELECT draft_received FROM public.notification_preferences WHERE profile_id = tests.get('wo_profile_id')),
  true,
  'notification_preferences.draft_received es true por defecto'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
