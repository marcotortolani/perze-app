-- #018a — `fx_overrides.scope` + `public.fx_override_rate` (regla única de desempate)
-- y su uso en `materialize_recurring_transactions()`
-- (`20261202090000_fx_overrides_scope_tiebreak.sql`).
--
-- Los casos F01..F09 replican los de `src/lib/fx/__fixtures__/override-resolution-cases.ts`
-- (mismos datos y resultado esperado): el cliente los reusa en sus tests.
-- Se corre con `supabase db query --linked -f` (no `supabase test db`: sin Docker).
-- Con `materialize_recurring_transactions()` corre sobre todos los hogares de la
-- base dentro de la transacción; el ROLLBACK final lo deshace.
BEGIN;
SELECT tests.reset_log();
SELECT tests.log(plan(39));

SELECT tests.clear_authentication();
SELECT tests.setup_household('f', 'fxscope-household-f');
SELECT tests.setup_household('g', 'fxscope-household-g');

-- ---------------------------------------------------------------------------
-- 1. Columna y CHECKs.
-- ---------------------------------------------------------------------------
SELECT tests.stash('f_probe_id', gen_random_uuid());
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, created_by)
VALUES (tests.get('f_probe_id'), tests.get('f_household_id'), 'USD', 'UYU', 40, '2026-11-20', tests.get('f_profile_id'));

SELECT tests.log(is(
  (SELECT scope FROM public.fx_overrides WHERE id = tests.get('f_probe_id')),
  'all',
  'scope: default all'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, created_by)
    VALUES (gen_random_uuid(), %L, 'USD', 'UYU', 40, '2026-11-20', '2026-11-20', 'wallet', %L)$$,
    tests.get('f_household_id'), tests.get('f_profile_id')),
  '23514', NULL, 'scope: el CHECK rechaza un valor fuera de all/credit_card'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, scope, created_by)
    VALUES (gen_random_uuid(), %L, 'USD', 'UYU', 40, '2026-11-20', 'credit_card', %L)$$,
    tests.get('f_household_id'), tests.get('f_profile_id')),
  '23514', NULL, 'credit_card con valid_to NULL: rechazada (es siempre de un día)'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, created_by)
    VALUES (gen_random_uuid(), %L, 'USD', 'UYU', 0, '2026-11-20', %L)$$,
    tests.get('f_household_id'), tests.get('f_profile_id')),
  '23514', NULL, 'rate = 0 en un insert nuevo: rechazado por fx_overrides_rate_positive'
));

SELECT tests.log(throws_ok(
  format($$INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, created_by)
    VALUES (gen_random_uuid(), %L, 'USD', 'UYU', 0.000000000001, '2026-11-20', %L)$$,
    tests.get('f_household_id'), tests.get('f_profile_id')),
  '23514', NULL, 'rango: rate = 1e-12 rechazado (su inversa desbordaría numeric(24,12))'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, created_by)
    VALUES (gen_random_uuid(), %L, 'USD', 'UYU', 2000000000, '2026-11-20', %L)$$,
    tests.get('f_household_id'), tests.get('f_profile_id')),
  '23514', NULL, 'rango: rate > 1e9 rechazado'
));

-- created_at lo manda el cliente: el trigger lo acota a now() (un reloj adelantado no gana siempre).
SELECT tests.stash('f_future_id', gen_random_uuid());
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, created_by, created_at)
VALUES (tests.get('f_future_id'), tests.get('f_household_id'), 'USD', 'UYU', 40, '2026-11-20', tests.get('f_profile_id'), now() + interval '1 day');
SELECT tests.log(ok(
  (SELECT created_at <= now() FROM public.fx_overrides WHERE id = tests.get('f_future_id')),
  'created_at: un valor en el futuro se acota a now()'
));
SELECT tests.stash('f_past_id', gen_random_uuid());
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, created_by, created_at)
VALUES (tests.get('f_past_id'), tests.get('f_household_id'), 'USD', 'UYU', 40, '2026-11-20', tests.get('f_profile_id'), '2026-11-20T10:00:00Z');
SELECT tests.log(is(
  (SELECT created_at FROM public.fx_overrides WHERE id = tests.get('f_past_id')),
  '2026-11-20T10:00:00Z'::timestamptz,
  'created_at: un valor pasado se respeta'
));
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');

