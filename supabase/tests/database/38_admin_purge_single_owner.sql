-- #098 — `admin_purge_user` sobre un usuario rechazado con hogar propio
-- (único owner) completa la purga, y el guard de "último owner" sigue
-- bloqueando todo lo demás: borrar o desactivar al último owner fuera de una
-- purga, y una marca de purga que nombra OTRO hogar.
BEGIN;
SELECT tests.reset_log();
SELECT tests.log(plan(8));

SELECT tests.clear_authentication();
SELECT tests.setup_user('op', 'purge-operator@test.perze.local');
SELECT tests.setup_household('solo', 'purge-solo');
SELECT tests.setup_household('keep', 'purge-keep');

SELECT set_config('perze.access_admin_write', 'true', true);
UPDATE public.profiles SET is_app_admin = true, access_status = 'approved' WHERE id = tests.get('op_profile_id');
UPDATE public.profiles SET access_status = 'rejected' WHERE id = tests.get('solo_profile_id');
SELECT set_config('perze.access_admin_write', 'false', true);

-- Guard intacto fuera de una purga (como dueño de la conexión, sin RLS de por medio).
SELECT tests.log(throws_ok(
  format($$DELETE FROM public.household_members WHERE household_id = %L$$, tests.get('keep_household_id')),
  '23514', 'El hogar necesita al menos un owner activo',
  'borrar al último owner sigue bloqueado'
));

SELECT tests.log(throws_ok(
  format($$UPDATE public.household_members SET status = 'former' WHERE household_id = %L$$, tests.get('keep_household_id')),
  '23514', 'El hogar necesita al menos un owner activo',
  'desactivar al último owner sigue bloqueado'
));

-- Una marca que nombra otro hogar no habilita nada sobre éste.
SELECT set_config('perze.purging_household', tests.get('solo_household_id')::text, true);
SELECT tests.log(throws_ok(
  format($$DELETE FROM public.household_members WHERE household_id = %L$$, tests.get('keep_household_id')),
  '23514', 'El hogar necesita al menos un owner activo',
  'la marca de purga de otro hogar no saltea el guard'
));
-- Y la marca no saltea un UPDATE ni siquiera sobre su propio hogar.
SELECT set_config('perze.purging_household', tests.get('keep_household_id')::text, true);
SELECT tests.log(throws_ok(
  format($$UPDATE public.household_members SET status = 'former' WHERE household_id = %L$$, tests.get('keep_household_id')),
  '23514', 'El hogar necesita al menos un owner activo',
  'la marca solo aplica a DELETE'
));
SELECT set_config('perze.purging_household', '', true);

-- El operador purga al usuario rechazado con hogar propio.
SELECT tests.authenticate_as(tests.get('op_profile_id'));
SELECT tests.log(lives_ok(
  format($$SELECT public.admin_purge_user(%L)$$, tests.get('solo_profile_id')),
  'admin_purge_user borra a un usuario rechazado con hogar de un solo owner'
));
SELECT tests.clear_authentication();

SELECT tests.log(is(
  (SELECT count(*)::int FROM public.households WHERE id = tests.get('solo_household_id')),
  0, 'el hogar del usuario purgado ya no existe'
));
SELECT tests.log(is(
  (SELECT count(*)::int FROM public.household_members WHERE profile_id = tests.get('solo_profile_id')),
  0, 'sus membresías ya no existen'
));
SELECT tests.log(is(
  coalesce(current_setting('perze.purging_household', true), ''),
  '', 'la purga limpia la marca al terminar'
));

INSERT INTO tests.tap_log (line) SELECT * FROM finish();
SELECT line FROM tests.tap_log ORDER BY id;
ROLLBACK;
