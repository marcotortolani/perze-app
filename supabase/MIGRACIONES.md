# Registro de migraciones por entorno

Qué migraciones de `supabase/migrations/` están aplicadas en cada proyecto de Supabase.
Sirve para detectar enseguida una migración que quedó aplicada solo en TEST (o solo en producción).

| Entorno | Project ref |
| --- | --- |
| Producción | `dhnyihwcsexraivhokoc` |
| DEV/TEST | `jaxnsbuxnfdrfkwfdnjj` |

## Regla

**Cada vez que se aplica una migración en cualquier entorno, se actualiza este documento en el mismo cambio.**

- Migración nueva: se agrega su fila al final de la tabla con `—` en los entornos donde todavía no está.
- `pnpm db:push` (TEST) → marcar ✅ en la columna TEST.
- `pnpm db:push:prod` (producción) → marcar ✅ en la columna Producción.
- Una fila con ✅ en un solo entorno es una migración pendiente en el otro: se resuelve antes de cerrar el trabajo, o se deja anotada en "Pendientes".
- Ante la duda, se verifica contra la base (solo lectura) con la consulta de abajo y se agrega una entrada en "Verificaciones".

### Cómo verificar (solo lectura)

Desde la raíz del repo: el CLI de Supabase toma `SUPABASE_ACCESS_TOKEN` del archivo de entorno local del repo solo si corre desde ahí. Desde otra carpeta usa el token guardado en el llavero de macOS, que es de otra cuenta, y falla con 403 sobre los proyectos de Perze.

```bash
Q="select version, name from supabase_migrations.schema_migrations order by version"
# TEST (el repo queda linkeado a TEST)
supabase db query --linked -o csv "$Q"
# Producción, sin cambiar el link del repo
W=$(mktemp -d); mkdir -p $W/supabase; cp supabase/config.toml $W/supabase/
ln -s "$PWD/supabase/migrations" $W/supabase/migrations
supabase link --project-ref dhnyihwcsexraivhokoc --workdir $W
supabase db query --linked --workdir $W -o csv "$Q"
```

## Verificaciones

| Fecha | Resultado |
| --- | --- |
| 2026-12-10 | Producción y TEST tienen las mismas 107 migraciones, idénticas a `supabase/migrations/` (de `20260801010000_extensions` a `20261208110000_admin_purge_single_owner`). Control estructural del esquema `public` igual en los dos: 50 tablas, 71 funciones, 105 políticas RLS, 41 triggers y 13 jobs de `pg_cron`. |
| 2026-12-10 | Marco aplicó `20261210090000_recurring_archived_guard` en producción. Producción y TEST tienen las mismas 108 migraciones, idénticas a `supabase/migrations/`; en los dos existe el trigger `transactions_recurring_archived_guard` y `dispatch_due_notifications()` filtra `archived_at IS NULL`. |
| 2026-12-10 | Marco aplicó `20261210100000_recurring_archived_guard_scope` en producción. Producción y TEST tienen las mismas 109 migraciones, idénticas a `supabase/migrations/`; `guard_recurring_archived_insert()` en producción filtra por hogar y corta en UTC. |
| 2026-12-28 | Solo lectura: TEST tiene las 113 migraciones y producción llega hasta la 109. Las filas 110 a 113 estaban marcadas en la columna equivocada (✅ en Producción en vez de TEST); corregidas. |

## Pendientes

Aplicadas en TEST, pendientes en producción. Las aplica Marco con `pnpm db:push:prod`, que las corre en este orden:

- `20261211090000_transactions_draft` (fila 110)
- `20261212090000_wallet_capture` (fila 111)
- `20261219090000_capture_draft` (fila 112)
- `20261221090000_recurring_fx_preference` (fila 113)

## Migraciones