-- ---------------------------------------------------------------------------
-- 2. Regla de desempate (F01..F09).
-- ---------------------------------------------------------------------------
-- F01: two 'all' with the same valid_from: the greater created_at wins
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, reason, created_by, created_at) VALUES
  ('00000000-0000-4000-8000-000000000001', tests.get('f_household_id'), 'USD', 'UYU', 41.000000000000, '2026-11-20', NULL, 'all', 'fixture F01', tests.get('f_profile_id'), '2026-11-20T10:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000002', tests.get('f_household_id'), 'USD', 'UYU', 42.000000000000, '2026-11-20', NULL, 'all', 'fixture F01', tests.get('f_profile_id'), '2026-11-20T10:05:00.000Z');
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'all'),
  '42.000000000000',
  'F01.1: all USD->UYU 2026-11-20 -> 42.000000000000'
));

-- F02: same valid_from and created_at: the greater id wins
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, reason, created_by, created_at) VALUES
  ('00000000-0000-4000-8000-000000000001', tests.get('f_household_id'), 'USD', 'UYU', 41.000000000000, '2026-11-20', NULL, 'all', 'fixture F02', tests.get('f_profile_id'), '2026-11-20T10:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000002', tests.get('f_household_id'), 'USD', 'UYU', 42.000000000000, '2026-11-20', NULL, 'all', 'fixture F02', tests.get('f_profile_id'), '2026-11-20T10:00:00.000Z');
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'all'),
  '42.000000000000',
  'F02.1: all USD->UYU 2026-11-20 -> 42.000000000000'
));

-- F03: stored in the opposite direction: returns 1 / rate
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, reason, created_by, created_at) VALUES
  ('00000000-0000-4000-8000-000000000001', tests.get('f_household_id'), 'UYU', 'USD', 0.025000000000, '2026-11-20', NULL, 'all', 'fixture F03', tests.get('f_profile_id'), '2026-11-20T10:00:00.000Z');
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'all'),
  '40.000000000000',
  'F03.1: all USD->UYU 2026-11-20 -> 40.000000000000'
));

-- F04: a voided row (valid_to < valid_from) is never in force
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, reason, created_by, created_at) VALUES
  ('00000000-0000-4000-8000-000000000001', tests.get('f_household_id'), 'USD', 'UYU', 42.000000000000, '2026-11-20', '2026-11-19', 'credit_card', 'fixture F04', tests.get('f_profile_id'), '2026-11-20T10:00:00.000Z');
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'credit_card'),
  NULL::text,
  'F04.1: credit_card USD->UYU 2026-11-20 -> sin override'
));
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'all'),
  NULL::text,
  'F04.2: all USD->UYU 2026-11-20 -> sin override'
));

-- F05: card scope beats a NEWER 'all' when asked with card scope; ignored when asked with 'all'
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, reason, created_by, created_at) VALUES
  ('00000000-0000-4000-8000-000000000001', tests.get('f_household_id'), 'USD', 'UYU', 42.000000000000, '2026-11-20', '2026-11-20', 'credit_card', 'fixture F05', tests.get('f_profile_id'), '2026-11-20T10:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000002', tests.get('f_household_id'), 'USD', 'UYU', 41.500000000000, '2026-11-20', NULL, 'all', 'fixture F05', tests.get('f_profile_id'), '2026-11-20T11:00:00.000Z');
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'credit_card'),
  '42.000000000000',
  'F05.1: credit_card USD->UYU 2026-11-20 -> 42.000000000000'
));
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'all'),
  '41.500000000000',
  'F05.2: all USD->UYU 2026-11-20 -> 41.500000000000'
));

