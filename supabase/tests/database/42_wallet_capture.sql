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
SELECT tests.log(plan(54));

SELECT tests.clear_authentication();
SELECT tests.setup_household('wc', 'wallet-household'); -- base_currency ARS
SELECT tests.setup_household('wo', 'wallet-other');
-- Segundo owner (el único owner no puede pasar a `former`, 23514), un viewer y
-- un miembro que solo sirve de dueño de una cuenta privada.
SELECT tests.setup_user('w2', 'wallet-owner2@test.perze.local');
SELECT tests.setup_user('wv', 'wallet-viewer@test.perze.local');
SELECT tests.setup_user('w3', 'wallet-member@test.perze.local');
INSERT INTO public.household_members (household_id, profile_id, role, status, joined_at)
VALUES (tests.get('wc_household_id'), tests.get('w2_profile_id'), 'owner', 'active', now()),
       (tests.get('wc_household_id'), tests.get('w3_profile_id'), 'member', 'active', now()),
       (tests.get('wc_household_id'), tests.get('wv_profile_id'), 'viewer', 'active', now());

SELECT tests.stash('wc_ars_id', gen_random_uuid());
SELECT tests.stash('wc_usd_id', gen_random_uuid());
SELECT tests.stash('wc_jpy_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES
  (tests.get('wc_ars_id'), tests.get('wc_household_id'), tests.get('wc_profile_id'), 'Pesos', 'checking', 'ARS', 0, tests.get('wc_profile_id')),
  (tests.get('wc_usd_id'), tests.get('wc_household_id'), tests.get('wc_profile_id'), 'Dólares', 'checking', 'USD', 0, tests.get('wc_profile_id')),
  (tests.get('wc_jpy_id'), tests.get('wc_household_id'), tests.get('wc_profile_id'), 'Yenes', 'checking', 'JPY', 0, tests.get('wc_profile_id'));

-- Cuenta privada de otro miembro (invisible para wc), cuenta archivada y una
-- moneda de 8 decimales para el desborde de bigint.
SELECT tests.stash('wc_priv_id', gen_random_uuid());
SELECT tests.stash('wc_arch_id', gen_random_uuid());
SELECT tests.stash('wc_big_id', gen_random_uuid());
INSERT INTO public.currencies (code, name, symbol, decimals, kind, is_active)
VALUES ('ZZB', 'Test 8 decimales', 'ZZB', 8, 'crypto', true);
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by, visibility, archived_at)
VALUES
  (tests.get('wc_priv_id'), tests.get('wc_household_id'), tests.get('w2_profile_id'), 'Privada', 'checking', 'ARS', 0, tests.get('w2_profile_id'), 'private', NULL),
  (tests.get('wc_arch_id'), tests.get('wc_household_id'), tests.get('wc_profile_id'), 'Archivada', 'checking', 'ARS', 0, tests.get('wc_profile_id'), 'household', now()),
  (tests.get('wc_big_id'), tests.get('wc_household_id'), tests.get('wc_profile_id'), 'Cripto', 'checking', 'ZZB', 0, tests.get('wc_profile_id'), 'household', NULL);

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

SELECT tests.authenticate_as(tests.get('wv_profile_id'));
SELECT tests.log(throws_ok(
  format('SELECT public.create_capture_token(%L, %L)', tests.get('wc_household_id'), tests.get('wc_ars_id')),
  '42501', NULL,
  'un viewer no puede crear un token'
));
SELECT tests.clear_authentication();

