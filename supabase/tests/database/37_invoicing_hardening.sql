-- #067 [E7-2b] ronda 2 — Facturación: triggers de endurecimiento
-- (`20261204090000_invoicing_hardening.sql`): `perze_uuid_v5`, `invoices_collected_guard` (D1),
-- `accounts_payable_id_guard` (D2, con I01) y `transactions_invoice_immutable` extendido (D3).
--
-- Se corre con `supabase db query --linked -f` (no `supabase test db`: sin Docker), DESPUÉS de aplicar
-- `20261203090000_invoicing.sql` y `20261204090000_invoicing_hardening.sql`, y lo corre Marco: pega contra la
-- única base. Todo corre dentro de una transacción que se revierte al final. Los INSERT/UPDATE de
-- fixtures van como superusuario: lo que se prueba son los triggers, no la RLS (eso es de 36).
--
-- Cada `throws_ok` verifica el SQLSTATE Y el mensaje exacto del trigger: así un CHECK u otro trigger que
-- rechace por su cuenta no da verde en silencio (I03).
BEGIN;
SELECT tests.reset_log();
SELECT tests.log(plan(49));

SELECT tests.clear_authentication();
SELECT tests.setup_household('a', 'hardening-household-a');
SELECT tests.setup_household('b', 'hardening-household-b');