-- F06: a card override of D+1 does not apply on D
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, reason, created_by, created_at) VALUES
  ('00000000-0000-4000-8000-000000000001', tests.get('f_household_id'), 'USD', 'UYU', 42.000000000000, '2026-11-21', '2026-11-21', 'credit_card', 'fixture F06', tests.get('f_profile_id'), '2026-11-20T10:00:00.000Z');
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'credit_card'),
  NULL::text,
  'F06.1: credit_card USD->UYU 2026-11-20 -> sin override'
));
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-21', 'credit_card'),
  '42.000000000000',
  'F06.2: credit_card USD->UYU 2026-11-21 -> 42.000000000000'
));

-- F07: card overrides in opposite directions: the last one wins (inverse of its rate)
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, reason, created_by, created_at) VALUES
  ('00000000-0000-4000-8000-000000000001', tests.get('f_household_id'), 'USD', 'UYU', 42.000000000000, '2026-11-20', '2026-11-20', 'credit_card', 'fixture F07', tests.get('f_profile_id'), '2026-11-20T10:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000002', tests.get('f_household_id'), 'UYU', 'USD', 0.023500000000, '2026-11-20', '2026-11-20', 'credit_card', 'fixture F07', tests.get('f_profile_id'), '2026-11-20T10:30:00.000Z');
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'credit_card'),
  '42.553191489362',
  'F07.1: credit_card USD->UYU 2026-11-20 -> 42.553191489362'
));

-- F08: voiding the last card override: the previous card one rules again
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, reason, created_by, created_at) VALUES
  ('00000000-0000-4000-8000-000000000001', tests.get('f_household_id'), 'USD', 'UYU', 42.000000000000, '2026-11-20', '2026-11-20', 'credit_card', 'fixture F08', tests.get('f_profile_id'), '2026-11-20T10:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000002', tests.get('f_household_id'), 'USD', 'UYU', 43.000000000000, '2026-11-20', '2026-11-19', 'credit_card', 'fixture F08', tests.get('f_profile_id'), '2026-11-20T10:30:00.000Z'),
  ('00000000-0000-4000-8000-000000000003', tests.get('f_household_id'), 'USD', 'UYU', 41.000000000000, '2026-11-01', NULL, 'all', 'fixture F08', tests.get('f_profile_id'), '2026-11-01T09:00:00.000Z');
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'credit_card'),
  '42.000000000000',
  'F08.1: credit_card USD->UYU 2026-11-20 -> 42.000000000000'
));
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'all'),
  '41.000000000000',
  'F08.2: all USD->UYU 2026-11-20 -> 41.000000000000'
));

-- F08b: with every card override voided, the general one rules
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, reason, created_by, created_at) VALUES
  ('00000000-0000-4000-8000-000000000001', tests.get('f_household_id'), 'USD', 'UYU', 42.000000000000, '2026-11-20', '2026-11-19', 'credit_card', 'fixture F08b', tests.get('f_profile_id'), '2026-11-20T10:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000002', tests.get('f_household_id'), 'USD', 'UYU', 43.000000000000, '2026-11-20', '2026-11-19', 'credit_card', 'fixture F08b', tests.get('f_profile_id'), '2026-11-20T10:30:00.000Z'),
  ('00000000-0000-4000-8000-000000000003', tests.get('f_household_id'), 'USD', 'UYU', 41.000000000000, '2026-11-01', NULL, 'all', 'fixture F08b', tests.get('f_profile_id'), '2026-11-01T09:00:00.000Z');
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'credit_card'),
  '41.000000000000',
  'F08b.1: credit_card USD->UYU 2026-11-20 -> 41.000000000000'
));