SELECT tests.authenticate_as(tests.get('wc_profile_id'));
SELECT tests.log(throws_ok(
  format('SELECT public.create_capture_token(%L, %L)', tests.get('wc_household_id'), tests.get('wc_priv_id')),
  '22023', NULL,
  'una cuenta por defecto que el caller no ve es rechazada'
));
SELECT tests.log(throws_ok(
  format('SELECT public.create_capture_token(%L, %L)', tests.get('wc_household_id'), tests.get('wc_arch_id')),
  '22023', NULL,
  'una cuenta por defecto archivada es rechazada'
));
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
SELECT tests.log(ok(
  NOT has_table_privilege('authenticated', 'public.wallet_card_accounts', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.capture_tokens', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.capture_tokens', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.capture_tokens', 'DELETE'),
  'authenticated no actualiza wallet_card_accounts ni escribe capture_tokens'
));
SELECT tests.log(ok(
  NOT has_table_privilege('anon', 'public.wallet_card_accounts', 'UPDATE')
  AND NOT has_table_privilege('anon', 'public.capture_tokens', 'UPDATE')
  AND NOT has_table_privilege('anon', 'public.capture_tokens', 'SELECT'),
  'anon no actualiza ni lee estas tablas'
));

-- Cuentas no utilizables por el mapeo: caen a la cuenta por defecto.
-- La policy de INSERT consulta `accounts` con su RLS: wc no ve la cuenta privada
-- de w2, así que el mapeo a esa cuenta lo crea su dueña (w2); wc igual no la ve
-- al capturar y cae a la cuenta por defecto.
SELECT tests.authenticate_as(tests.get('w2_profile_id'));
INSERT INTO public.wallet_card_accounts (household_id, card_name, account_id, created_by)
VALUES (tests.get('wc_household_id'), 'Tarjeta privada', tests.get('wc_priv_id'), tests.get('w2_profile_id'));
SELECT tests.clear_authentication();
SELECT tests.authenticate_as(tests.get('wc_profile_id'));
INSERT INTO public.wallet_card_accounts (household_id, card_name, account_id, created_by)
VALUES (tests.get('wc_household_id'), 'Tarjeta archivada', tests.get('wc_arch_id'), tests.get('wc_profile_id'));
SELECT tests.clear_authentication();
SELECT tests.stash('wc_tx6', public.capture_wallet_expense((SELECT token FROM tests.wc_tok WHERE k = 'second'), 'Privado', '5', 'Tarjeta privada', NULL));
SELECT tests.stash('wc_tx7', public.capture_wallet_expense((SELECT token FROM tests.wc_tok WHERE k = 'second'), 'Archivado', '5', 'Tarjeta archivada', NULL));
SELECT tests.log(is(
  (SELECT array_agg(account_id ORDER BY note) FROM public.transactions WHERE id IN (tests.get('wc_tx6'), tests.get('wc_tx7'))),
  ARRAY[tests.get('wc_ars_id'), tests.get('wc_ars_id')],
  'mapeo a cuenta invisible o archivada: cae a la cuenta por defecto'
));

-- Desborde de bigint tras escalar (moneda de 8 decimales).
SELECT tests.authenticate_as(tests.get('wc_profile_id'));
INSERT INTO public.wallet_card_accounts (household_id, card_name, account_id, created_by)
VALUES (tests.get('wc_household_id'), 'Cripto', tests.get('wc_big_id'), tests.get('wc_profile_id'));
SELECT tests.clear_authentication();
SELECT tests.log(throws_ok(tests.wc_cap_sql('Big', '999999999999', 'Cripto'), '22023', NULL, 'monto que desborda bigint al escalar: 22023'));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.transactions WHERE account_id = tests.get('wc_big_id')),
  0,
  'el desborde no inserta movimientos'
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
  4,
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

-- Sin cuenta disponible (por defecto invisible): P0002, sin insertar.
UPDATE public.capture_tokens SET default_account_id = tests.get('wc_priv_id')
WHERE token_hash = encode(extensions.digest((SELECT token FROM tests.wc_tok WHERE k = 'third'), 'sha256'), 'hex');
SELECT tests.log(throws_ok(
  format('SELECT public.capture_wallet_expense(%L, %L, %L, NULL, NULL)', (SELECT token FROM tests.wc_tok WHERE k = 'third'), 'Café', '10'),
  'P0002', NULL,
  'cuenta por defecto invisible para el dueño del token: P0002'
));
UPDATE public.capture_tokens SET default_account_id = tests.get('wc_arch_id')
WHERE token_hash = encode(extensions.digest((SELECT token FROM tests.wc_tok WHERE k = 'third'), 'sha256'), 'hex');
SELECT tests.log(throws_ok(
  format('SELECT public.capture_wallet_expense(%L, %L, %L, NULL, NULL)', (SELECT token FROM tests.wc_tok WHERE k = 'third'), 'Café', '10'),
  'P0002', NULL,
  'cuenta por defecto archivada: P0002'
));
UPDATE public.capture_tokens SET default_account_id = tests.get('wc_ars_id')
WHERE token_hash = encode(extensions.digest((SELECT token FROM tests.wc_tok WHERE k = 'third'), 'sha256'), 'hex');
UPDATE public.accounts SET deleted_at = now() WHERE id = tests.get('wc_ars_id');
SELECT tests.log(throws_ok(
  format('SELECT public.capture_wallet_expense(%L, %L, %L, NULL, NULL)', (SELECT token FROM tests.wc_tok WHERE k = 'third'), 'Café', '10'),
  'P0002', NULL,
  'cuenta por defecto borrada: P0002'
));
UPDATE public.accounts SET deleted_at = NULL WHERE id = tests.get('wc_ars_id');

