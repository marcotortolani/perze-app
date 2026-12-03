-- #065 [E7-1] — Facturación: `invoices`, `invoice_partners`, `transactions.invoice_id/invoice_leg`,
-- `accounts.kind = 'payable'`, `enabled_modules` con 'invoicing', purga y move
-- (`20261203090000_invoicing.sql`).
--
-- Se corre con `supabase db query --linked -f` (no `supabase test db`: sin Docker), DESPUÉS de
-- aplicar la migración y la de endurecimiento (`20261204090000_invoicing_hardening.sql`: los pasivos
-- `payable` de abajo usan el id v5), y lo corre Marco: pega contra la única base. Todo corre dentro de una
-- transacción que se revierte al final.
BEGIN;
SELECT tests.reset_log();
SELECT tests.log(plan(61));

SELECT tests.clear_authentication();
SELECT tests.setup_household('a', 'invoicing-household-a');
SELECT tests.setup_household('b', 'invoicing-household-b');
SELECT tests.setup_household('d', 'invoicing-household-d');
SELECT tests.setup_household('p', 'invoicing-household-p');

-- Segundo miembro de A con escritura (member) y un viewer.
SELECT tests.setup_user('m', 'invoicing-member@test.perze.local');
INSERT INTO public.household_members (household_id, profile_id, role, status, joined_at)
VALUES (tests.get('a_household_id'), tests.get('m_profile_id'), 'member', 'active', now());
SELECT tests.setup_user('v', 'invoicing-viewer@test.perze.local');
INSERT INTO public.household_members (household_id, profile_id, role, status, joined_at)
VALUES (tests.get('a_household_id'), tests.get('v_profile_id'), 'viewer', 'active', now());
-- El owner de A también escribe en D (destino de los tests de move).
INSERT INTO public.household_members (household_id, profile_id, role, status, joined_at)
VALUES (tests.get('d_household_id'), tests.get('a_profile_id'), 'member', 'active', now());