-- Fixtures de A: dos cuentas de cobro, tag, socio y una factura COBRADA con dos patas vivas.
SELECT tests.stash('a_account_id', gen_random_uuid());
SELECT tests.stash('a_account2_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by) VALUES
  (tests.get('a_account_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'Cobro A', 'checking', 'ARS', tests.get('a_profile_id')),
  (tests.get('a_account2_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'Cobro A2', 'checking', 'ARS', tests.get('a_profile_id'));
SELECT tests.stash('a_tag_id', gen_random_uuid());
INSERT INTO public.tags (id, household_id, name) VALUES (tests.get('a_tag_id'), tests.get('a_household_id'), 'Cliente A');
SELECT tests.stash('a_partner_id', gen_random_uuid());
INSERT INTO public.invoice_partners (id, household_id, name, created_by)
VALUES (tests.get('a_partner_id'), tests.get('a_household_id'), 'Socio A', tests.get('a_profile_id'));
SELECT tests.stash('b_partner_id', gen_random_uuid());
INSERT INTO public.invoice_partners (id, household_id, name, created_by)
VALUES (tests.get('b_partner_id'), tests.get('b_household_id'), 'Socio B', tests.get('b_profile_id'));

SELECT tests.stash('a_invoice_id', gen_random_uuid());
INSERT INTO public.invoices (id, household_id, status, number, issued_on, account_id, currency_code, net_amount, tax_rate_bps, tax_amount, total_amount, partner_id, partner_share_bps, partner_amount, client_tag_id, collected_at, created_by)
VALUES (tests.get('a_invoice_id'), tests.get('a_household_id'), 'collected', 'H-1', '2026-12-01', tests.get('a_account_id'), 'ARS', 10000, 2200, 2200, 12200, tests.get('a_partner_id'), 5000, 5000, tests.get('a_tag_id'), '2026-12-01T12:00:00Z', tests.get('a_profile_id'));
SELECT tests.stash('a_leg_own_id', gen_random_uuid());
SELECT tests.stash('a_leg_tax_id', gen_random_uuid());
INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, invoice_id, invoice_leg) VALUES
  (tests.get('a_leg_own_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'income', '2026-12-01T12:00:00Z', tests.get('a_account_id'), 5000, 'ARS', tests.get('a_invoice_id'), 'own'),
  (tests.get('a_leg_tax_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'income', '2026-12-01T12:00:00Z', tests.get('a_account_id'), 2200, 'ARS', tests.get('a_invoice_id'), 'tax');

-- ---------------------------------------------------------------------------
-- 1. perze_uuid_v5: mismos valores que el cliente (`liability-accounts.test.ts`)
-- ---------------------------------------------------------------------------
SELECT tests.log(is(
  public.perze_uuid_v5('invoice-tax:hh-1:UYU'),
  'e996c084-a15c-5d2a-992d-8956b94a8aa9'::uuid, 'perze_uuid_v5: pasivo de impuestos = el v5 del cliente'
));
SELECT tests.log(is(
  public.perze_uuid_v5('invoice-partner:p-1:UYU'),
  '0fb30388-666d-524f-8228-f4f2552c49c1'::uuid, 'perze_uuid_v5: pasivo de socio = el v5 del cliente'
));

-- ---------------------------------------------------------------------------
-- 2. D2 — cuentas payable con id determinista (INSERT y UPDATE) e I01
-- ---------------------------------------------------------------------------
SELECT tests.log(lives_ok(
  format($$INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by)
    VALUES (public.perze_uuid_v5('invoice-tax:' || %L || ':ARS'), %L, %L, 'Impuesto', 'payable', 'ARS', %L)$$,
    tests.get('a_household_id'), tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_profile_id')),
  'D2: payable con el id v5 del pasivo de impuestos del hogar'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by)
    VALUES (gen_random_uuid(), %L, %L, 'Impuesto', 'payable', 'ARS', %L)$$,
    tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_profile_id')),
  '23514', 'Un pasivo de Facturación tiene que usar el id determinista de su hogar o de un socio del hogar', 'D2: payable con un id arbitrario rechazado'
));
SELECT tests.log(lives_ok(
  format($$INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by)
    VALUES (public.perze_uuid_v5('invoice-partner:' || %L || ':ARS'), %L, %L, 'Socio A', 'payable', 'ARS', %L)$$,
    tests.get('a_partner_id'), tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_profile_id')),
  'D2: payable con el id v5 de un socio del hogar'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by)
    VALUES (public.perze_uuid_v5('invoice-partner:' || %L || ':ARS'), %L, %L, 'Socio B', 'payable', 'ARS', %L)$$,
    tests.get('b_partner_id'), tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_profile_id')),
  '23514', 'Un pasivo de Facturación tiene que usar el id determinista de su hogar o de un socio del hogar', 'D2: el id v5 de un socio de OTRO hogar rechazado'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by)
    VALUES (public.perze_uuid_v5('invoice-tax:' || %L || ':ARS'), %L, %L, 'Impuesto', 'payable', 'USD', %L)$$,
    tests.get('b_household_id'), tests.get('b_household_id'), tests.get('b_profile_id'), tests.get('b_profile_id')),
  '23514', 'Un pasivo de Facturación tiene que usar el id determinista de su hogar o de un socio del hogar', 'D2: el id v5 de impuestos con otra moneda que la de la fila rechazado'
));
SELECT tests.stash('a_plain_acc_id', gen_random_uuid());
SELECT tests.log(lives_ok(
  format($$INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by)
    VALUES (%L, %L, %L, 'Común', 'savings', 'ARS', %L)$$,
    tests.get('a_plain_acc_id'), tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_profile_id')),
  'D2: una cuenta que no es payable conserva su id libre (v4/v7)'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by)
    VALUES (public.perze_uuid_v5('invoice-tax:' || %L || ':ARS'), %L, %L, 'Impuesto de A en B', 'payable', 'ARS', %L)$$,
    tests.get('a_household_id'), tests.get('b_household_id'), tests.get('b_profile_id'), tests.get('b_profile_id')),
  '23514', 'Un pasivo de Facturación tiene que usar el id determinista de su hogar o de un socio del hogar', 'D2: el id v5 de impuestos de A no vale para una fila de B'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, created_by)
    VALUES (public.perze_uuid_v5('cualquier-cosa'), %L, %L, 'Ocupa un v5', 'checking', 'ARS', %L)$$,
    tests.get('a_household_id'), tests.get('a_profile_id'), tests.get('a_profile_id')),
  '23514', 'Los ids UUID v5 están reservados a los pasivos de Facturación', 'I01: una cuenta que no es payable no puede tener un id v5 (INSERT)'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.accounts SET id = public.perze_uuid_v5('otro') WHERE id = %L$$, tests.get('a_plain_acc_id')),
  '23514', 'Los ids UUID v5 están reservados a los pasivos de Facturación', 'I01: tampoco cambiando el id de una cuenta común a un v5 (UPDATE)'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.accounts SET kind = 'checking' WHERE id = %L$$, public.perze_uuid_v5('invoice-tax:' || tests.get('a_household_id')::text || ':ARS')),
  '23514', 'Un pasivo de Facturación no deja de ser pasivo', 'D2: un payable no deja de serlo (UPDATE de kind)'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.accounts SET currency_code = 'USD' WHERE id = %L$$, public.perze_uuid_v5('invoice-tax:' || tests.get('a_household_id')::text || ':ARS')),
  '23514', 'Un pasivo de Facturación tiene que usar el id determinista de su hogar o de un socio del hogar', 'D2: cambiar la moneda de un payable desalinea su id: rechazado (UPDATE)'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.accounts SET kind = 'payable' WHERE id = %L$$, tests.get('a_account2_id')),
  '23514', 'Un pasivo de Facturación tiene que usar el id determinista de su hogar o de un socio del hogar', 'D2: una cuenta común no pasa a payable con un id que no es v5 válido (UPDATE de kind)'
));
SELECT tests.log(lives_ok(
  format($$UPDATE public.accounts SET kind = kind, id = id, currency_code = currency_code, household_id = household_id, name = 'Impuesto renombrado' WHERE id = %L$$, public.perze_uuid_v5('invoice-tax:' || tests.get('a_household_id')::text || ':ARS')),
  'D2: patch de fila completa de un payable sin cambios de kind/id/moneda/hogar: permitido'
));
SELECT tests.log(lives_ok(
  format($$UPDATE public.accounts SET kind = kind, id = id, currency_code = currency_code, household_id = household_id, name = 'Común renombrada' WHERE id = %L$$, tests.get('a_plain_acc_id')),
  'D2: patch de fila completa de una cuenta común: permitido'
));