-- F09 necesita insertar rate = 0 saltando el CHECK: se suelta DENTRO de la transacción
-- (el ROLLBACK lo restaura). Reproduce una fila vieja anterior al CHECK NOT VALID.
ALTER TABLE public.fx_overrides DROP CONSTRAINT fx_overrides_rate_positive;
ALTER TABLE public.fx_overrides DROP CONSTRAINT fx_overrides_rate_range;
-- F09: rate = 0 is ignored (older valid row wins; alone it resolves to nothing)
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, reason, created_by, created_at) VALUES
  ('00000000-0000-4000-8000-000000000001', tests.get('f_household_id'), 'USD', 'UYU', 41.000000000000, '2026-11-01', NULL, 'all', 'fixture F09', tests.get('f_profile_id'), '2026-11-01T09:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000002', tests.get('f_household_id'), 'USD', 'UYU', 0.000000000000, '2026-11-20', NULL, 'all', 'fixture F09', tests.get('f_profile_id'), '2026-11-20T10:00:00.000Z');
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-11-20', 'all'),
  '41.000000000000',
  'F09.1: all USD->UYU 2026-11-20 -> 41.000000000000'
));
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'UYU', '2026-10-15', 'all'),
  NULL::text,
  'F09.2: all USD->UYU 2026-10-15 -> sin override'
));

(node:11289) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///Users/marco/Documents/workspace/business-hub/lab/worktrees/perze-app-ticket-18b/src/lib/fx/__fixtures__/override-resolution-cases.ts is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to /Users/marco/Documents/workspace/business-hub/lab/worktrees/perze-app-ticket-18b/package.json.
(Use `node --trace-warnings ...` to show where the warning was created)

-- ---------------------------------------------------------------------------
-- 3. Cron: `materialize_recurring_transactions()`.
-- ---------------------------------------------------------------------------
DELETE FROM public.fx_overrides WHERE household_id = tests.get('f_household_id');
DELETE FROM public.fx_rates WHERE (base = 'UYU' AND quote = 'USD') OR (base = 'USD' AND quote = 'ARS');

SELECT tests.stash('f_group_id', gen_random_uuid());
INSERT INTO public.account_groups (id, household_id, kind, name, credit_limit, limit_currency, statement_day, due_day, created_by)
VALUES (tests.get('f_group_id'), tests.get('f_household_id'), 'credit_card', 'Visa ejemplo', 2000000, 'USD', 5, 15, tests.get('f_profile_id'));

