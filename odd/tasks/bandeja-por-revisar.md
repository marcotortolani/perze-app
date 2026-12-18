# Bandeja "Por revisar" para movimientos que entran solos

Tarjeta #087 (https://trello.com/c/tbuEkdcg). Movimientos que entran solos (atajo de iOS, OCR, MCP) quedan como borradores hasta que el usuario los confirma.
Rama: `ticket-87-feat-perze-bandeja-por-revisar-para-movi`. Plan aprobado por Marco en la tarjeta ("Apruebo el plan").

## Specs

- S1 Migración: `transactions.status` acepta `'draft'`; `transactions.source` acepta además `'shortcut'`, `'ocr'` y `'mcp'` (la columna ya existe con default `'manual'`).
- S2 "Un borrador no cuenta en saldos ni análisis hasta confirmarse": servidor (`recompute_account_balance`, `summary_account_balances`, `summary_transactions`, alertas de presupuesto de `dispatch_due_notifications`) y cliente (saldo optimista, `transactionsRepo.list` y todo lo derivado) excluyen `status = 'draft'`.
- S3 RLS de `transactions` sin cambios. Un trigger rechaza pasar un movimiento que no es borrador a `'draft'`.
- S4 Rollback documentado en la migración: los `'draft'` pasan a `'void'`, se restaura el CHECK y las funciones anteriores.
- S5 Bandeja "Por revisar" con confirmar (`draft` → `cleared`), editar y descartar (soft delete, con deshacer).
- S6 Badge en home con la cantidad de borradores; acceso también desde la lista de movimientos.
- S7 En demo también: el hogar demo trae al menos un borrador.
- S8 Migración en `supabase/migrations/`, registrada en `supabase/MIGRACIONES.md`; la aplica Marco en producción. Build, lint, tipos y tests en verde; capturas mobile y desktop.

## Tasks

- T1 S1-S4, S8 — migración + test pgTAP + MIGRACIONES.md (inline, Risk item 1/3) — commit: 400af04; pgTAP no corrido (worktree sin link a TEST)
- T2 S2 — cliente: tipos, zod, efectos de saldo, repo (inline) — commit: 8f2ed1a; 36 tests focales verdes (RED observado antes)
- T3 S5-S7 — UI bandeja, badge home, acceso desde movimientos, i18n, demo (worker, context backstop) — commit: 455b40e (v0.59.0); fix S2 de verify en 59b3ef6
- T4 S8 — checks, capturas, revisión, PR — lint 0 errores, tsc OK, 2643 tests verdes, build OK (env pública ficticia), capturas 375×812 y 1440×900 del demo; revisión nativa y push pendientes de confirmación humana

## Log

- L1 (tarjeta, verbatim): "Una bandeja "Por revisar": movimientos que entran solos (atajo de iOS, OCR, MCP, futuras integraciones) quedan como borradores hasta que el usuario los confirma con un toque." Alcance: "estado "borrador/por revisar" en movimientos (¿impacta saldo o no?), bandeja con confirmar/editar/descartar, badge en home, en demo también." No: "fuentes automáticas (van en otras tarjetas)."
- L2 Plan propuesto (corrida anterior): (a) `'draft'` en el CHECK de status, no tabla aparte; (b) borrador fuera de saldos, análisis, presupuestos y recurrentes; (c) `source` en esta tarjeta; (d) descartar = soft delete; (e) rollback `'draft'` → `'void'` + CHECK y funciones anteriores.
- L3 Marco (verbatim): "Apruebo el plan"
- L4 Hallazgo: `source` ya existía (`20260801010700_transactions.sql:74`, `CHECK (source IN ('manual','voice','import','recurring','rule'))`); se amplía el CHECK en vez de agregar la columna.
- L5 Sin humano en la corrida: entrega `feature-branch-chain` (commits por unidad en esta rama, un PR).
- L6 Decisiones técnicas (parent): `transactionsRepo.list()` excluye `status = 'draft'` (todo lo derivado: saldos, análisis, presupuestos, home, lista de movimientos); `listDrafts(householdId)` y `confirmDraft(id)` nuevos; `computeTransactionEffects` devuelve `[]` para un borrador (espejo de `recompute_account_balance`). Descartar = `softDelete` (con deshacer). La bandeja vive en `/transactions/review`.
- L7 Verificación independiente (gentle-ai-verify): S1, S3-S7 pass; S2 fail: `listByRecurringId`, `listRecurringOccurrences` y `yearRange` incluían borradores. Corregido con test de regresión (59b3ef6). Nota abierta: `materialize.ts` y el `NOT EXISTS` del servidor no distinguen borradores con `recurring_id` (hoy ninguna fuente automática lo setea; el índice único de ocurrencias rige igual).
- L8 Revisión nativa (RDD): pidió consentimiento humano (riesgo high, lineage no creado). El push pidió confirmación interactiva de la política de seguridad. La corrida es desatendida: los dos quedan sin responder.
