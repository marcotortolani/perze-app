/**
 * B12 — separado de `proxy.ts` a propósito, mismo criterio que
 * `public-paths.ts`/`safe-next-path.ts`: así se testea sin mockear
 * `NextRequest`/Supabase. `code` es PKCE (OAuth y `signInWithOtp`),
 * `token_hash` es el canje directo (`verifyOtp` con plantilla propia,
 * cuando exista), `error_code` es el fallo que GoTrue reporta en el mismo
 * lugar cuando el link venció o ya se usó.
 */
export function hasAuthCallbackParams(searchParams: URLSearchParams): boolean {
  return searchParams.has("code") || searchParams.has("token_hash") || searchParams.has("error_code");
}

/**
 * B12 — `proxy.ts` reenvía a `/auth/callback` todo `?code=` que caiga en
 * otra ruta. Excepción: `/auth/google/*` — ahí el `?code=` es el de Google
 * (login con dominio propio) y lo canjea su propia ruta; reenviarlo a
 * `/auth/callback` lo rompería (PKCE de Supabase, sin verifier).
 */
export function shouldForwardToAuthCallback(pathname: string, searchParams: URLSearchParams): boolean {
  if (pathname === "/auth/callback" || pathname.startsWith("/auth/google/")) return false;
  return hasAuthCallbackParams(searchParams);
}