-- Fixtures de A: cuenta, pasivo, tag, socio.
SELECT tests.stash('a_account_id', gen_random_uuid());
SELECT tests.stash('a_account2_id', gen_random_uuid());
-- El pasivo de impuestos tiene id determinista (`20261204090000_invoicing_hardening.sql`, D2).
SELECT tests.stash('a_payable_id', public.perze_uuid_v5('invoice-tax:' || tests.get('a_household_id') || ':ARS'));
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by) VALUES
  (tests.get('a_account_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'Cobro A', 'checking', 'ARS', tests.get('a_profile_id')),
  (tests.get('a_account2_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'Cobro A2', 'checking', 'ARS', tests.get('a_profile_id'));
SELECT tests.stash('a_tag_id', gen_random_uuid());
INSERT INTO public.tags (id, household_id, name) VALUES (tests.get('a_tag_id'), tests.get('a_household_id'), 'Cliente A');
SELECT tests.stash('a_partner_id', gen_random_uuid());
INSERT INTO public.invoice_partners (id, household_id, name, created_by)
VALUES (tests.get('a_partner_id'), tests.get('a_household_id'), 'Socio A', tests.get('a_profile_id'));

-- Cuenta privada de A, una tercera cuenta con una factura borrada, y un movimiento común.
SELECT tests.stash('a_private_account_id', gen_random_uuid());
SELECT tests.stash('a_account3_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, visibility, created_by) VALUES
  (tests.get('a_private_account_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'Privada A', 'checking', 'ARS', 'private', tests.get('a_profile_id'));
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by) VALUES
  (tests.get('a_account3_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'Cobro A3', 'checking', 'ARS', tests.get('a_profile_id'));
INSERT INTO public.invoices (id, household_id, status, account_id, currency_code, deleted_at, created_by)
VALUES (gen_random_uuid(), tests.get('a_household_id'), 'draft', tests.get('a_account3_id'), 'ARS', now(), tests.get('a_profile_id'));
SELECT tests.stash('a_plain_tx_id', gen_random_uuid());
INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code)
VALUES (tests.get('a_plain_tx_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'income', now(), tests.get('a_account_id'), 700, 'ARS');

-- Fixtures de B.
SELECT tests.stash('b_account_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by)
VALUES (tests.get('b_account_id'), tests.get('b_household_id'), tests.get('b_profile_id'), 'Cobro B', 'checking', 'ARS', tests.get('b_profile_id'));
SELECT tests.stash('b_tag_id', gen_random_uuid());
INSERT INTO public.tags (id, household_id, name) VALUES (tests.get('b_tag_id'), tests.get('b_household_id'), 'Cliente B');
SELECT tests.stash('b_partner_id', gen_random_uuid());
INSERT INTO public.invoice_partners (id, household_id, name, created_by)
VALUES (tests.get('b_partner_id'), tests.get('b_household_id'), 'Socio B', tests.get('b_profile_id'));
SELECT tests.stash('b_invoice_id', gen_random_uuid());
INSERT INTO public.invoices (id, household_id, status, number, issued_on, account_id, currency_code, net_amount, tax_rate_bps, tax_amount, total_amount, created_by)
VALUES (tests.get('b_invoice_id'), tests.get('b_household_id'), 'issued', 'B-1', '2026-12-01', tests.get('b_account_id'), 'ARS', 10000, 2200, 2200, 12200, tests.get('b_profile_id'));

-- ---------------------------------------------------------------------------
-- 1. accounts.kind y enabled_modules
-- ---------------------------------------------------------------------------
SELECT tests.log(lives_ok(
  format($$INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by)
    VALUES (%L, %L, %L, 'Impuesto a pagar', 'payable', 'ARS', %L)$$,
    tests.get('a_payable_id'), tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_profile_id')),
  'accounts.kind acepta payable'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by)
    VALUES (gen_random_uuid(), %L, %L, 'x', 'bogus', 'ARS', %L)$$,
    tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_profile_id')),
  '23514', NULL, 'accounts.kind sigue rechazando un valor inventado'
));
SELECT tests.log(lives_ok(
  format($$UPDATE public.households SET enabled_modules = ARRAY['debts', 'invoicing'] WHERE id = %L$$, tests.get('a_household_id')),
  'enabled_modules acepta invoicing'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.households SET enabled_modules = ARRAY['invoicingg'] WHERE id = %L$$, tests.get('a_household_id')),
  '23514', NULL, 'enabled_modules rechaza un módulo inventado'
));

-- ---------------------------------------------------------------------------
-- 2. CHECKs de invoices
-- ---------------------------------------------------------------------------
-- Borrador con socio elegido y sin neto todavía (C04).
SELECT tests.log(lives_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, partner_id, partner_share_bps, created_by)
    VALUES (gen_random_uuid(), %L, 'draft', %L, 5000, %L)$$,
    tests.get('a_household_id'), tests.get('a_partner_id'), tests.get('a_profile_id')),
  'borrador con socio y sin neto: OK'
));
-- Emitida con partner_amount = 0 (neto de 1 al 50 % con half-even) y sin cliente (C04, tag borrado).
SELECT tests.log(lives_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, number, issued_on, account_id, currency_code, net_amount, tax_rate_bps, tax_amount, total_amount, partner_id, partner_share_bps, partner_amount, created_by)
    VALUES (gen_random_uuid(), %L, 'issued', 'A-tiny', '2026-12-01', %L, 'ARS', 1, 0, 0, 1, %L, 5000, 0, %L)$$,
    tests.get('a_household_id'), tests.get('a_account_id'), tests.get('a_partner_id'), tests.get('a_profile_id')),
  'issued con partner_amount = 0 y sin cliente: OK'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, issued_on, account_id, currency_code, net_amount, tax_rate_bps, tax_amount, total_amount, created_by)
    VALUES (gen_random_uuid(), %L, 'issued', '2026-12-01', %L, 'ARS', 10000, 2200, 2200, 12200, %L)$$,
    tests.get('a_household_id'), tests.get('a_account_id'), tests.get('a_profile_id')),
  '23514', NULL, 'issued sin número: rechazada (invoice_complete)'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, number, issued_on, account_id, currency_code, net_amount, tax_rate_bps, tax_amount, total_amount, created_by)
    VALUES (gen_random_uuid(), %L, 'issued', 'A-bad', '2026-12-01', %L, 'ARS', 10000, 2200, 2200, 12000, %L)$$,
    tests.get('a_household_id'), tests.get('a_account_id'), tests.get('a_profile_id')),
  '23514', NULL, 'total distinto de neto + impuesto: rechazada (invoice_totals)'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, number, issued_on, account_id, currency_code, net_amount, tax_rate_bps, tax_amount, total_amount, created_by)
    VALUES (gen_random_uuid(), %L, 'collected', 'A-col', '2026-12-01', %L, 'ARS', 10000, 2200, 2200, 12200, %L)$$,
    tests.get('a_household_id'), tests.get('a_account_id'), tests.get('a_profile_id')),
  '23514', NULL, 'collected sin collected_at: rechazada (invoice_collected)'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, partner_id, created_by)
    VALUES (gen_random_uuid(), %L, 'draft', %L, %L)$$,
    tests.get('a_household_id'), tests.get('a_partner_id'), tests.get('a_profile_id')),
  '23514', NULL, 'socio sin porcentaje (también en borrador): rechazada (invoice_partner_pair)'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, number, issued_on, account_id, currency_code, net_amount, tax_rate_bps, tax_amount, total_amount, partner_id, partner_share_bps, partner_amount, created_by)
    VALUES (gen_random_uuid(), %L, 'issued', 'A-big', '2026-12-01', %L, 'ARS', 100, 0, 0, 100, %L, 5000, 101, %L)$$,
    tests.get('a_household_id'), tests.get('a_account_id'), tests.get('a_partner_id'), tests.get('a_profile_id')),
  '23514', NULL, 'partner_amount mayor que el neto: rechazada (invoice_partner_amount)'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, net_amount, created_by)
    VALUES (gen_random_uuid(), %L, 'draft', 0, %L)$$,
    tests.get('a_household_id'), tests.get('a_profile_id')),
  '23514', NULL, 'neto 0: rechazado'
));

