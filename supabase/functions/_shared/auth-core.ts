// Lógica pura de autorización de las Edge Functions (#093). Sin `Deno` ni
// imports `npm:` a propósito: así se testea con vitest. El wrapper que lee el
// entorno y llama a Auth vive en `auth.ts`.

export type AllowMode = "system" | "system_or_user";

export type CallerDecision =
  | { kind: "system" }
  | { kind: "verify_user"; token: string }
  | { kind: "unauthenticated" };

/**
 * `SUPABASE_SECRET_KEYS` es un diccionario JSON por nombre (`{"default":"sb_secret_…"}`).
 * Devuelve los valores string no vacíos; un JSON inválido da `[]` sin tirar,
 * para que un env roto cierre el acceso en vez de romper la función.
 */
export function parseKeyDictionary(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return [];
    return Object.values(parsed).filter((v): v is string => typeof v === "string" && v.length > 0);
  } catch {
    return [];
  }
}

/** La key puede venir en `apikey` o como `Authorization: Bearer` (los crons de hoy mandan Bearer). */
export function extractCredentials(headers: Headers): { apiKey: string | null; bearer: string | null } {
  const apiKey = headers.get("apikey")?.trim() || null;
  const bearer = headers.get("Authorization")?.replace(/^Bearer\s+/i, "").trim() || null;
  return { apiKey, bearer };
}

async function sha256(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return new Uint8Array(digest);
}

/**
 * Comparación en tiempo constante: se comparan los SHA-256 de ambos lados
 * (siempre 32 bytes), así el tiempo no depende ni del contenido ni del largo.
 * Un valor vacío nunca matchea: sin esto, un env faltante haría que `'' === ''`
 * autorice a cualquiera.
 */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const [da, db] = await Promise.all([sha256(a), sha256(b)]);
  let diff = 0;
  for (let i = 0; i < da.length; i++) diff |= (da[i] ?? 0) ^ (db[i] ?? 0);
  return diff === 0;
}

export function looksLikeJwt(token: string): boolean {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(token);
}

async function matchesAny(candidate: string | null, systemKeys: readonly string[]): Promise<boolean> {
  if (!candidate) return false;
  for (const key of systemKeys) {
    if (await safeEqual(candidate, key)) return true;
  }
  return false;
}

/**
 * Decide quién llama. Precedencia: primero una credencial de sistema, en
 * `apikey` o en Bearer. Si ninguna matchea y `allow` admite usuarios, el
 * Bearer se evalúa como JWT de usuario AUNQUE haya un `apikey` que no matchee
 * (supabase-js manda la publishable en `apikey` y el JWT del usuario en
 * `Authorization`): un `apikey` que no matchea se ignora, no corta.
 */
export async function decideCaller(input: {
  apiKey: string | null;
  bearer: string | null;
  systemKeys: readonly string[];
  allow: AllowMode;
}): Promise<CallerDecision> {
  const { apiKey, bearer, systemKeys, allow } = input;
  if ((await matchesAny(apiKey, systemKeys)) || (await matchesAny(bearer, systemKeys))) {
    return { kind: "system" };
  }
  if (allow === "system_or_user" && bearer && looksLikeJwt(bearer)) {
    return { kind: "verify_user", token: bearer };
  }
  return { kind: "unauthenticated" };
}

/**
 * Valida lo que devuelve `auth.getUser(jwt)`. La anon key legacy es un JWT
 * válido pero con `role: anon` y sin `sub`: sin este chequeo pasaría por usuario.
 */
export function isAuthenticatedUser(user: unknown): user is { id: string; role: "authenticated" } {
  if (typeof user !== "object" || user === null) return false;
  const u = user as { id?: unknown; role?: unknown };
  return typeof u.id === "string" && u.id.length > 0 && u.role === "authenticated";
}