| # | Versión | Nombre | Producción | TEST |
| ---: | --- | --- | :---: | :---: |
| 1 | `20260801010000` | extensions | ✅ | ✅ |
| 2 | `20260801010100` | reference | ✅ | ✅ |
| 3 | `20260801010200` | identity | ✅ | ✅ |
| 4 | `20260801010300` | visibility | ✅ | ✅ |
| 5 | `20260801010400` | catalog | ✅ | ✅ |
| 6 | `20260801010500` | accounts | ✅ | ✅ |
| 7 | `20260801010600` | classification | ✅ | ✅ |
| 8 | `20260801010700` | transactions | ✅ | ✅ |
| 9 | `20260801010800` | fx_overrides | ✅ | ✅ |
| 10 | `20260801010900` | budgets_goals | ✅ | ✅ |
| 11 | `20260801011000` | recurring_debts | ✅ | ✅ |
| 12 | `20260801011010` | investments | ✅ | ✅ |
| 13 | `20260801011100` | system | ✅ | ✅ |
| 14 | `20260801020000` | fix_soft_delete_rls | ✅ | ✅ |
| 15 | `20260801020100` | fix_soft_delete_rls_children | ✅ | ✅ |
| 16 | `20260801020200` | fix_soft_delete_rls_children_2 | ✅ | ✅ |
| 17 | `20260801020300` | fix_tags_payees_immutability | ✅ | ✅ |
| 18 | `20260801020400` | fix_household_members_recursion | ✅ | ✅ |
| 19 | `20260801030000` | auth_new_user_trigger | ✅ | ✅ |
| 20 | `20260801030100` | household_insert_policies | ✅ | ✅ |
| 21 | `20260801030200` | seed_reference_data | ✅ | ✅ |
| 22 | `20260801030300` | fix_household_members_insert_recursion | ✅ | ✅ |
| 23 | `20260801040000` | budgets_goals_recurring | ✅ | ✅ |
| 24 | `20260801050000` | household_invites | ✅ | ✅ |
| 25 | `20260801050100` | fix_duplicate_invites_table | ✅ | ✅ |
| 26 | `20260801060000` | mirror_mode | ✅ | ✅ |
| 27 | `20260801060100` | fix_mirror_bigint_precision | ✅ | ✅ |
| 28 | `20260801070000` | seed_asset_classes | ✅ | ✅ |
| 29 | `20260801070100` | fix_asset_classes_seed | ✅ | ✅ |
| 30 | `20260801080000` | card_statements_price_index_benchmarks_notifications | ✅ | ✅ |
| 31 | `20260801090000` | fix_capture_fx_pending | ✅ | ✅ |
| 32 | `20260801100000` | fix_invites_hardening | ✅ | ✅ |
| 33 | `20260801110000` | reconcile_budgets_goals_recurring_v2 | ✅ | ✅ |
| 34 | `20260801120000` | grants_and_revoke_definer_execute | ✅ | ✅ |
| 35 | `20260801130000` | immutability_triggers | ✅ | ✅ |
| 36 | `20260801140000` | fx_source_splits_shares | ✅ | ✅ |
| 37 | `20260801150000` | client_rev_conflict_sensitive | ✅ | ✅ |
| 38 | `20260801160000` | cron_engines | ✅ | ✅ |
| 39 | `20260801170000` | missing_fk_indexes | ✅ | ✅ |
| 40 | `20260801180000` | access_control | ✅ | ✅ |
| 41 | `20260801190000` | operator_bootstrap_on_signup | ✅ | ✅ |
| 42 | `20260802000000` | registration_completed | ✅ | ✅ |
| 43 | `20260802010000` | sync_incremental_index | ✅ | ✅ |
| 44 | `20260802020000` | realtime_transactions | ✅ | ✅ |
| 45 | `20260802030000` | profile_birth_date | ✅ | ✅ |
| 46 | `20260802040000` | seed_frankfurter_currencies | ✅ | ✅ |
| 47 | `20260802050000` | fx_monthly_averages | ✅ | ✅ |
| 48 | `20260803000000` | card_settlement | ✅ | ✅ |
| 49 | `20260803010000` | admin_age_ranges | ✅ | ✅ |
| 50 | `20260804000000` | purge_household | ✅ | ✅ |
| 51 | `20260804010000` | card_statement_autoopen | ✅ | ✅ |
| 52 | `20260804020000` | mirror_transactions_counter_account | ✅ | ✅ |
| 53 | `20260805000000` | recurring_v3 | ✅ | ✅ |
| 54 | `20260805010000` | drop_registration_completed | ✅ | ✅ |
| 55 | `20260806000000` | fix_admin_pending_list_join | ✅ | ✅ |
| 56 | `20260806010000` | notify_admin_on_signup | ✅ | ✅ |
| 57 | `20260806020000` | fix_admin_list_email_type | ✅ | ✅ |
| 58 | `20260806030000` | sync_household_member_display_name | ✅ | ✅ |
| 59 | `20260806040000` | accept_invite_reactivates_former_member | ✅ | ✅ |
| 60 | `20260806050000` | household_access_security_fixes | ✅ | ✅ |
| 61 | `20260806060000` | dedupe_owner_guard_trigger | ✅ | ✅ |
| 62 | `20260806070000` | notify_invite_accepted | ✅ | ✅ |
| 63 | `20260806080000` | add_currency_rpc | ✅ | ✅ |
| 64 | `20260806090000` | investment_prices_infra | ✅ | ✅ |
| 65 | `20260806100000` | push_invite_and_join_notifications | ✅ | ✅ |
| 66 | `20260807120000` | profile_icon | ✅ | ✅ |
| 67 | `20260807130421` | access_status_disabled | ✅ | ✅ |
| 68 | `20260807130849` | admin_metrics_disabled_count | ✅ | ✅ |
| 69 | `20260807141354` | admin_protect_admin_rows | ✅ | ✅ |
| 70 | `20260807142556` | admin_list_access_requests_email_cast | ✅ | ✅ |
| 71 | `20260807155354` | admin_metrics_restore_age_range | ✅ | ✅ |
| 72 | `20260807160000` | recurring_occurrence_date | ✅ | ✅ |
| 73 | `20260807170000` | recurring_manual_reminders | ✅ | ✅ |
| 74 | `20260807214830` | recurring_fallback_account | ✅ | ✅ |
| 75 | `20260807220000` | inflation_sync_cron | ✅ | ✅ |
| 76 | `20260808000000` | investing_transactions | ✅ | ✅ |
| 77 | `20260808100000` | security_hardening_prices_cron_households | ✅ | ✅ |
| 78 | `20260808110000` | change_base_currency_refx | ✅ | ✅ |
| 79 | `20260808120000` | move_accounts_to_household | ✅ | ✅ |
| 80 | `20260810171917` | profile_birth_date_precision | ✅ | ✅ |
| 81 | `20260810180000` | monthly_summary_read | ✅ | ✅ |
| 82 | `20260810190000` | monthly_summary_schedule | ✅ | ✅ |
| 83 | `20260810200000` | annual_summary | ✅ | ✅ |
| 84 | `20260811210000` | household_purge_marker | ✅ | ✅ |
| 85 | `20260811220000` | accounts_recompute_on_insert | ✅ | ✅ |
| 86 | `20260812090000` | account_groups_card_multicurrency | ✅ | ✅ |
| 87 | `20260812100000` | purge_account_groups | ✅ | ✅ |
| 88 | `20260812110000` | profile_home_layout | ✅ | ✅ |
| 89 | `20260812120000` | trade_lot_allocations | ✅ | ✅ |
| 90 | `20260812130000` | recurring_rule_currency | ✅ | ✅ |
| 91 | `20260812130100` | recurring_rule_currency_defer_no_capture_rate | ✅ | ✅ |
| 92 | `20260815220000` | restore_recurring_manual_reminders | ✅ | ✅ |
| 93 | `20260816000000` | settle_up_reminders | ✅ | ✅ |
| 94 | `20260816000100` | target_allocations_risk_dimension | ✅ | ✅ |
| 95 | `20260816090000` | budget_rollover | ✅ | ✅ |
| 96 | `20260816090100` | debts_amortization_system | ✅ | ✅ |
| 97 | `20260816090200` | trades_client_rev | ✅ | ✅ |
| 98 | `20260822090000` | amount_sign_allow_capture_fx_placeholder | ✅ | ✅ |
| 99 | `20260822090100` | seed_world_countries_currencies | ✅ | ✅ |
| 100 | `20260823090000` | admin_purge_user | ✅ | ✅ |
| 101 | `20260824090000` | transfer_pending_fx_no_identity_credit | ✅ | ✅ |
| 102 | `20261202090000` | fx_overrides_scope_tiebreak | ✅ | ✅ |
| 103 | `20261203090000` | invoicing | ✅ | ✅ |
| 104 | `20261204090000` | invoicing_hardening | ✅ | ✅ |
| 105 | `20261208090000` | card_cycle_after_confirm | ✅ | ✅ |
| 106 | `20261208100000` | stablecoin_decimals_2 | ✅ | ✅ |
| 107 | `20261208110000` | admin_purge_single_owner | ✅ | ✅ |
| 108 | `20261210090000` | recurring_archived_guard | ✅ | ✅ |
| 109 | `20261210100000` | recurring_archived_guard_scope | ✅ | ✅ |
| 110 | `20261211090000` | transactions_draft | — | ✅ |
| 111 | `20261212090000` | wallet_capture | — | ✅ |
| 112 | `20261219090000` | capture_draft | — | ✅ |
| 113 | `20261221090000` | recurring_fx_preference | — | ✅ |