-- ---------------------------------------------------------------------------
-- 3. RLS entre hogares
-- ---------------------------------------------------------------------------
SELECT tests.stash('a_invoice_id', gen_random_uuid());
INSERT INTO public.invoices (id, household_id, status, number, issued_on, account_id, currency_code, net_amount, tax_rate_bps, tax_amount, total_amount, client_tag_id, created_by)
VALUES (tests.get('a_invoice_id'), tests.get('a_household_id'), 'issued', 'A-1', '2026-12-01', tests.get('a_account_id'), 'ARS', 10000, 2200, 2200, 12200, tests.get('a_tag_id'), tests.get('a_profile_id'));

SELECT tests.authenticate_as(tests.get('a_profile_id'));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.invoices WHERE id = tests.get('a_invoice_id')),
  1, 'A ve su factura'
));
SELECT tests.authenticate_as(tests.get('b_profile_id'));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.invoices WHERE household_id = tests.get('a_household_id')),
  0, 'B no ve las facturas de A'
));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.invoice_partners WHERE household_id = tests.get('a_household_id')),
  0, 'B no ve los socios de A'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, created_by) VALUES (gen_random_uuid(), %L, 'draft', %L)$$,
    tests.get('a_household_id'), tests.get('b_profile_id')),
  '42501', NULL, 'B no inserta una factura en el hogar de A'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoice_partners (id, household_id, name, created_by) VALUES (gen_random_uuid(), %L, 'x', %L)$$,
    tests.get('a_household_id'), tests.get('b_profile_id')),
  '42501', NULL, 'B no inserta un socio en el hogar de A'
));
UPDATE public.invoices SET note = 'hackeada' WHERE id = tests.get('a_invoice_id');
SELECT tests.clear_authentication();
SELECT tests.log(is(
  (SELECT note FROM public.invoices WHERE id = tests.get('a_invoice_id')),
  NULL::text, 'B no actualiza una factura de A'
));

-- UPDATE que mueve la factura al hogar de B: falla (trigger de inmutabilidad + WITH CHECK).
SELECT tests.authenticate_as(tests.get('a_profile_id'));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET household_id = %L WHERE id = %L$$, tests.get('b_household_id'), tests.get('a_invoice_id')),
  '23514', NULL, 'una factura no se puede mover de hogar'
));

-- FK de otro hogar.
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, account_id, created_by) VALUES (gen_random_uuid(), %L, 'draft', %L, %L)$$,
    tests.get('a_household_id'), tests.get('b_account_id'), tests.get('a_profile_id')),
  '42501', NULL, 'account_id de otro hogar: rechazado'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, client_tag_id, created_by) VALUES (gen_random_uuid(), %L, 'draft', %L, %L)$$,
    tests.get('a_household_id'), tests.get('b_tag_id'), tests.get('a_profile_id')),
  '42501', NULL, 'client_tag_id de otro hogar: rechazado'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, partner_id, partner_share_bps, created_by) VALUES (gen_random_uuid(), %L, 'draft', %L, 5000, %L)$$,
    tests.get('a_household_id'), tests.get('b_partner_id'), tests.get('a_profile_id')),
  '42501', NULL, 'partner_id de otro hogar: rechazado'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET account_id = %L WHERE id = %L$$, tests.get('b_account_id'), tests.get('a_invoice_id')),
  '42501', NULL, 'UPDATE con account_id de otro hogar: rechazado (WITH CHECK)'
));
SELECT tests.clear_authentication();

