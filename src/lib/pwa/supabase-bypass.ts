/**
 * #103 — decide si un pedido es de Supabase y el service worker NO debe
 * tocarlo. Una regla `NetworkOnly` no alcanza: igual hace `respondWith`, y
 * cualquier error de red (offline, cambio de red, timeout) sale como
 * "FetchEvent … network error response" / "no-response" desde el worker en
 * vez de como un error normal de `fetch` en la app. El sync (pull/push) ya
 * reintenta solo; lo único que hace falta es que el worker no intervenga.
 *
 * Se reconoce por tres vías, porque el origen no siempre es `*.supabase.co`:
 * - el origen configurado (`NEXT_PUBLIC_SUPABASE_URL`, cubre self-host con
 *   dominio propio), inyectado al buildear el worker;
 * - cualquier `*.supabase.co`;
 * - los prefijos de path de cualquier deployment (Kong), por si el origen
 *   configurado no llegó al build.
 */
const SUPABASE_PATH = /^\/(rest|auth|realtime|storage|functions)\/v1\//;

export function supabaseOriginOf(configuredUrl: string | undefined): string | null {
  if (!configuredUrl) return null;
  try {
    return new URL(configuredUrl).origin;
  } catch {
    return null;
  }
}

export function isSupabaseRequest(url: URL, configuredOrigin: string | null, selfOrigin: string): boolean {
  if (url.origin === selfOrigin) return false;
  if (configuredOrigin !== null && url.origin === configuredOrigin) return true;
  if (url.hostname.endsWith(".supabase.co")) return true;
  return SUPABASE_PATH.test(url.pathname);
}
