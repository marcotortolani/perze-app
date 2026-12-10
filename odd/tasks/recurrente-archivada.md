# Recurrente archivada que se vuelve a cargar

Una regla recurrente archivada ("Monotributo Pau", archivada 2026-10-20) volvió a materializarse el 2026-12-10 desde el dispositivo de otro miembro con una copia local vieja, y el aviso "se cargó solo" apareció igual.
Rama: `fix-recurrente-archivada`. Alcance elegido por Marco: A + B + C + D.

## Specs

- S1 (A) El motor cliente de recurrentes no materializa hasta que terminó al menos un pull exitoso en la sesión, para no usar una copia local vieja de las reglas.
- S2 (B) El aviso "{name} se cargó solo" con "Deshacer" no incluye movimientos con `deletedAt` ni movimientos de reglas archivadas.
- S3 (C) El servidor rechaza insertar un movimiento `source='recurring'` cuya regla está archivada y cuya `recurring_occurrence_date` es posterior a la fecha de archivado. Las ocurrencias anteriores al archivado (dispositivo offline que sube tarde) siguen entrando.
- S4 (D) El push diario `recurring_reminders` (`dispatch_due_notifications`) no avisa de movimientos de reglas archivadas.
- S5 Migración aplicada solo en TEST; producción la aplica Marco (`pnpm db:push:prod`). `supabase/MIGRACIONES.md` actualizado.
- S6 (seguimiento R3/R4-001) Cuando el servidor rechaza con `PZ001` un insert de movimiento recurrente, el cliente no reintenta: descarta el movimiento local al primer intento (igual que el caso 23505 de carrera de recurrentes) y saca la entrada del outbox.
- S7 (seguimiento R1) El trigger solo mira reglas del mismo hogar del movimiento (`household_id = NEW.household_id`) y el error no expone la fecha de archivado.
- S8 (seguimiento R4-002) El corte del trigger usa la fecha de archivado en la misma zona horaria que usa el cron de recurrentes para "hoy", no la de la sesión (UTC).

## Tasks

- T1 S1, S2 — cliente (worker) — commit: e06cdc9 (v0.58.52) — hecho; 70 tests focales verdes, suite 2623 verde (worker)
- T2 S3, S4, S5 — migración + pgTAP (worker, Risk item 1/3) — commit: ver Log L5 (v0.58.53) — hecho; aplicada solo en TEST, pgTAP 39 10/10, suite verde
- T3 S6 — cliente sync-worker (worker) — commit: v0.58.55 (ver git log) — hecho; 47 tests de sync-worker verdes, suite 2626 verde (worker)
- T4 S7, S8 — migración de corrección + pgTAP (worker, Risk item 1) — commit: v0.58.56 (ver git log) — hecho; verificado S7/S8 pass, pgTAP 39 10/10 y 40 6/6 en TEST; revisión nativa aprobada (review-08f84085edbe58c2); aplicada en producción por Marco y verificada (v0.58.57)

## Log

- L1 (Marco, verbatim): "ahora quiero que revises algo, tenia antes un recurring llamado "monotributo paula" que ya no lo necesito como recurrente, y lo elimine, pero me esta apareciendo ahora un aviso de notificaciones en la app como que se aplico ese recurrente y ya le puse "undo" en el toast pero no deberia aparecer si lo elimine de los recurring"
- L2 Evidencia (prod, solo lectura): regla `01a01093-…` archivada 2026-10-20 09:22 UTC; movimiento `01a25fff-…` (ocurrencia 2026-11-20) creado 2026-12-10 12:48 UTC por Pauli (la regla la creó Marqui), id generado en cliente; `deleted_at` 22:24 UTC (deshacer). Único caso en la base.
- L3 Marco eligió "A + B + C + D (completo)".
- L4 Decisiones de diseño (parent):
  - S1: ya hecho por el parent — `useSyncActivityStore` tiene `pulledHouseholdId` + `markPulled(householdId)` (`src/stores/sync-activity-store.ts`); `use-sync-loop.ts` llama `markPulled` después de un `pullFromRemote` exitoso y, en demo local, con el hogar de `meta`. Falta: `use-recurring-materializer.ts` solo corre `run()` cuando `pulledHouseholdId === household.id` (suscribirse al store y re-evaluar el efecto cuando cambia). Offline sin pull no materializa en cliente: lo cubre el cron del servidor. Corregir el comentario del hook que dice "después del primer pull".
  - S2: extraer la selección del aviso a una función pura testeable (p. ej. `src/lib/recurring/announce.ts`) que excluye `deletedAt !== null` y movimientos cuya regla está archivada (o no existe localmente); el nombre del aviso sale de esa misma selección.
  - S3: trigger `BEFORE INSERT` en `public.transactions` que levanta excepción cuando `NEW.source = 'recurring'`, `NEW.recurring_id` apunta a una regla con `archived_at IS NOT NULL` y `NEW.recurring_occurrence_date > archived_at::date`. Solo INSERT (soft-delete/undo y updates siguen). Función `SECURITY DEFINER` + `SET search_path = ''` (regla de CLAUDE.md). El cron ya filtra archivadas, no lo afecta.
  - S4: redefinir `dispatch_due_notifications()` copiando la versión vigente (la última migración que la define) y agregando `AND rr.archived_at IS NULL` en el bucle `recurring_reminders`; nada más cambia.
  - Migraciones append-only: archivo nuevo con versión posterior a `20261208110000`.
- L5 Verificación independiente (gentle-ai-verify): S1-S5 pass. Seguimiento propuesto (fuera de spec): `sync-worker.ts` trata `PZ001` como error genérico (~10 min de reintentos hasta `dead`, fila local `rejected`); descartarla al primer intento como el caso 23505. Advisory: `archived_at::date` en UTC (borde de un día); `ranRef` no se resetea al cambiar de hogar (preexistente). Commit de T2 en la rama `fix-recurrente-archivada` (v0.58.53).
- L6 Marco (verbatim): "listo, migracion aplicada, pero anotala vos en la fila 108 y el resto". Verificado en producción (solo lectura): 108 migraciones iguales a TEST, trigger presente y push filtrando archivadas. `MIGRACIONES.md` actualizado (v0.58.54).
- L8 Decisión técnica (parent) para S8: el cron materializa con `current_date` en UTC y no hay zona horaria del hogar guardada en el servidor (`profiles.timezone` no se escribe; CLAUDE.md: la zona es la del dispositivo). Corte = `(archived_at AT TIME ZONE 'UTC')::date`, coherente con el cron y sin depender del TimeZone de la sesión. Queda aceptado el borde de un día para archivados de noche en UTC-3; S1 ya evita el camino del dispositivo con datos viejos.
- L7 Marco: "ambas cosas" — hacer los tres seguimientos de la revisión (S6-S8) y fusionar la rama en `main`.