SELECT tests.stash('f_card_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, account_group_id, created_by)
VALUES (tests.get('f_card_id'), tests.get('f_household_id'), tests.get('f_profile_id'), 'Visa ejemplo USD', 'credit_card', 'USD', tests.get('f_group_id'), tests.get('f_profile_id'));

SELECT tests.stash('f_checking_id', gen_random_uuid());
INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
VALUES (tests.get('f_checking_id'), tests.get('f_household_id'), tests.get('f_profile_id'), 'Caja USD', 'checking', 'USD', 100000000, tests.get('f_profile_id'));

SELECT tests.stash('f_rule_card_id', gen_random_uuid());
INSERT INTO public.recurring_rules (id, household_id, name, kind, account_id, expected_amount, currency_code, frequency, anchor_date, day_of_month, auto_post, created_by)
VALUES (tests.get('f_rule_card_id'), tests.get('f_household_id'), 'Suscripción tarjeta', 'expense', tests.get('f_card_id'), 4000000, 'UYU',
  'monthly', current_date, extract(day FROM current_date)::int, true, tests.get('f_profile_id'));

SELECT tests.stash('f_rule_chk_id', gen_random_uuid());
INSERT INTO public.recurring_rules (id, household_id, name, kind, account_id, expected_amount, currency_code, frequency, anchor_date, day_of_month, auto_post, created_by)
VALUES (tests.get('f_rule_chk_id'), tests.get('f_household_id'), 'Suscripción caja', 'expense', tests.get('f_checking_id'), 4000000, 'UYU',
  'monthly', current_date, extract(day FROM current_date)::int, true, tests.get('f_profile_id'));

-- Regla que falla seguro: monto máximo de bigint en USD; al pasar a la base (ARS, x1000) `convert_minor`
-- desborda bigint (22003). Sin el bloque EXCEPTION esto abortaría toda la corrida.
-- El cron la omite con un WARNING y las demás reglas se materializan igual.
SELECT tests.stash('f_rule_bad_id', gen_random_uuid());
INSERT INTO public.recurring_rules (id, household_id, name, kind, account_id, expected_amount, currency_code, frequency, anchor_date, day_of_month, auto_post, created_by)
VALUES (tests.get('f_rule_bad_id'), tests.get('f_household_id'), 'Regla que falla', 'expense', tests.get('f_checking_id'), 9223372036854775807, 'USD',
  'monthly', current_date, extract(day FROM current_date)::int, true, tests.get('f_profile_id'));

-- General guardado en la dirección INVERSA a la que usa la regla (USD->UYU 50 => UYU->USD 0,02);
-- tasa de tarjeta del día USD->UYU 40 (=> 0,025); tasa general USD->ARS 1000 (cuenta -> base) y una
-- de tarjeta USD->ARS 1500 que la 2ª conversión NO debe usar; y una fila vieja con rate = 0
-- (el CHECK ya se soltó arriba) que no debe abortar la corrida.
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, created_by, created_at) VALUES
  (gen_random_uuid(), tests.get('f_household_id'), 'USD', 'UYU', 50,   current_date - 30, NULL,         'all',         tests.get('f_profile_id'), now() - interval '1 hour'),
  (gen_random_uuid(), tests.get('f_household_id'), 'USD', 'UYU', 40,   current_date,      current_date, 'credit_card', tests.get('f_profile_id'), now() - interval '30 minutes'),
  (gen_random_uuid(), tests.get('f_household_id'), 'USD', 'ARS', 1000, current_date - 30, NULL,         'all',         tests.get('f_profile_id'), now() - interval '1 hour'),
  (gen_random_uuid(), tests.get('f_household_id'), 'USD', 'ARS', 1500, current_date,      current_date, 'credit_card', tests.get('f_profile_id'), now() - interval '30 minutes'),
  (gen_random_uuid(), tests.get('f_household_id'), 'USD', 'UYU', 0,    current_date,      NULL,         'all',         tests.get('f_profile_id'), now()),
  -- fuera de rango (el CHECK ya se soltó): su inversa desbordaría numeric(24,12); la función lo ignora.
  (gen_random_uuid(), tests.get('f_household_id'), 'USD', 'UYU', 0.000000000001, current_date, NULL, 'all',        tests.get('f_profile_id'), now());

SELECT public.materialize_recurring_transactions();

SELECT tests.log(is(
  (SELECT count(*)::int FROM public.transactions WHERE recurring_id IN (tests.get('f_rule_card_id'), tests.get('f_rule_chk_id'))),
  2,
  'cron: overrides en rate = 0 y fuera de rango no abortan la corrida (las dos reglas buenas se materializan)'
));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.transactions WHERE recurring_id = tests.get('f_rule_bad_id')),
  0,
  'cron: la regla que falla se omite (sin movimientos) y no tira el batch'
));
SELECT tests.log(is(
  (SELECT original_rate FROM public.transactions WHERE recurring_id = tests.get('f_rule_card_id')),
  0.025::numeric(24, 12),
  'cron: cuenta credit_card USD usa la tasa de tarjeta del día (guardada USD->UYU, invertida)'
));
SELECT tests.log(is(
  (SELECT fx_rate FROM public.transactions WHERE recurring_id = tests.get('f_rule_card_id')),
  1000::numeric(24, 12),
  'cron: la 2ª conversión (cuenta -> base) del mismo movimiento NO usa la tasa de tarjeta'
));
SELECT tests.log(is(
  (SELECT original_rate FROM public.transactions WHERE recurring_id = tests.get('f_rule_chk_id')),
  0.02::numeric(24, 12),
  'cron: cuenta checking USD usa la general (guardada en inversa) y no la de tarjeta'
));

-- ---------------------------------------------------------------------------
-- 4. RLS.
-- ---------------------------------------------------------------------------
SELECT tests.authenticate_as(tests.get('g_profile_id'));

