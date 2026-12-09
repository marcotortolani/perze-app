// Autorización compartida de las Edge Functions (#093). Las funciones que
// llama el sistema (cron/trigger) corren con `verify_jwt = false` en
// `config.toml`: el gateway no mira `Authorization` y la autorización vive
// ACÁ. Apagar `verify_jwt` sin llamar a `authorize` deja la función abierta.
import { createClient } from "npm:@supabase/supabase-js@2";
import { decideCaller, extractCredentials, isAuthenticatedUser, parseKeyDictionary, type AllowMode } from "./auth-core.ts";

export type AuthResult = { kind: "system" } | { kind: "user"; userId: string; token: string };

function legacyDisabled(): boolean {
  // Flag de hardening: con "true" en vez de "1" no puede quedar abierto sin avisar.
  const raw = (Deno.env.get("PERZE_DISABLE_LEGACY_KEYS") ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true";
}

/** Secret keys nuevas (cualquier nombre) más la `service_role` legacy, salvo que el flag la apague. */
export function getSystemKeys(): string[] {
  const keys = parseKeyDictionary(Deno.env.get("SUPABASE_SECRET_KEYS"));
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy && !legacyDisabled()) keys.push(legacy);
  return keys;
}

function defaultKey(raw: string | undefined): string | undefined {
  try {
    const parsed = JSON.parse(raw ?? "{}") as Record<string, unknown>;
    const value = parsed["default"];
    return typeof value === "string" && value ? value : undefined;
  } catch {
    // JSON inválido: el llamador cae a la key legacy.
    return undefined;
  }
}

/** Key con la que las funciones crean su cliente admin: la secret `default`, o la legacy si no está y el flag no la apagó. */
export function getAdminKey(): string | undefined {
  const legacy = legacyDisabled() ? undefined : Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return defaultKey(Deno.env.get("SUPABASE_SECRET_KEYS")) ?? legacy ?? undefined;
}

/** Key para el cliente "de usuario": la publishable `default`, o la anon legacy. */
export function getPublishableKey(): string | undefined {
  return defaultKey(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")) ?? Deno.env.get("SUPABASE_ANON_KEY") ?? undefined;
}

function unauthenticated(): Response {
  return new Response(JSON.stringify({ error: "unauthenticated" }), {
    status: 401,
    headers: { "Content-Type": "application/json" },
  });
}

/** Devuelve el caller autorizado o un `Response` 401 listo para retornar. */
export async function authorize(req: Request, allow: AllowMode): Promise<AuthResult | Response> {
  const { apiKey, bearer } = extractCredentials(req.headers);
  const decision = await decideCaller({ apiKey, bearer, systemKeys: getSystemKeys(), allow });
  if (decision.kind === "system") return { kind: "system" };
  if (decision.kind === "unauthenticated") return unauthenticated();

  // `getUser` consulta Auth: detecta sesiones revocadas y usuarios borrados
  // (`getClaims` solo validaría firma y vencimiento).
  const url = Deno.env.get("SUPABASE_URL");
  const key = getPublishableKey();
  if (!url || !key) return unauthenticated();
  const client = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await client.auth.getUser(decision.token);
  if (error || !isAuthenticatedUser(data.user)) return unauthenticated();
  return { kind: "user", userId: data.user.id, token: decision.token };
}