-- Cuenta de cobro compartida y moneda de la cuenta.
SELECT tests.authenticate_as(tests.get('a_profile_id'));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, account_id, created_by) VALUES (gen_random_uuid(), %L, 'draft', %L, %L)$$,
    tests.get('a_household_id'), tests.get('a_private_account_id'), tests.get('a_profile_id')),
  '42501', NULL, 'una cuenta privada no puede ser la cuenta de cobro (INSERT)'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET account_id = %L WHERE id = %L$$, tests.get('a_private_account_id'), tests.get('a_invoice_id')),
  '42501', NULL, 'una cuenta privada no puede ser la cuenta de cobro (UPDATE)'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, account_id, currency_code, created_by) VALUES (gen_random_uuid(), %L, 'draft', %L, 'USD', %L)$$,
    tests.get('a_household_id'), tests.get('a_account_id'), tests.get('a_profile_id')),
  '23514', NULL, 'la moneda de la factura tiene que ser la de su cuenta (INSERT)'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET currency_code = 'USD' WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', NULL, 'la moneda de la factura tiene que ser la de su cuenta (UPDATE)'
));
-- Socios: un UPDATE que mueve de hogar y los límites de default_share_bps.
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoice_partners SET household_id = %L WHERE id = %L$$, tests.get('b_household_id'), tests.get('a_partner_id')),
  '23514', NULL, 'un socio no se puede mover de hogar'
));
SELECT tests.clear_authentication();
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoice_partners (id, household_id, name, default_share_bps, created_by) VALUES (gen_random_uuid(), %L, 'x', 0, %L)$$,
    tests.get('a_household_id'), tests.get('a_profile_id')),
  '23514', NULL, 'default_share_bps = 0: rechazado'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoice_partners (id, household_id, name, default_share_bps, created_by) VALUES (gen_random_uuid(), %L, 'x', 10001, %L)$$,
    tests.get('a_household_id'), tests.get('a_profile_id')),
  '23514', NULL, 'default_share_bps = 10001: rechazado'
));
SELECT tests.authenticate_as(tests.get('b_profile_id'));
UPDATE public.invoice_partners SET name = 'hackeado' WHERE id = tests.get('a_partner_id');
SELECT tests.clear_authentication();
SELECT tests.log(is(
  (SELECT name FROM public.invoice_partners WHERE id = tests.get('a_partner_id')),
  'Socio A', 'B no actualiza un socio de A'
));

-- ---------------------------------------------------------------------------
-- 4. viewer contra writer, y soft delete (C01)
-- ---------------------------------------------------------------------------
SELECT tests.authenticate_as(tests.get('v_profile_id'));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.invoices WHERE id = tests.get('a_invoice_id')),
  1, 'el viewer lee las facturas del hogar'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.invoices (id, household_id, status, created_by) VALUES (gen_random_uuid(), %L, 'draft', %L)$$,
    tests.get('a_household_id'), tests.get('v_profile_id')),
  '42501', NULL, 'el viewer no inserta facturas'
));
UPDATE public.invoices SET note = 'del viewer' WHERE id = tests.get('a_invoice_id');
SELECT tests.clear_authentication();
SELECT tests.log(is(
  (SELECT note FROM public.invoices WHERE id = tests.get('a_invoice_id')),
  NULL::text, 'el viewer no actualiza facturas'
));

SELECT tests.authenticate_as(tests.get('v_profile_id'));
UPDATE public.invoice_partners SET name = 'del viewer' WHERE id = tests.get('a_partner_id');
SELECT tests.clear_authentication();
SELECT tests.log(is(
  (SELECT name FROM public.invoice_partners WHERE id = tests.get('a_partner_id')),
  'Socio A', 'el viewer no actualiza socios'
));

