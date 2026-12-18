# Token personal y endpoint de captura

Tarjeta #088 (https://trello.com/c/n6b30kaE). Algo externo (atajo de iOS, script, MCP) crea borradores en PERZE con un token personal: solo escritura de borradores, revocable, sin sesión.
Rama: `ticket-88-feat-perze-token-personal-y-endpoint-de`. Plan aprobado por Marco en la tarjeta ("OK, va de la mano con ticket #89").

## Specs

- S1 "tabla de tokens (hash, nunca en claro)": `capture_tokens` guarda solo el hash sha256 del token y un prefijo para mostrar; el token en claro se muestra una sola vez al crearlo.
- S2 "`POST /api/capture` (monto, moneda, comercio, fecha, cuenta opcional) que crea un borrador": crea un movimiento `status = 'draft'` en el hogar del token, a nombre del dueño del token.
- S3 "Token revocado → 401; token de otro household no puede escribir".
- S4 "rate limit".
- S5 "UI de tokens": Más › Seguridad: crear, nombrar, revocar tokens.
- S6 "No: lectura de datos con el token; el atajo en sí."
- S7 "Tests del endpoint (válido, inválido, revocado, payload malo)". "Build, lint, tipos y tests en verde". Migración en `supabase/migrations/` con rollback, registrada en `supabase/MIGRACIONES.md`.

## Tasks

- T1 S1-S4, S6, S7 — migración `capture_tokens` + RPCs + pgTAP + MIGRACIONES.md (inline, Risk item 2) — commit: pendiente
- T2 S2-S4, S6, S7 — `POST /api/capture` + tests de la ruta (inline, Risk item 2) — commit: pendiente
- T3 S5 — UI de tokens en Más › Seguridad + i18n (inline) — commit: pendiente
- T4 S7 — checks, verificación, revisión, PR — pendiente

## Log

- L1 (tarjeta, verbatim): "Que algo externo (atajo de iOS, script, MCP) pueda crear borradores en PERZE con un **token personal**: solo escritura de borradores, revocable, sin sesión." Alcance: "**Sí:** tabla de tokens (hash, nunca en claro), `POST /api/capture` (monto, moneda, comercio, fecha, cuenta opcional) que crea un borrador, rate limit, UI de tokens." "**No:** lectura de datos con el token; el atajo en sí." Criterios: "Token revocado → 401; token de otro household no puede escribir", "Tests del endpoint (válido, inválido, revocado, payload malo)", "Build, lint, tipos y tests en verde".
- L2 Plan propuesto (corrida anterior): tabla `capture_tokens` con hash sha256 y RLS por dueño; RPC SECURITY DEFINER que valida token, membresía y cuenta del mismo hogar e inserta el borrador; `POST /api/capture` con Bearer, zod, 401/400/403/429/201; rate limit 30/min por token en la base; UI en Más › Seguridad. Preguntas abiertas: cuenta por defecto, `source`, ubicación UI, límite.
- L3 Marco (verbatim): "OK, va de la mano con ticket #89"
- L4 Decisiones técnicas (parent, sin humano en la corrida; las preguntas (b)-(e) no se respondieron):
  - Sin cuenta: se usa la última cuenta usada por el dueño del token en ese hogar con la moneda pedida (espejo de `lastUsedAccount` del cliente); si no hay ninguna, 422. La moneda tiene que ser la de la cuenta (sin conversión en el servidor); otra moneda → 422.
  - `source`: el payload acepta `source` opcional `'shortcut' | 'mcp'` (default `'shortcut'`), porque #089 (MCP) usa el mismo endpoint.
  - UI en Más › Seguridad. Límite 30 capturas por minuto por token (ventana fija, con lock de fila).
  - El hash se calcula dentro de la base (la RPC recibe el token en claro por TLS): si la ruta pasara el hash, quien tenga los hashes podría llamar la RPC.
  - Sin service role: la ruta llama la RPC con la clave publicable (rol `anon`); la RPC es la única puerta y no devuelve datos salvo el id del borrador.
  - Comercio → `note`; `payee_id` solo si ya existe un payee del hogar con ese nombre (no se crean payees).
  - Fecha `YYYY-MM-DD` → `T12:00:00Z` (mismo criterio que el cliente). FX: cuenta en moneda base → identity; si no, `pending` (sin inventar cotización).
- L5 Sin humano en la corrida: entrega `feature-branch-chain` (commits por unidad en esta rama, un PR).
