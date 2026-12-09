// Elimina un usuario NO aprobado, de punta a punta — la única pieza del
// sistema autorizada a llamar `auth.admin.deleteUser()` (service_role
// jamás sale de una Edge Function, `CLAUDE.md`). Dos fases, en orden:
//
//   1. RPC `admin_purge_user(target_id)` con el JWT del OPERADOR — ahí
//      viven todas las guardas (is_app_admin, nunca self, nunca otro
//      operador, nunca un `approved`, nunca alguien que comparte hogar) y
//      todo el borrado de `public.*`. Si esta fase falla, no se toca nada
//      de identidad.
//   2. `auth.admin.deleteUser()` con service_role — el CASCADE
//      `profiles → auth.users` se lleva el perfil y `summary_sends`. Si
//      esta fase falla (raro), `public.*` ya quedó limpio y el reintento
//      es seguro: la RPC es idempotente sobre un usuario sin datos.
//
// Deploy: `supabase functions deploy delete-user`
// Sin secrets propios: usa SUPABASE_URL, la publishable y la secret key
// (`_shared/auth.ts`, con fallback a las legacy), que Supabase inyecta solo.
// Queda con `verify_jwt = true` (#093): solo la llama un usuario.
//
// E13 — sin CORS ni handler de OPTIONS a propósito, igual que `send-push`:
// el único caller es el route handler `/api/admin/delete-user` con el
// access token del operador, nunca el navegador de un usuario común.
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@4";
import { getAdminKey, getPublishableKey } from "../_shared/auth.ts";

const requestSchema = z.object({ targetId: z.uuid() });

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** E10 — nunca se devuelve `error.message` crudo de Postgres al invocador. Log interno, respuesta opaca. */
function internalError(context: string, error: unknown): Response {
  console.error(`[delete-user] ${context}:`, error);
  return json({ error: "internal_error" }, 500);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const parsed = requestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ error: "invalid_params" }, 400);
  }

  const authorization = req.headers.get("Authorization");
  if (!authorization) {
    return json({ error: "unauthenticated" }, 401);
  }

  // Fase 1 — con el JWT del operador: las guardas y el borrado de
  // `public.*` los decide la RPC, no esta función.
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, getPublishableKey()!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { error: purgeError } = await userClient.rpc("admin_purge_user", { target_id: parsed.data.targetId });
  if (purgeError) {
    // Los RAISE de la RPC usan ERRCODE deliberados y mensajes escritos
    // para humanos (sin nombres de tablas): esos sí se reenvían. Todo lo
    // demás es opaco.
    if (purgeError.code === "42501") return json({ error: "forbidden", message: purgeError.message }, 403);
    if (purgeError.code === "22023") return json({ error: "invalid_target", message: purgeError.message }, 400);
    return internalError("admin_purge_user", purgeError);
  }

  // Fase 2 — service_role, solo identidad.
  const adminClient = createClient(Deno.env.get("SUPABASE_URL")!, getAdminKey()!, {
    auth: { persistSession: false },
  });
  const { error: deleteError } = await adminClient.auth.admin.deleteUser(parsed.data.targetId);
  if (deleteError) {
    return internalError("auth.admin.deleteUser", deleteError);
  }

  return json({ deleted: true }, 200);
});