-- Un miembro con escritura que NO es el autor edita la factura (decisión: cualquier writer edita).
SELECT tests.authenticate_as(tests.get('m_profile_id'));
UPDATE public.invoices SET note = 'del member' WHERE id = tests.get('a_invoice_id');
SELECT tests.clear_authentication();
SELECT tests.log(is(
  (SELECT note FROM public.invoices WHERE id = tests.get('a_invoice_id')),
  'del member', 'un writer que no es el autor actualiza la factura'
));

-- Soft delete por UPDATE de un escritor: funciona, y la fila sigue visible para el SELECT (C01).
SELECT tests.authenticate_as(tests.get('m_profile_id'));
SELECT tests.log(lives_ok(
  format($$UPDATE public.invoices SET deleted_at = now(), client_rev = client_rev + 1 WHERE id = %L$$, tests.get('a_invoice_id')),
  'soft delete de una factura por un writer: funciona'
));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.invoices WHERE id = tests.get('a_invoice_id') AND deleted_at IS NOT NULL),
  1, 'la fila borrada sigue visible al SELECT (el pull filtra deleted_at, no RLS)'
));
SELECT tests.clear_authentication();
SELECT tests.log(isnt(
  (SELECT deleted_at FROM public.invoices WHERE id = tests.get('a_invoice_id')),
  NULL::timestamptz, 'deleted_at quedó escrito'
));
-- Restaura para el resto de los tests.
UPDATE public.invoices SET deleted_at = NULL WHERE id = tests.get('a_invoice_id');

SELECT tests.authenticate_as(tests.get('m_profile_id'));
SELECT tests.log(lives_ok(
  format($$UPDATE public.invoice_partners SET deleted_at = now() WHERE id = %L$$, tests.get('a_partner_id')),
  'soft delete de un socio por un writer: funciona'
));
SELECT tests.clear_authentication();
UPDATE public.invoice_partners SET deleted_at = NULL WHERE id = tests.get('a_partner_id');

-- ---------------------------------------------------------------------------
-- 5. Patas de transactions
-- ---------------------------------------------------------------------------
SELECT tests.stash('a_leg1_id', gen_random_uuid());
SELECT tests.log(lives_ok(
  format($$INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, invoice_id, invoice_leg)
    VALUES (%L, %L, %L, 'income', now(), %L, 10000, 'ARS', %L, 'own')$$,
    tests.get('a_leg1_id'), tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_account_id'), tests.get('a_invoice_id')),
  'pata own con invoice_id: OK'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, invoice_id)
    VALUES (gen_random_uuid(), %L, %L, 'income', now(), %L, 10000, 'ARS', %L)$$,
    tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_account_id'), tests.get('a_invoice_id')),
  '23514', NULL, 'invoice_id sin invoice_leg: rechazado'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, invoice_id, invoice_leg)
    VALUES (gen_random_uuid(), %L, %L, 'income', now(), %L, 10000, 'ARS', %L, 'other')$$,
    tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_account_id'), tests.get('a_invoice_id')),
  '23514', NULL, 'invoice_leg fuera de own/tax/partner: rechazado'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, invoice_id, invoice_leg)
    VALUES (gen_random_uuid(), %L, %L, 'income', now(), %L, 10000, 'ARS', %L, 'own')$$,
    tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_account_id'), tests.get('a_invoice_id')),
  '23505', NULL, 'segunda pata viva own de la misma factura: rechazada (índice único)'
));
SELECT tests.log(lives_ok(
  format($$INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, invoice_id, invoice_leg)
    VALUES (gen_random_uuid(), %L, %L, 'income', now(), %L, 10000, 'ARS', %L, 'tax')$$,
    tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_account_id'), tests.get('a_invoice_id')),
  'otra pata (tax) de la misma factura: OK'
));
UPDATE public.transactions SET deleted_at = now() WHERE id = tests.get('a_leg1_id');
SELECT tests.log(lives_ok(
  format($$INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, invoice_id, invoice_leg)
    VALUES (gen_random_uuid(), %L, %L, 'income', now(), %L, 10000, 'ARS', %L, 'own')$$,
    tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_account_id'), tests.get('a_invoice_id')),
  'tras el soft delete de la pata, se puede crear una nueva (deshacer + recobrar)'
));

-- tx_insert: la factura tiene que ser del mismo hogar.
SELECT tests.authenticate_as(tests.get('a_profile_id'));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, invoice_id, invoice_leg)
    VALUES (gen_random_uuid(), %L, %L, 'income', now(), %L, 10000, 'ARS', %L, 'own')$$,
    tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_account_id'), tests.get('b_invoice_id')),
  '42501', NULL, 'tx_insert: invoice_id de otro hogar rechazado'
));
SELECT tests.clear_authentication();

