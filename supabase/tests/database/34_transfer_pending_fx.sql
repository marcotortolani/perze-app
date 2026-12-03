-- #020 — una transferencia entre monedas sin cotización no acredita 1:1.
--
-- `recompute_account_balance()` (trigger de saldo) y
-- `summary_account_balances()` (resumen por mail) tienen que dar lo mismo que
-- `computeTransactionEffects()`: cruce de monedas con `counter_amount` NULL =
-- el destino suma 0; con `counter_amount`, ese valor; misma moneda, 1:1.
BEGIN;
SELECT tests.reset_log();
SELECT tests.log(plan(7));

SELECT tests.clear_authentication();
SELECT tests.setup_household('a', 'tp-household-a');

SELECT tests.stash('uyu_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES (tests.get('uyu_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'Pesos', 'checking', 'UYU', 100000, tests.get('a_profile_id'));

SELECT tests.stash('uyu2_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES (tests.get('uyu2_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'Pesos 2', 'savings', 'UYU', 0, tests.get('a_profile_id'));

SELECT tests.stash('usd_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES (tests.get('usd_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'Dólares', 'savings', 'USD', 0, tests.get('a_profile_id'));

-- UYU 7,00 -> cuenta USD sin cotización: `counter_amount` NULL.
SELECT tests.stash('tx_id', gen_random_uuid());
INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, counter_account_id, amount, counter_amount, currency_code, fx_rate, fx_source, amount_base)
VALUES (tests.get('tx_id'), tests.get('a_household_id'), tests.get('a_profile_id'), 'transfer', '2026-07-07T12:00:00Z', tests.get('uyu_id'), tests.get('usd_id'), 700, NULL, 'UYU', 1, 'identity', 700);

SELECT tests.log(is(
  (SELECT current_balance FROM public.accounts WHERE id = tests.get('usd_id')),
  0::bigint,
  'cruce de monedas sin counter_amount: el destino suma 0, nunca amount'
));

SELECT tests.log(is(
  (SELECT current_balance FROM public.accounts WHERE id = tests.get('uyu_id')),
  99300::bigint,
  'la pata origen resta igual'
));

SELECT tests.log(is(
  (SELECT closing FROM public.summary_account_balances(tests.get('a_household_id'), tests.get('a_profile_id'), '2026-07-01T00:00:00Z', '2026-08-01T00:00:00Z') WHERE name = 'Dólares'),
  '0',
  'el resumen por mail también deja el destino en 0'
));

-- Recálculo de la migración: un saldo viejo (1:1) en una cuenta destino se
-- corrige con el mismo SELECT que ejecuta `20260824090000_*.sql` al final.
UPDATE public.accounts SET current_balance = 700 WHERE id = tests.get('usd_id');
SELECT public.recompute_account_balance(t.counter_account_id)
FROM (
  SELECT DISTINCT tx.counter_account_id
  FROM public.transactions tx
  JOIN public.accounts ca ON ca.id = tx.counter_account_id
  WHERE tx.kind = 'transfer' AND tx.counter_amount IS NULL
    AND tx.deleted_at IS NULL AND tx.status NOT IN ('void', 'scheduled')
    AND COALESCE(tx.counter_currency_code, ca.currency_code) IS DISTINCT FROM tx.currency_code
) t;

SELECT tests.log(is(
  (SELECT current_balance FROM public.accounts WHERE id = tests.get('usd_id')),
  0::bigint,
  'el recálculo de la migración corrige un saldo destino que venía con el 1:1'
));

-- Se resuelve la cotización: el destino recibe lo convertido.
UPDATE public.transactions SET counter_amount = 17, counter_currency_code = 'USD' WHERE id = tests.get('tx_id');

SELECT tests.log(is(
  (SELECT current_balance FROM public.accounts WHERE id = tests.get('usd_id')),
  17::bigint,
  'con counter_amount resuelto el destino suma ese valor'
));

SELECT tests.log(is(
  (SELECT closing FROM public.summary_account_balances(tests.get('a_household_id'), tests.get('a_profile_id'), '2026-07-01T00:00:00Z', '2026-08-01T00:00:00Z') WHERE name = 'Dólares'),
  '17',
  'el resumen por mail coincide una vez resuelta'
));

-- Misma moneda con counter_amount NULL: sigue 1:1.
INSERT INTO public.transactions (id, household_id, created_by, kind, occurred_at, account_id, counter_account_id, amount, counter_amount, currency_code, fx_rate, fx_source, amount_base)
VALUES (gen_random_uuid(), tests.get('a_household_id'), tests.get('a_profile_id'), 'transfer', '2026-07-08T12:00:00Z', tests.get('uyu_id'), tests.get('uyu2_id'), 500, NULL, 'UYU', 1, 'identity', 500);

SELECT tests.log(is(
  (SELECT current_balance FROM public.accounts WHERE id = tests.get('uyu2_id')),
  500::bigint,
  'misma moneda sin counter_amount: sigue acreditando 1:1'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