SELECT tests.log(is(
  (SELECT count(*)::int FROM public.fx_overrides WHERE household_id = tests.get('f_household_id')),
  0,
  'RLS: G no ve los overrides de F'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, created_by)
    VALUES (gen_random_uuid(), %L, 'USD', 'UYU', 40, '2026-11-20', '2026-11-20', 'credit_card', %L)$$,
    tests.get('f_household_id'), tests.get('g_profile_id')),
  '42501', NULL, 'RLS: G no puede insertar un override de tarjeta en F'
));
SELECT tests.log(throws_ok(
  format($$INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, created_by)
    VALUES (gen_random_uuid(), %L, 'USD', 'UYU', 40, '2026-11-20', %L)$$,
    tests.get('g_household_id'), tests.get('f_profile_id')),
  '42501', NULL, 'RLS: created_by ajeno falla'
));
SELECT tests.log(is(
  public.fx_override_rate(tests.get('f_household_id'), 'USD', 'ARS', current_date, 'credit_card'),
  NULL::text,
  'RLS: el RPC de G sobre el hogar F devuelve NULL'
));

SELECT tests.clear_authentication();

-- Policy de UPDATE: un viewer (sin `can_write`) no actualiza nada; un miembro con escritura sí.
SELECT tests.setup_user('v', 'fxscope-viewer@test.perze.local');
INSERT INTO public.household_members (household_id, profile_id, role, status, joined_at)
VALUES (tests.get('f_household_id'), tests.get('v_profile_id'), 'viewer', 'active', now());
SELECT tests.stash('f_pol_id', gen_random_uuid());
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, created_by)
VALUES (tests.get('f_pol_id'), tests.get('f_household_id'), 'USD', 'UYU', 41, '2026-11-26', '2026-11-26', 'credit_card', tests.get('f_profile_id'));

SELECT tests.authenticate_as(tests.get('v_profile_id'));
UPDATE public.fx_overrides SET valid_to = '2026-11-25' WHERE id = tests.get('f_pol_id');
SELECT tests.clear_authentication();
SELECT tests.log(is(
  (SELECT valid_to FROM public.fx_overrides WHERE id = tests.get('f_pol_id')),
  '2026-11-26'::date,
  'policy UPDATE: un viewer no puede anular un override'
));

SELECT tests.authenticate_as(tests.get('f_profile_id'));
UPDATE public.fx_overrides SET valid_to = '2026-11-25' WHERE id = tests.get('f_pol_id');
SELECT tests.clear_authentication();
SELECT tests.log(is(
  (SELECT valid_to FROM public.fx_overrides WHERE id = tests.get('f_pol_id')),
  '2026-11-25'::date,
  'policy UPDATE: un miembro con escritura sí puede anularlo'
));

-- ---------------------------------------------------------------------------
-- 5. Inmutabilidad (trigger extendido).
-- ---------------------------------------------------------------------------
SELECT tests.stash('f_imm_id', gen_random_uuid());
INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, valid_to, scope, created_by)
VALUES (tests.get('f_imm_id'), tests.get('f_household_id'), 'USD', 'UYU', 41, '2026-11-25', '2026-11-25', 'credit_card', tests.get('f_profile_id'));

SELECT tests.log(throws_ok(
  format($$UPDATE public.fx_overrides SET rate = 42 WHERE id = %L$$, tests.get('f_imm_id')),
  '23514', NULL, 'inmutable: rate'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.fx_overrides SET scope = 'all' WHERE id = %L$$, tests.get('f_imm_id')),
  '23514', NULL, 'inmutable: scope'
));
SELECT tests.log(throws_ok(
  format($$UPDATE public.fx_overrides SET created_at = now() WHERE id = %L$$, tests.get('f_imm_id')),
  '23514', NULL, 'inmutable: created_at'
));
SELECT tests.log(lives_ok(
  format($$UPDATE public.fx_overrides SET valid_to = '2026-11-24' WHERE id = %L$$, tests.get('f_imm_id')),
  'valid_to sigue editable (anular = valid_to < valid_from)'
));
SELECT tests.log(lives_ok(
  format($$UPDATE public.fx_overrides SET created_by = NULL WHERE id = %L$$, tests.get('f_imm_id')),
  'created_by sigue editable (anonimizar un miembro)'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