-- tx_update: un writer no puede apuntar un movimiento a la factura de otro hogar.
SELECT tests.authenticate_as(tests.get('a_profile_id'));
SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET invoice_id = %L, invoice_leg = 'own' WHERE id = %L$$,
    tests.get('b_invoice_id'), tests.get('a_plain_tx_id')),
  '42501', NULL, 'tx_update: invoice_id de otro hogar rechazado'
));
SELECT tests.clear_authentication();
-- Inmutabilidad de invoice_id / invoice_leg una vez seteados; NULL -> valor sí se permite.
SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET invoice_id = NULL, invoice_leg = NULL WHERE invoice_id = %L AND invoice_leg = 'tax' AND deleted_at IS NULL$$,
    tests.get('a_invoice_id')),
  '23514', NULL, 'una pata con factura no se desvincula'
));
SELECT tests.log(lives_ok(
  format($$UPDATE public.transactions SET invoice_id = %L, invoice_leg = 'partner' WHERE id = %L$$,
    tests.get('a_invoice_id'), tests.get('a_plain_tx_id')),
  'NULL -> invoice_id/invoice_leg con una factura del mismo hogar: permitido'
));

-- Borrar un tag de cliente en uso: la factura queda sin cliente.
DELETE FROM public.tags WHERE id = tests.get('a_tag_id');
SELECT tests.log(is(
  (SELECT client_tag_id FROM public.invoices WHERE id = tests.get('a_invoice_id')),
  NULL::uuid, 'borrar el tag del cliente deja client_tag_id en NULL'
));
SELECT tests.log(is(
  (SELECT status FROM public.invoices WHERE id = tests.get('a_invoice_id')),
  'issued', 'la factura sigue emitida sin cliente'
));

-- ---------------------------------------------------------------------------
-- 6. Purga de un hogar con facturas (todos los pasos, en orden)
-- ---------------------------------------------------------------------------
SELECT tests.stash('p_account_id', gen_random_uuid());
SELECT tests.stash('p_payable_id', public.perze_uuid_v5('invoice-tax:' || tests.get('p_household_id') || ':ARS'));
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by) VALUES
  (tests.get('p_account_id'), tests.get('p_household_id'), tests.get('p_profile_id'), 'Cobro P', 'checking', 'ARS', tests.get('p_profile_id')),
  (tests.get('p_payable_id'), tests.get('p_household_id'), tests.get('p_profile_id'), 'Impuesto P', 'payable', 'ARS', tests.get('p_profile_id'));
SELECT tests.stash('p_tag_id', gen_random_uuid());
INSERT INTO public.tags (id, household_id, name) VALUES (tests.get('p_tag_id'), tests.get('p_household_id'), 'Cliente P');
SELECT tests.stash('p_partner_id', gen_random_uuid());
INSERT INTO public.invoice_partners (id, household_id, name, created_by)
VALUES (tests.get('p_partner_id'), tests.get('p_household_id'), 'Socio P', tests.get('p_profile_id'));
SELECT tests.stash('p_invoice_id', gen_random_uuid());
INSERT INTO public.invoices (id, household_id, status, number, issued_on, account_id, currency_code, net_amount, tax_rate_bps, tax_amount, total_amount, partner_id, partner_share_bps, partner_amount, client_tag_id, collected_at, created_by)
VALUES (tests.get('p_invoice_id'), tests.get('p_household_id'), 'collected', 'P-1', '2026-12-01', tests.get('p_account_id'), 'ARS', 10000, 2200, 2200, 12200, tests.get('p_partner_id'), 5000, 5000, tests.get('p_tag_id'), now(), tests.get('p_profile_id'));
INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, invoice_id, invoice_leg)
VALUES (gen_random_uuid(), tests.get('p_household_id'), tests.get('p_profile_id'), 'income', now(), tests.get('p_account_id'), 5000, 'ARS', tests.get('p_invoice_id'), 'own');

SELECT public.purge_household_data_step(tests.get('p_household_id'), 'transactions');
SELECT public.purge_household_data_step(tests.get('p_household_id'), 'investments');
SELECT public.purge_household_data_step(tests.get('p_household_id'), 'recurring_debts');
SELECT public.purge_household_data_step(tests.get('p_household_id'), 'budgets_goals');
SELECT public.purge_household_data_step(tests.get('p_household_id'), 'accounts');
SELECT public.purge_household_data_step(tests.get('p_household_id'), 'categories_rules');
SELECT public.purge_household_data_step(tests.get('p_household_id'), 'fx_prefs');