-- ---------------------------------------------------------------------------
-- 3. D1 — factura cobrada con patas vivas
-- ---------------------------------------------------------------------------
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET status = 'issued', collected_at = NULL WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'La factura tiene patas de cobro vivas: deshacé el cobro (borrá las patas) antes de cambiar su estado o borrarla', 'D1: collected -> issued con patas vivas rechazado'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET status = 'void', collected_at = NULL WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'La factura tiene patas de cobro vivas: deshacé el cobro (borrá las patas) antes de cambiar su estado o borrarla', 'D1: collected -> void con patas vivas rechazado'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET deleted_at = now() WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'La factura tiene patas de cobro vivas: deshacé el cobro (borrá las patas) antes de cambiar su estado o borrarla', 'D1: una factura con patas vivas no se soft-deletea'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET net_amount = 20000, total_amount = 22200 WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia el neto'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET tax_amount = 2201, total_amount = 12201 WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia el impuesto'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET total_amount = 12201 WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia el total'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET partner_amount = 4000 WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia el monto del socio'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET partner_id = NULL, partner_share_bps = NULL, partner_amount = 0 WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia el socio'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET partner_share_bps = 4000 WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia el porcentaje del socio'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET account_id = %L WHERE id = %L$$, tests.get('a_account2_id'), tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia la cuenta de cobro'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET currency_code = 'USD' WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia la moneda'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET tax_rate_bps = 1000 WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia la tasa'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET tax_overridden = true WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia tax_overridden'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET issued_on = '2026-11-30' WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia la fecha de emisión'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.invoices SET collected_at = '2026-12-02T12:00:00Z' WHERE id = %L$$, tests.get('a_invoice_id')),
  '23514', 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero', 'D1: cobrada, no cambia collected_at'
));
SELECT tests.log(lives_ok(
  format($$UPDATE public.invoices SET number = 'H-1b', note = 'editable' WHERE id = %L$$, tests.get('a_invoice_id')),
  'D1: cobrada, número y nota sí se editan'
));
SELECT tests.log(lives_ok(
  format($$UPDATE public.invoices SET net_amount = net_amount, tax_rate_bps = tax_rate_bps, tax_amount = tax_amount, tax_overridden = tax_overridden, total_amount = total_amount, partner_id = partner_id, partner_share_bps = partner_share_bps, partner_amount = partner_amount, account_id = account_id, currency_code = currency_code, issued_on = issued_on, collected_at = collected_at, status = status, deleted_at = deleted_at, note = 'fila completa', client_rev = client_rev + 1 WHERE id = %L$$, tests.get('a_invoice_id')),
  'D1: patch de fila completa como el del cliente (columnas protegidas sin cambios): permitido'
));

-- Deshacer el cobro: primero las patas (soft delete), después la factura.
UPDATE public.transactions SET deleted_at = now() WHERE invoice_id = tests.get('a_invoice_id');
SELECT tests.log(lives_ok(
  format($$UPDATE public.invoices SET status = 'issued', collected_at = NULL WHERE id = %L$$, tests.get('a_invoice_id')),
  'D1: sin patas vivas, collected -> issued permitido (deshacer el cobro)'
));
SELECT tests.log(is(
  (SELECT status FROM public.invoices WHERE id = tests.get('a_invoice_id')),
  'issued', 'D1: la factura quedó emitida'
));
SELECT tests.log(lives_ok(
  format($$UPDATE public.invoices SET number = 'H-1c' WHERE id = %L$$, tests.get('a_invoice_id')),
  'D1: una factura emitida se edita con normalidad'
));

