-- #059 — `materialize_recurring_transactions()` respeta `household_fx_preferences`
-- al caer a `fx_rates` (`20261221090000_recurring_fx_preference.sql`).
--
-- Un hogar por caso, todos con base ARS, y dos reglas de USD 100 en cada uno:
--   - `_cap`: cuenta ARS, ejercita la 1ª conversión (regla → cuenta, `original_rate`).
--   - `_base`: cuenta USD, ejercita la 2ª conversión (cuenta → base, `fx_rate`).
-- El cron corre sobre todos los hogares de la base; el ROLLBACK final lo deshace.
BEGIN;
SELECT tests.reset_log();
SELECT tests.log(plan(15));

SELECT tests.clear_authentication();

CREATE TEMP TABLE fx_pref_cases (label text PRIMARY KEY, pair text, provider text, quote_kind text) ON COMMIT DROP;
INSERT INTO fx_pref_cases VALUES
  ('both',     'USD/ARS', 'dolarapi',   'blue'),
  ('kind',     'USD/ARS', NULL,         'mep'),
  ('provider', 'USD/ARS', 'bluelytics', NULL),
  ('missing',  'USD/ARS', 'dolarapi',   'ccl'),
  ('nulls',    'USD/ARS', NULL,         NULL),
  ('reverse',  'ARS/USD', 'dolarapi',   'blue'),
  ('override', 'USD/ARS', 'dolarapi',   'blue');

SELECT tests.setup_household(label, 'fxpref-household-' || label) FROM fx_pref_cases;

INSERT INTO public.household_fx_preferences (household_id, currency_pair, preferred_provider, preferred_quote_kind)
SELECT tests.get(label || '_household_id'), pair, provider, quote_kind FROM fx_pref_cases;

-- La fila más reciente es la oficial (1050): es la que elegía el orden de antes.
DELETE FROM public.fx_rates WHERE base = 'USD' AND quote = 'ARS';
INSERT INTO public.fx_rates (base, quote, as_of, provider, quote_kind, rate) VALUES
  ('USD', 'ARS', current_date,     'dolarapi',   'oficial', 1050),
  ('USD', 'ARS', current_date - 1, 'dolarapi',   'blue',    1200),
  ('USD', 'ARS', current_date - 2, 'dolarapi',   'blue',    1190),
  ('USD', 'ARS', current_date - 2, 'dolarapi',   'mep',     1150),
  ('USD', 'ARS', current_date - 2, 'bluelytics', 'blue',    1250),
  -- Posterior a la ocurrencia: nunca se usa, aunque sea la variante preferida.
  ('USD', 'ARS', current_date + 1, 'dolarapi',   'blue',    1300),
  ('USD', 'ARS', current_date + 1, 'dolarapi',   'ccl',     1400);

INSERT INTO public.fx_overrides (id, household_id, base_currency, quote_currency, rate, valid_from, created_by)
VALUES (gen_random_uuid(), tests.get('override_household_id'), 'USD', 'ARS', 999, current_date - 5, tests.get('override_profile_id'));

SELECT tests.stash(label || k, gen_random_uuid())
FROM fx_pref_cases, unnest(ARRAY['_cap_account', '_base_account', '_cap_rule', '_base_rule']) AS k;

INSERT INTO public.accounts (id, household_id, owner_id, name, kind, currency_code, opening_balance, created_by)
SELECT tests.get(label || k || '_account'), tests.get(label || '_household_id'), tests.get(label || '_profile_id'),
       'Caja ' || cur, 'checking', cur, 100000000, tests.get(label || '_profile_id')
FROM fx_pref_cases, (VALUES ('_cap', 'ARS'), ('_base', 'USD')) AS a (k, cur);

INSERT INTO public.recurring_rules (id, household_id, name, kind, account_id, expected_amount, currency_code, frequency, anchor_date, day_of_month, auto_post, created_by)
SELECT tests.get(label || k || '_rule'), tests.get(label || '_household_id'), 'Suscripción' || k, 'expense', tests.get(label || k || '_account'),
       10000, 'USD', 'monthly', current_date, extract(day FROM current_date)::int, true, tests.get(label || '_profile_id')
FROM fx_pref_cases, unnest(ARRAY['_cap', '_base']) AS k;

SELECT public.materialize_recurring_transactions();

CREATE FUNCTION pg_temp.rates(p_label text) RETURNS numeric[] LANGUAGE sql AS $$
  SELECT ARRAY[
    (SELECT original_rate FROM public.transactions WHERE recurring_id = tests.get(p_label || '_cap_rule')),
    (SELECT fx_rate FROM public.transactions WHERE recurring_id = tests.get(p_label || '_base_rule'))
  ]::numeric[]
$$;

SELECT tests.log(is((pg_temp.rates('both'))[1], 1200::numeric, '1ª conversión: toma la variante preferida (blue) aunque la oficial sea más reciente'));
SELECT tests.log(is((pg_temp.rates('both'))[2], 1200::numeric, '2ª conversión: toma la variante preferida (blue) aunque la oficial sea más reciente'));
SELECT tests.log(is(
  (SELECT ARRAY[amount, original_amount] FROM public.transactions WHERE recurring_id = tests.get('both_cap_rule')),
  ARRAY[12000000, 10000]::bigint[], '1ª conversión: el monto de la cuenta sale de la tasa preferida'
));
SELECT tests.log(is(
  (SELECT amount_base FROM public.transactions WHERE recurring_id = tests.get('both_base_rule')),
  12000000::bigint, '2ª conversión: amount_base sale de la tasa preferida'
));
SELECT tests.log(is(
  (SELECT fx_source FROM public.transactions WHERE recurring_id = tests.get('both_base_rule')),
  'api', '2ª conversión: fx_source sigue siendo api'
));
SELECT tests.log(is((pg_temp.rates('kind'))[1], 1150::numeric, '1ª conversión: preferencia solo por quote_kind'));
SELECT tests.log(is((pg_temp.rates('kind'))[2], 1150::numeric, '2ª conversión: preferencia solo por quote_kind'));
SELECT tests.log(is((pg_temp.rates('provider'))[1], 1250::numeric, '1ª conversión: preferencia solo por provider'));
SELECT tests.log(is((pg_temp.rates('provider'))[2], 1250::numeric, '2ª conversión: preferencia solo por provider'));
SELECT tests.log(is((pg_temp.rates('missing'))[1], 1050::numeric, '1ª conversión: sin filas de la variante preferida, la más reciente'));
SELECT tests.log(is((pg_temp.rates('missing'))[2], 1050::numeric, '2ª conversión: sin filas de la variante preferida, la más reciente'));
SELECT tests.log(is(pg_temp.rates('nulls'), ARRAY[1050, 1050]::numeric[], 'preferencia en NULL ("estándar"): la más reciente, como antes'));
SELECT tests.log(is(pg_temp.rates('reverse'), ARRAY[1050, 1050]::numeric[], 'la preferencia de otro par (ARS/USD) no afecta a USD/ARS'));
SELECT tests.log(is(pg_temp.rates('override'), ARRAY[999, 999]::numeric[], 'el override manual le sigue ganando a la preferencia'));
SELECT tests.log(is(
  (SELECT fx_source FROM public.transactions WHERE recurring_id = tests.get('override_base_rule')),
  'manual', 'con override, fx_source sigue siendo manual'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