SELECT tests.log(is(
  (SELECT count(*)::int FROM public.invoices WHERE household_id = tests.get('p_household_id'))
    + (SELECT count(*)::int FROM public.invoice_partners WHERE household_id = tests.get('p_household_id')),
  0, 'la purga borra las facturas y los socios del hogar'
));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.accounts WHERE household_id = tests.get('p_household_id'))
    + (SELECT count(*)::int FROM public.tags WHERE household_id = tests.get('p_household_id'))
    + (SELECT count(*)::int FROM public.transactions WHERE household_id = tests.get('p_household_id')),
  0, 'la purga recorre los 7 pasos sin chocar con las FK de las facturas'
));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.invoices WHERE household_id = tests.get('a_household_id')),
  4, 'la purga de P no tocó las facturas de A'
));

-- ---------------------------------------------------------------------------
-- 7. Move: pasivos, cuentas con facturas (cualquier estado) y con movimientos de facturas
-- ---------------------------------------------------------------------------
-- Un movimiento borrado con invoice_id en una cuenta sin facturas.
INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, invoice_id, invoice_leg, deleted_at)
VALUES (gen_random_uuid(), tests.get('a_household_id'), tests.get('a_profile_id'), 'income', now(), tests.get('a_account2_id'), 100, 'ARS', tests.get('a_invoice_id'), 'own', now());

SELECT tests.authenticate_as(tests.get('a_profile_id'));
SELECT tests.log(throws_ok(
  format($$SELECT public.preflight_move_accounts(ARRAY[%L]::uuid[], %L)$$, tests.get('a_payable_id'), tests.get('d_household_id')),
  '22023', 'Los pasivos de Facturación quedan en este hogar: mové solo la cuenta de cobro, sin facturas', 'move: un pasivo payable no se mueve'
));
SELECT tests.log(throws_ok(
  format($$SELECT public.preflight_move_accounts(ARRAY[%L]::uuid[], %L)$$, tests.get('a_account_id'), tests.get('d_household_id')),
  '22023', 'La cuenta tiene facturas (aunque estén anuladas o borradas): no se puede mover, dejala en este hogar', 'move: una cuenta con factura viva no se mueve'
));
SELECT tests.clear_authentication();

-- Anulada, la cuenta sigue bloqueada.
UPDATE public.invoices SET status = 'void' WHERE account_id = tests.get('a_account_id') AND status = 'issued';
SELECT tests.authenticate_as(tests.get('a_profile_id'));
SELECT tests.log(throws_ok(
  format($$SELECT public.preflight_move_accounts(ARRAY[%L]::uuid[], %L)$$, tests.get('a_account_id'), tests.get('d_household_id')),
  '22023', 'La cuenta tiene facturas (aunque estén anuladas o borradas): no se puede mover, dejala en este hogar', 'move: con la factura anulada la cuenta sigue bloqueada'
));
-- Con la factura borrada también.
SELECT tests.log(throws_ok(
  format($$SELECT public.preflight_move_accounts(ARRAY[%L]::uuid[], %L)$$, tests.get('a_account3_id'), tests.get('d_household_id')),
  '22023', 'La cuenta tiene facturas (aunque estén anuladas o borradas): no se puede mover, dejala en este hogar', 'move: con la factura borrada la cuenta sigue bloqueada'
));
-- Un movimiento borrado con invoice_id bloquea aunque la cuenta no tenga facturas.
SELECT tests.log(throws_ok(
  format($$SELECT public.preflight_move_accounts(ARRAY[%L]::uuid[], %L)$$, tests.get('a_account2_id'), tests.get('d_household_id')),
  '22023', 'La cuenta tiene movimientos de facturas (aunque estén borrados): no se puede mover, dejala en este hogar', 'move: un movimiento borrado con invoice_id bloquea'
));
-- Control positivo: una cuenta sin nada de facturación se puede mover.
SELECT tests.log(lives_ok(
  format($$SELECT public.preflight_move_accounts(ARRAY[%L]::uuid[], %L)$$, tests.get('a_private_account_id'), tests.get('d_household_id')),
  'move: una cuenta sin facturas ni movimientos de facturas se puede mover'
));
SELECT tests.clear_authentication();

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