-- ---------------------------------------------------------------------------
-- 4. D3 — patas de factura inmutables
-- ---------------------------------------------------------------------------
SELECT tests.stash('a_leg_id', gen_random_uuid());
INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code, invoice_id, invoice_leg)
VALUES (tests.get('a_leg_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'income', '2026-12-02T12:00:00Z', tests.get('a_account_id'), 5000, 'ARS', tests.get('a_invoice_id'), 'own');

SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET amount = 5001 WHERE id = %L$$, tests.get('a_leg_id')),
  '23514', 'Una pata de factura no cambia monto, cuentas, tipo, moneda, estado ni fecha: deshacé el cobro y volvé a cobrar', 'D3: una pata no cambia el monto'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET account_id = %L WHERE id = %L$$, tests.get('a_account2_id'), tests.get('a_leg_id')),
  '23514', 'Una pata de factura no cambia monto, cuentas, tipo, moneda, estado ni fecha: deshacé el cobro y volvé a cobrar', 'D3: una pata no cambia la cuenta'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET counter_account_id = %L WHERE id = %L$$, tests.get('a_account2_id'), tests.get('a_leg_id')),
  '23514', 'Una pata de factura no cambia monto, cuentas, tipo, moneda, estado ni fecha: deshacé el cobro y volvé a cobrar', 'D3: una pata no cambia la contracuenta'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET kind = 'expense' WHERE id = %L$$, tests.get('a_leg_id')),
  '23514', 'Una pata de factura no cambia monto, cuentas, tipo, moneda, estado ni fecha: deshacé el cobro y volvé a cobrar', 'D3: una pata no cambia el tipo'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET currency_code = 'USD' WHERE id = %L$$, tests.get('a_leg_id')),
  '23514', 'Una pata de factura no cambia monto, cuentas, tipo, moneda, estado ni fecha: deshacé el cobro y volvé a cobrar', 'D3: una pata no cambia la moneda'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET counter_amount = 100 WHERE id = %L$$, tests.get('a_leg_id')),
  '23514', 'Una pata de factura no cambia monto, cuentas, tipo, moneda, estado ni fecha: deshacé el cobro y volvé a cobrar', 'D3: una pata no cambia el monto de la contracuenta'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET counter_currency_code = 'USD' WHERE id = %L$$, tests.get('a_leg_id')),
  '23514', 'Una pata de factura no cambia monto, cuentas, tipo, moneda, estado ni fecha: deshacé el cobro y volvé a cobrar', 'D3: una pata no cambia la moneda de la contracuenta'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET counter_fx_rate = 1.5 WHERE id = %L$$, tests.get('a_leg_id')),
  '23514', 'Una pata de factura no cambia monto, cuentas, tipo, moneda, estado ni fecha: deshacé el cobro y volvé a cobrar', 'D3: una pata no cambia el rate de la contracuenta'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET status = 'void' WHERE id = %L$$, tests.get('a_leg_id')),
  '23514', 'Una pata de factura no cambia monto, cuentas, tipo, moneda, estado ni fecha: deshacé el cobro y volvé a cobrar', 'D3: una pata no se anula (I02: dejaría de mover saldo)'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.transactions SET occurred_at = '2026-12-03T12:00:00Z' WHERE id = %L$$, tests.get('a_leg_id')),
  '23514', 'Una pata de factura no cambia monto, cuentas, tipo, moneda, estado ni fecha: deshacé el cobro y volvé a cobrar', 'D3: una pata no cambia la fecha'
));
SELECT tests.log(lives_ok(
  format($$UPDATE public.transactions SET note = 'editable' WHERE id = %L$$, tests.get('a_leg_id')),
  'D3: el resto de las columnas (nota) sigue editable'
));
SELECT tests.log(lives_ok(
  format($$UPDATE public.transactions SET amount = amount, account_id = account_id, counter_account_id = counter_account_id, kind = kind, currency_code = currency_code, counter_amount = counter_amount, counter_currency_code = counter_currency_code, counter_fx_rate = counter_fx_rate, status = status, occurred_at = occurred_at, fx_rate = fx_rate, amount_base = amount_base, deleted_at = now() WHERE id = %L$$, tests.get('a_leg_id')),
  'D3: soft delete con patch de fila completa (como el cliente): permitido'
));

-- Control: un movimiento SIN factura cambia de monto con normalidad.
SELECT tests.stash('a_plain_tx_id', gen_random_uuid());
INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code)
VALUES (tests.get('a_plain_tx_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'income', now(), tests.get('a_account_id'), 700, 'ARS');
SELECT tests.log(lives_ok(
  format($$UPDATE public.transactions SET amount = 800, status = 'void' WHERE id = %L$$, tests.get('a_plain_tx_id')),
  'D3: un movimiento sin factura no se ve afectado'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