-- Un dueño de token degradado a viewer ya no captura.
SELECT tests.authenticate_as(tests.get('w3_profile_id'));
INSERT INTO tests.wc_tok VALUES ('w3', public.create_capture_token(tests.get('wc_household_id'), tests.get('wc_ars_id')));
SELECT tests.clear_authentication();
SELECT tests.log(lives_ok(
  format('SELECT public.capture_wallet_expense(%L, %L, %L, NULL, NULL)', (SELECT token FROM tests.wc_tok WHERE k = 'w3'), 'Café', '10'),
  'un miembro activo captura con su token'
));
UPDATE public.household_members SET role = 'viewer'
WHERE household_id = tests.get('wc_household_id') AND profile_id = tests.get('w3_profile_id');
SELECT tests.log(throws_ok(
  format('SELECT public.capture_wallet_expense(%L, %L, %L, NULL, NULL)', (SELECT token FROM tests.wc_tok WHERE k = 'w3'), 'Café', '10'),
  '28000', NULL,
  'un token cuyo dueño fue degradado a viewer: 28000'
));

-- Miembro que ya no está activo: w2 sigue como owner activo, así que el guard
-- de último owner permite pasar a `former` al owner original.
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

-- ---------------------------------------------------------------- purga
-- Un hogar con token y mapeo no frena la purga (FK ON DELETE CASCADE).
SELECT tests.log(is(
  (SELECT string_agg(conrelid::regclass::text || ':' || confrelid::regclass::text || ':' || confdeltype::text, ',' ORDER BY conrelid::regclass::text, confrelid::regclass::text)
   FROM pg_constraint
   WHERE contype = 'f'
     AND conrelid IN ('public.capture_tokens'::regclass, 'public.wallet_card_accounts'::regclass)
     AND confrelid IN ('public.accounts'::regclass, 'public.households'::regclass)),
  'capture_tokens:accounts:c,capture_tokens:households:c,wallet_card_accounts:accounts:c,wallet_card_accounts:households:c',
  'las FK a accounts y households son ON DELETE CASCADE'
));
SELECT tests.log(is(
  (SELECT confdeltype::text FROM pg_constraint
   WHERE conrelid = 'public.wallet_card_accounts'::regclass AND confrelid = 'public.profiles'::regclass),
  'n',
  'wallet_card_accounts.created_by es ON DELETE SET NULL (no frena borrar el perfil)'
));

SELECT tests.setup_user('op', 'wallet-purge-operator@test.perze.local');
SELECT tests.setup_household('wp', 'wallet-purged');
SELECT set_config('perze.access_admin_write', 'true', true);
UPDATE public.profiles SET is_app_admin = true, access_status = 'approved' WHERE id = tests.get('op_profile_id');
UPDATE public.profiles SET access_status = 'rejected' WHERE id = tests.get('wp_profile_id');
SELECT set_config('perze.access_admin_write', 'false', true);
SELECT tests.stash('wp_acc_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES (tests.get('wp_acc_id'), tests.get('wp_household_id'), tests.get('wp_profile_id'), 'Pesos', 'checking', 'ARS', 0, tests.get('wp_profile_id'));
INSERT INTO public.capture_tokens (profile_id, household_id, token_hash, default_account_id)
VALUES (tests.get('wp_profile_id'), tests.get('wp_household_id'), repeat('a', 64), tests.get('wp_acc_id'));
INSERT INTO public.wallet_card_accounts (household_id, card_name, account_id, created_by)
VALUES (tests.get('wp_household_id'), 'Visa', tests.get('wp_acc_id'), tests.get('wp_profile_id'));

SELECT tests.authenticate_as(tests.get('op_profile_id'));
SELECT tests.log(lives_ok(
  format($$SELECT public.admin_purge_user(%L)$$, tests.get('wp_profile_id')),
  'admin_purge_user completa con un token y un mapeo de Wallet en el hogar'
));
SELECT tests.clear_authentication();
SELECT tests.log(is(
  (SELECT (SELECT count(*) FROM public.capture_tokens WHERE household_id = tests.get('wp_household_id'))
        + (SELECT count(*) FROM public.wallet_card_accounts WHERE household_id = tests.get('wp_household_id'))
        + (SELECT count(*) FROM public.households WHERE id = tests.get('wp_household_id')))::int,
  0,
  'la purga se llevó el hogar, su token y su mapeo'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
